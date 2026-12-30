#!/bin/bash
# Prépare le projet Xcode de La Traque pour l'installer sur un iPhone avec un compte Apple gratuit.
# Guide complet : docs/installation-iphone.md
# Compatible avec le bash 3.2 fourni par macOS.
set -euo pipefail

# Valeurs utilisées au premier lancement. Ensuite, le script reprend les dernières valeurs
# retenues : passe --server ou --app-id pour les changer.
DEFAULT_SERVER="wss://traque.lilianjautrou.fr/ws"
DEFAULT_APP_ID="fr.oxilian37.latraque"
MIN_XCODE="26.4" # Minimum demandé par Expo SDK 58.

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
APP="$ROOT/mobile"
IOS="$APP/ios"
GUIDE="$ROOT/docs/installation-iphone.md"
# Hors du dépôt, pour garder les mêmes réglages même avec une nouvelle copie du projet.
CONF="$HOME/.la-traque/ios.conf"
STAMP="$IOS/.la-traque-setup"

die() { echo "Erreur : $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

usage() {
  cat <<EOF
Prépare La Traque pour Xcode, puis indique comment l'installer sur un iPhone.

Usage : bash scripts/setup-ios.sh [options]

  --server URL    Adresse du serveur intégrée à l'app (défaut : $DEFAULT_SERVER)
  --app-id ID     Identifiant unique de l'app (défaut : $DEFAULT_APP_ID)
  --clean         Réinstalle les dépendances et régénère le projet iOS
  --no-open       N'ouvre pas Xcode à la fin
  --dry-run       Affiche ce qui serait fait, sans rien modifier
  -h, --help      Affiche cette aide

Les valeurs choisies sont retenues pour les prochaines fois dans ~/.la-traque/ios.conf.
Les variables EXPO_PUBLIC_SERVER_URL et APP_ID sont aussi acceptées.
EOF
}

SERVER="${EXPO_PUBLIC_SERVER_URL:-}"
APP_ID="${APP_ID:-}"
CLEAN=0
OPEN=1
DRY=0

need_value() { [ "$2" -ge 2 ] && [ -n "$3" ] || die "$1 attend une valeur."; }
while [ $# -gt 0 ]; do
  case "$1" in
    --server) need_value "$1" $# "${2:-}"; SERVER="$2"; shift 2 ;;
    --server=*) SERVER="${1#*=}"; [ -n "$SERVER" ] || die "--server attend une valeur."; shift ;;
    --app-id) need_value "$1" $# "${2:-}"; APP_ID="$2"; shift 2 ;;
    --app-id=*) APP_ID="${1#*=}"; [ -n "$APP_ID" ] || die "--app-id attend une valeur."; shift ;;
    --clean) CLEAN=1; shift ;;
    --no-open) OPEN=0; shift ;;
    --dry-run) DRY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "option inconnue : $1" ;;
  esac
done

[ -f "$APP/app.json" ] && [ -d "$ROOT/shared" ] || die "lance ce script depuis une copie complète du projet (dossiers mobile et shared)."

# Lit une valeur KEY=valeur sans exécuter le fichier.
conf_get() { [ -f "$1" ] && sed -n "s/^$2=//p" "$1" | tail -n 1 || true; }

find_project() {
  PROJECT=""
  for p in "$IOS"/*.xcodeproj; do
    if [ -f "$p/project.pbxproj" ]; then PROJECT="$p"; break; fi
  done
}

# Lit un réglage de build du projet Xcode.
pbx_get() {
  [ -n "$PROJECT" ] || return 0
  sed -n "s/^[[:space:]]*$1 = \"\{0,1\}\([A-Za-z0-9.-]*\)\"\{0,1\};.*/\1/p" "$PROJECT/project.pbxproj" | grep . | tail -n 1 || true
}

find_project
SAVED_ID="$(conf_get "$CONF" APP_ID)"
PROJECT_ID="$(pbx_get PRODUCT_BUNDLE_IDENTIFIER)"
TEAM="$(pbx_get DEVELOPMENT_TEAM)"
if [ -z "$PROJECT" ]; then TEAM="$(conf_get "$CONF" TEAM)"; fi
case "$TEAM" in *[!A-Za-z0-9]*) TEAM="" ;; esac

SERVER="${SERVER:-$(conf_get "$CONF" SERVER)}"
SERVER="${SERVER:-$DEFAULT_SERVER}"
if [ -z "$APP_ID" ]; then
  # Un identifiant modifié dans Xcode (fenêtre de signature) est conservé.
  if [ -n "$PROJECT_ID" ] && [ -f "$STAMP" ]; then APP_ID="$PROJECT_ID"; else APP_ID="${SAVED_ID:-$DEFAULT_APP_ID}"; fi
fi

# Même normalisation que dans l'app (mobile/src/lib/env.ts).
while [ "${SERVER%/}" != "$SERVER" ]; do SERVER="${SERVER%/}"; done
case "$SERVER" in
  http://*) SERVER="ws://${SERVER#http://}" ;;
  https://*) SERVER="wss://${SERVER#https://}" ;;
  ws://*|wss://*) ;;
  *://*) die "adresse de serveur invalide : $SERVER (attendu : wss://exemple.fr/ws)" ;;
  *) SERVER="wss://$SERVER" ;;
esac
case "$SERVER" in */ws) ;; *) SERVER="$SERVER/ws" ;; esac
# Ces valeurs sont écrites dans un fichier lu par le shell de Xcode : seuls des caractères sûrs passent.
SERVER_RE='^wss?://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~%-]+)*$'
ID_RE='^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$'
[[ "$SERVER" =~ $SERVER_RE ]] || die "adresse de serveur invalide : $SERVER (attendu : wss://exemple.fr/ws)"
[[ "$APP_ID" =~ $ID_RE ]] || die "identifiant d'app invalide : $APP_ID (attendu par exemple : fr.tonnom.latraque, sans espace ni accent ni _)"

echo "La Traque pour iPhone"
echo "  Serveur     : $SERVER"
echo "  Identifiant : $APP_ID"
case "$SERVER" in ws://*) echo "  Attention : une adresse ws:// ne fonctionne que sur un réseau local." ;; esac

# ---------- Outils ----------
MISSING=0
problem() {
  MISSING=1
  if [ "$DRY" = 1 ]; then echo "  [manque] $*"; else die "$*"; fi
}

# Homebrew fraîchement installé n'est pas toujours dans le PATH.
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH

step "Vérification des outils"
if [ "$(uname -s)" != Darwin ]; then problem "il faut un Mac pour préparer l'app iPhone."; fi

if ! XCODE_OUT="$(xcodebuild -version 2>&1)"; then
  case "$XCODE_OUT" in
    *license*) problem "accepte la licence de Xcode : ouvre Xcode une fois, ou lance « sudo xcodebuild -license accept »." ;;
    *)
      if [ -d /Applications/Xcode.app ]; then
        problem "Xcode n'est pas sélectionné. Lance « sudo xcode-select -s /Applications/Xcode.app/Contents/Developer » puis réessaie."
      else
        problem "Xcode est introuvable. Installe-le depuis l'App Store et ouvre-le une fois."
      fi ;;
  esac
else
  XCODE_VER="$(echo "$XCODE_OUT" | sed -n 's/^Xcode \([0-9.]*\).*/\1/p')"
  if ! awk -v v="$XCODE_VER" -v m="$MIN_XCODE" 'BEGIN { split(v, a, "."); split(m, b, "."); exit !((a[1] + 0) > (b[1] + 0) || ((a[1] + 0) == (b[1] + 0) && (a[2] + 0) >= (b[2] + 0))) }'; then
    problem "Xcode $XCODE_VER est trop ancien. Il faut Xcode $MIN_XCODE ou plus récent."
  else
    echo "  Xcode $XCODE_VER"
  fi
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  problem "Node.js est introuvable. Lance « brew install node » ou installe la version LTS depuis https://nodejs.org."
else
  NODE_VER="$(node -p 'process.versions.node')"
  # Versions acceptées par Expo SDK 58 et React Native 0.88.
  if ! awk -v v="$NODE_VER" 'BEGIN { split(v, a, "."); M = a[1] + 0; m = a[2] + 0; exit !((M == 22 && m >= 13) || (M == 24 && m >= 3) || M >= 26) }'; then
    problem "Node.js $NODE_VER n'est pas pris en charge. Installe la version LTS (24 ou 26)."
  else
    echo "  Node.js $NODE_VER"
  fi
fi

if ! command -v pod >/dev/null 2>&1; then
  problem "CocoaPods est introuvable. Lance « brew install cocoapods » (Homebrew : https://brew.sh)."
else
  echo "  CocoaPods"
fi

case "$ROOT" in
  *[[:space:]]*) echo "  Attention : le chemin du projet contient une espace, ce qui peut gêner la compilation. Déplace-le par exemple vers ~/LaTraque." ;;
esac

# ---------- Ce qu'il faut refaire ----------
cd "$APP"
LOCK_SUM="$(cat package.json package-lock.json | cksum | tr ' ' '-')"
# Tout ce qui influence le projet natif. Le code du jeu, lui, est repris à chaque compilation.
NATIVE_SUM="$({ echo "$LOCK_SUM $ROOT"; cat app.json app.config.js; find assets -type f ! -name .DS_Store | LC_ALL=C sort | while IFS= read -r f; do echo "$f"; cat "$f"; done; } | cksum | tr ' ' '-')"

NEED_NPM=0
if [ "$CLEAN" = 1 ] || [ ! -x node_modules/.bin/expo ] || [ "$(cat node_modules/.la-traque-lock 2>/dev/null || true)" != "$LOCK_SUM" ]; then NEED_NPM=1; fi

NEED_PREBUILD=0
if [ "$CLEAN" = 1 ] || [ "$NEED_NPM" = 1 ] || [ -z "$PROJECT" ] || [ "$(conf_get "$STAMP" NATIVE)" != "$NATIVE_SUM" ] || [ "$PROJECT_ID" != "$APP_ID" ]; then NEED_PREBUILD=1; fi

pods_ready() {
  [ -n "$PROJECT" ] && [ -f "$IOS/Podfile.lock" ] && [ -d "${PROJECT%.xcodeproj}.xcworkspace" ] && cmp -s "$IOS/Podfile.lock" "$IOS/Pods/Manifest.lock"
}

instructions() {
  local name="$1"
  cat <<EOF

==> Projet prêt. Pour installer l'app sur l'iPhone :

  Ouvrir le projet dans Xcode :
    open "$IOS/$name.xcworkspace"

  1. Une seule fois : Xcode > Settings > Apple Accounts, connecte ton compte Apple.
  2. Branche l'iPhone au Mac, déverrouille-le et accepte de te fier à cet ordinateur.
  3. Dans la barre du haut de Xcode, à droite de « $name », choisis l'iPhone.
     S'il n'apparaît pas, ouvre « Manage Devices… » dans ce même menu et associe-le.
  4. Sur l'iPhone : Réglages > Confidentialité et sécurité > Mode développeur.
     Active-le, redémarre, puis confirme avec le code de l'iPhone.
  5. Dans Xcode, clique sur « $name » en haut de la colonne de gauche, choisis la cible
     « $name », puis l'onglet « Signing & Capabilities ». Clique sur « Set Up Signing »
     s'il apparaît (sinon coche « Automatically manage signing ») et choisis ton équipe
     « (Personal Team) ». Si l'identifiant est refusé, ajoute ton nom, par exemple
     fr.tonnom.latraque.
  6. Clique sur le bouton ▶ (Cmd+R). La première compilation est longue.
  7. Si l'iPhone refuse d'ouvrir l'app : Réglages > Général > VPN et gestion de l'appareil,
     touche la ligne « Apple Development », puis « Se fier à… » et confirme.
  8. Clique sur ■ dans Xcode, débranche l'iPhone et ouvre La Traque.

L'app s'arrête après 7 jours. Pour la renouveler, relance ce script et clique sur ▶.
Guide complet : $GUIDE
EOF
}

if [ "$DRY" = 1 ]; then
  step "Simulation : rien n'est modifié"
  if [ "$NEED_NPM" = 1 ]; then echo "  cd mobile && npm ci --include=dev"; else echo "  Dépendances npm déjà à jour"; fi
  if [ "$NEED_PREBUILD" = 1 ]; then
    echo "  APP_ID=$APP_ID EXPO_PUBLIC_SERVER_URL=$SERVER expo prebuild --platform ios --no-install"
    echo "  cd ios && pod install"
    if [ -n "$TEAM" ]; then echo "  Équipe de signature conservée : $TEAM"; fi
  else
    echo "  Projet iOS déjà à jour"
    pods_ready || echo "  cd ios && pod install"
  fi
  echo "  Écrire ios/.xcode.env.local (NODE_BINARY, EXPO_PUBLIC_SERVER_URL=$SERVER, APP_ID=$APP_ID)"
  echo "  Régler le lancement Xcode en configuration Release"
  echo "  Enregistrer les réglages dans $CONF"
  if [ "$MISSING" = 1 ]; then echo "  Des outils manquent : une vraie exécution s'arrêterait ici."; fi
  instructions LaTraque
  exit 0
fi

# ---------- Préparation ----------
export APP_ID EXPO_PUBLIC_SERVER_URL="$SERVER" EXPO_NO_TELEMETRY=1
unset EXPO_PUBLIC_ALLOW_SIM
# CocoaPods échoue sans encodage UTF-8.
case "${LC_ALL:-${LANG:-}}" in *UTF-8*|*utf-8*|*UTF8*|*utf8*) ;; *) export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 ;; esac

save_conf() {
  mkdir -p "$(dirname "$CONF")"
  printf 'SERVER=%s\nAPP_ID=%s\nTEAM=%s\n' "$SERVER" "$APP_ID" "$TEAM" > "$CONF"
}
save_conf

if [ "$NEED_NPM" = 1 ]; then
  step "Installation des dépendances de l'app"
  npm ci --include=dev --no-audit --no-fund
  echo "$LOCK_SUM" > node_modules/.la-traque-lock
else
  step "Dépendances de l'app déjà à jour"
fi

if [ "$NEED_PREBUILD" = 1 ]; then
  step "Génération du projet iOS"
  if pgrep -x Xcode >/dev/null 2>&1; then echo "  Xcode est ouvert : ferme la fenêtre du projet La Traque si elle l'est."; fi
  rm -rf "${IOS:?}"
  CI=1 ./node_modules/.bin/expo prebuild --platform ios --no-install
  find_project
  [ -n "$PROJECT" ] || die "le projet Xcode n'a pas été généré."
  if [ -n "$TEAM" ]; then
    awk -v t="$TEAM" '{ print } /PRODUCT_BUNDLE_IDENTIFIER = / { print "\t\t\t\tDEVELOPMENT_TEAM = " t ";"; print "\t\t\t\tCODE_SIGN_STYLE = Automatic;" }' \
      "$PROJECT/project.pbxproj" > "$PROJECT/project.pbxproj.tmp"
    mv "$PROJECT/project.pbxproj.tmp" "$PROJECT/project.pbxproj"
  fi
  echo "NATIVE=$NATIVE_SUM" > "$STAMP"
else
  step "Projet iOS déjà à jour"
fi

NAME="$(basename "$PROJECT" .xcodeproj)"

# Xcode lancé depuis le Dock ne voit pas les variables du Terminal : il lit ce fichier à la compilation.
NODE_PATH_BIN="$(node -p 'process.execPath')"
case "$NODE_PATH_BIN" in *"'"*) die "le chemin de Node.js ne doit pas contenir d'apostrophe : $NODE_PATH_BIN" ;; esac
cat > "$IOS/.xcode.env.local" <<EOF
# Généré par scripts/setup-ios.sh
export NODE_BINARY='$NODE_PATH_BIN'
export EXPO_PUBLIC_SERVER_URL='$SERVER'
export APP_ID='$APP_ID'
unset EXPO_PUBLIC_ALLOW_SIM
EOF

# Expo masque les échecs de CocoaPods pendant le prebuild, d'où cet appel séparé.
if ! pods_ready; then
  step "Installation des dépendances iOS (CocoaPods), cela peut prendre plusieurs minutes"
  if ! (cd "$IOS" && pod install); then
    echo "Nouvel essai après mise à jour de l'index CocoaPods…"
    (cd "$IOS" && pod install --repo-update) || die "CocoaPods a échoué. Vérifie ta connexion, puis relance avec --clean."
  fi
  pods_ready || die "CocoaPods n'a pas produit un projet complet. Relance avec --clean."
fi

# En Debug, l'app dépendrait du Mac et proposerait la simulation GPS.
SCHEME="$PROJECT/xcshareddata/xcschemes/$NAME.xcscheme"
[ -f "$SCHEME" ] || die "schéma Xcode introuvable : $SCHEME"
awk '/<LaunchAction/ { l = 1 } l && /buildConfiguration/ { sub(/buildConfiguration = "[^"]*"/, "buildConfiguration = \"Release\""); l = 0 } { print }' \
  "$SCHEME" > "$SCHEME.tmp"
mv "$SCHEME.tmp" "$SCHEME"
awk '/<LaunchAction/ { l = 1 } l && /buildConfiguration = "Release"/ { ok = 1 } />/ && l { l = 0 } END { exit !ok }' "$SCHEME" \
  || die "impossible de régler le lancement en Release. Dans Xcode : Product > Scheme > Edit Scheme > Run > Build Configuration > Release."

for e in "$IOS/$NAME"/*.entitlements; do
  if [ -f "$e" ] && grep -q '<key>' "$e"; then
    echo "Attention : le projet demande des droits spéciaux, qui peuvent exiger un compte Apple payant :"
    grep '<key>' "$e"
  fi
done

instructions "$NAME"
if [ "$OPEN" = 1 ]; then
  open "$IOS/$NAME.xcworkspace" || echo "Ouvre le projet à la main avec la commande ci-dessus."
fi
