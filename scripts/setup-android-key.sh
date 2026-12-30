#!/usr/bin/env bash
# Crée une seule fois la clé de signature de l'APK Android et l'enregistre dans les secrets GitHub.
# Usage : scripts/setup-android-key.sh [dossier]   (dossier par défaut : ~/.la-traque)
set -euo pipefail
set +x
umask 077

REPO="Oxilian37/LaTraque"
WORKFLOW="android-apk.yml"
ALIAS="latraque"
SECRETS=(ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_ALIAS ANDROID_KEY_PASSWORD)

die() { echo "Erreur : $*" >&2; exit 1; }

case "${1:-}" in
  -h|--help) echo "Usage : $0 [dossier]   (par défaut ~/.la-traque)"; exit 0 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
DIR="$(realpath -m "${1:-$HOME/.la-traque}")"
case "$DIR/" in
  "$ROOT"/*) die "choisis un dossier hors du dépôt." ;;
esac
KEYSTORE="$DIR/la-traque.p12"

for f in "$KEYSTORE" "${SECRETS[@]/#/$DIR/}"; do
  for g in "$f" "$f.txt"; do
    if [ -e "$g" ] || [ -L "$g" ]; then
      die "$g existe déjà. La clé existante est conservée."
    fi
  done
done

USE_GH=0
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  USE_GH=1
  existing="$(gh secret list --repo "$REPO")" || die "impossible de lire les secrets de $REPO avec gh. Vérifie ton accès au dépôt."
  if grep -q '^ANDROID_KEYSTORE_BASE64[[:space:]]' <<<"$existing"; then
    die "$REPO a déjà un secret ANDROID_KEYSTORE_BASE64. Une nouvelle clé empêcherait de mettre à jour l'app installée."
  fi
fi

if command -v keytool >/dev/null 2>&1; then TOOL=keytool
elif command -v openssl >/dev/null 2>&1; then TOOL=openssl
else die "installe keytool (paquet default-jdk-headless) ou openssl."; fi

mkdir -p "$DIR"
chmod 700 "$DIR"
TMP="$(mktemp -d "$DIR/.tmp.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

# Mot de passe aléatoire de 48 caractères hexadécimaux.
LA_TRAQUE_PASS="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
[ "${#LA_TRAQUE_PASS}" -eq 48 ] || die "génération du mot de passe impossible."
export LA_TRAQUE_PASS

echo "Génération de la clé avec $TOOL…"
if [ "$TOOL" = keytool ]; then
  keytool -genkeypair -noprompt -storetype PKCS12 -keystore "$TMP/k.p12" -alias "$ALIAS" \
    -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=La Traque, O=La Traque, C=FR" \
    -storepass:env LA_TRAQUE_PASS -keypass:env LA_TRAQUE_PASS >/dev/null 2>&1 || die "keytool a échoué."
  keytool -list -keystore "$TMP/k.p12" -storepass:env LA_TRAQUE_PASS -alias "$ALIAS" >/dev/null 2>&1 || die "keystore illisible."
else
  openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes \
    -subj "/C=FR/O=La Traque/CN=La Traque" -keyout "$TMP/key.pem" -out "$TMP/cert.pem" >/dev/null 2>&1 || die "openssl a échoué."
  openssl pkcs12 -export -inkey "$TMP/key.pem" -in "$TMP/cert.pem" -name "$ALIAS" \
    -passout env:LA_TRAQUE_PASS -out "$TMP/k.p12" >/dev/null 2>&1 || die "openssl a échoué."
  openssl pkcs12 -in "$TMP/k.p12" -passin env:LA_TRAQUE_PASS -noout >/dev/null 2>&1 || die "keystore illisible."
  rm -f "$TMP/key.pem" "$TMP/cert.pem"
fi

# Sans retour à la ligne, pour un copier-coller direct.
base64 -w0 "$TMP/k.p12" > "$TMP/ANDROID_KEYSTORE_BASE64.txt"
printf '%s' "$LA_TRAQUE_PASS" > "$TMP/ANDROID_KEYSTORE_PASSWORD.txt"
printf '%s' "$ALIAS" > "$TMP/ANDROID_KEY_ALIAS.txt"
printf '%s' "$LA_TRAQUE_PASS" > "$TMP/ANDROID_KEY_PASSWORD.txt"
unset LA_TRAQUE_PASS
chmod 600 "$TMP"/*

# ln échoue si la destination existe : aucune clé n'est écrasée.
ln "$TMP/k.p12" "$KEYSTORE" || die "$KEYSTORE existe déjà."
for s in "${SECRETS[@]}"; do ln "$TMP/$s.txt" "$DIR/$s.txt"; done

echo "Clé créée : $KEYSTORE"
echo "Sauvegarde le dossier $DIR en lieu sûr : sans lui, impossible de publier une mise à jour de l'app."

manual() {
  echo
  echo "Ouvre https://github.com/$REPO/settings/secrets/actions"
  echo "Pour chaque ligne, clique sur « New repository secret », donne ce nom et colle le contenu du fichier :"
  for s in "${SECRETS[@]}"; do echo "  $s  <-  $DIR/$s.txt"; done
  echo "Puis lance le workflow « APK Android » (Run workflow) : https://github.com/$REPO/actions/workflows/$WORKFLOW"
}

if [ "$USE_GH" = 0 ]; then
  echo "gh est absent ou non connecté : ajoute les secrets à la main."
  manual
  exit 0
fi

for s in "${SECRETS[@]}"; do
  if ! gh secret set "$s" --repo "$REPO" < "$DIR/$s.txt" >/dev/null; then
    echo "Erreur : impossible d'enregistrer $s sur GitHub. La clé locale est conservée." >&2
    manual
    exit 1
  fi
  echo "Secret enregistré : $s"
done

gh workflow run "$WORKFLOW" --repo "$REPO" --ref main >/dev/null \
  || die "secrets enregistrés, mais le workflow n'a pas démarré. Lance-le avec : gh workflow run $WORKFLOW --repo $REPO --ref main"
echo "Build lancé : https://github.com/$REPO/actions/workflows/$WORKFLOW"
echo "Lien de l'APK une fois le build terminé : https://github.com/$REPO/releases/latest/download/la-traque.apk"
