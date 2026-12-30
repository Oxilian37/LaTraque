# La Traque

Jeu de poursuite en extérieur entre amis, sur iPhone et Android. Les **Veilleurs** traquent les **Lucioles**. Chaque Luciole capturée change de camp. Une seule Luciole libre à la fin du chrono fait gagner son camp.

> **Tu veux installer le jeu sur un iPhone, gratuitement, depuis un Mac ?** Suis le [guide d'installation pas à pas](docs/installation-iphone.md). Un compte Apple gratuit suffit.

## Organisation

| Dossier | Contenu |
|---|---|
| `shared/` | Configuration du jeu (`config.ts`), noms, agents et règles (`content.ts`), protocole, calculs GPS, codec vocal |
| `server/` | Serveur autoritaire Node.js + WebSocket, stockage en fichiers JSON |
| `mobile/` | Application Expo en TypeScript |
| `e2e/` | Parcours complet dans un navigateur |
| `docs/` | [Guide d'installation gratuite sur iPhone depuis un Mac](docs/installation-iphone.md) |
| `scripts/` | Préparation du projet iPhone (`setup-ios.sh`) et de la clé Android (`setup-android-key.sh`) |

Le serveur décide de tout et construit une vue propre à chaque joueur (`Room.view` dans `server/src/game.ts`). La position d'un adversaire n'est envoyée que s'il est hors zone ou révélé par un pouvoir. Le reste du temps, les joueurs ne reçoivent que des secteurs approximatifs, un indice de proximité ou une direction parmi huit.

## Lancer en local

Ces commandes servent à développer et à tester le jeu sur ordinateur. Pour jouer sur iPhone, suis plutôt le [guide d'installation](docs/installation-iphone.md).

Il faut Node.js 22.13+, 24.3+ ou 26+. La version LTS de [nodejs.org](https://nodejs.org) convient.

```bash
npm run setup
npm run server   # serveur de jeu en mode développement, port 8787
npm run web      # dans un second terminal : http://localhost:8081
```

### Tester sans sortir

En développement, l'application propose la **simulation GPS**. Elle est active par défaut dans le navigateur et s'active dans les réglages sur téléphone.

- Dans le salon, le bouton **+3 bots** ajoute des joueurs simulés.
- En partie, touche la carte pour te téléporter. Le bouton bleu en bas à gauche permet de marcher, de sortir de la zone et d'accélérer le temps.
- Pour jouer à deux, ouvre une seconde fenêtre en navigation privée.
- Tu peux aussi ajouter des bots en ligne de commande : `cd server && npm run bots -- CODE 5`.

La simulation est absente des builds `preview` et `production`, et le serveur refuse les commandes de développement hors mode développement.

### Tester le client web sur le serveur en ligne

Après `npm run setup`, tu peux lancer le client web sans serveur local :

```bash
EXPO_PUBLIC_SERVER_URL=wss://traque.lilianjautrou.fr/ws npm run web
```

Ouvre ensuite http://localhost:8081.

Le serveur en ligne est en production : les bots et l'accélération du temps n'y sont pas disponibles. En développement, le navigateur retient la dernière adresse utilisée. Pour revenir au serveur local, relance avec `EXPO_PUBLIC_SERVER_URL=ws://localhost:8787/ws npm run web`.

### Tests

```bash
npm test          # règles du jeu et partie complète à 8 clients
npm run test:load # 20 joueurs en temps réel avec talkie
npm run typecheck

# Parcours navigateur, avec le serveur et Expo web lancés
cd e2e && npm install && npx playwright-core install chromium && npm test
npm run test:keyboard # champs de saisie visibles au-dessus d'un clavier simulé
```

Le test du clavier ne couvre que le navigateur. Sur Android, `mobile/plugins/withAndroidKeyboardResize.js` réduit la fenêtre au-dessus du clavier. Ce comportement se vérifie sur un téléphone, avec un build compilé après `expo prebuild`.

## Régler le jeu

L'hôte ne règle que la durée, le rythme des balayages et le diamètre de la zone. Tous les autres chiffres sont dans `shared/config.ts`.

Pour changer une valeur sans toucher au code, copie `config.example.json` en `config.override.json` et lance le serveur avec `CONFIG_FILE=../config.override.json`. L'application reçoit la configuration du serveur à la connexion.

### Variables du serveur

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port d'écoute | `8787` |
| `DATA_DIR` | Dossier des données | `./data` (`/data` avec Docker) |
| `CONFIG_FILE` | Surcharge JSON de la configuration | aucun |
| `TRUST_PROXY` | `1` derrière un proxy (Caddy, tunnel) | désactivé |
| `OVERPASS_URLS` | Serveurs Overpass, séparés par des virgules | miroirs publics |
| `NOMINATIM_URL` | Secours pour trouver des lieux (vide pour désactiver) | Nominatim public |
| `DEV_MODE` | `1` pour le mode développement. Jamais en production. | désactivé |

### Variables de l'application

| Variable | Rôle |
|---|---|
| `EXPO_PUBLIC_SERVER_URL` | Adresse du serveur, par exemple `wss://jeu.exemple.fr/ws` |
| `APP_ID` | Identifiant unique de l'app, par exemple `fr.tonnom.latraque` |
| `EXPO_PUBLIC_TILE_URL` | Autre fond de carte, au format `https://…/{z}/{x}/{y}.png` |

L'adresse du serveur se règle uniquement à la compilation et n'apparaît pas dans l'application. Un build release utilise toujours cette adresse, même si une ancienne version de l'app en avait enregistré une autre sur l'appareil. Pour changer de serveur, recompile avec la nouvelle adresse et installe la mise à jour par-dessus l'app existante : le pseudo et le reste du profil sont conservés.

Pour l'installation gratuite sur iPhone, `scripts/setup-ios.sh` règle lui-même le serveur (`--server`) et l'identifiant (`--app-id`).

## Héberger gratuitement

Un serveur est déjà en ligne à l'adresse `wss://traque.lilianjautrou.fr/ws`. L'APK Android et le script d'installation iPhone l'utilisent par défaut. Cette section sert seulement si tu veux héberger le tien.

Le serveur tient sur une petite machine : 20 joueurs consomment quelques pour cent d'un processeur et environ 130 Mo de mémoire. Il a besoin d'un processus qui tourne en continu, des WebSockets, d'un disque persistant pour l'historique et d'une adresse `wss://` (HTTPS).

Le vocal passe par la même connexion que le jeu. Aucun service tiers ni serveur TURN n'est nécessaire, et rien n'est enregistré.

### Option 1 : un ordinateur à la maison et Tailscale Funnel

C'est la solution la plus simple pour jouer entre amis, sans nom de domaine.

```bash
docker compose up -d --build
tailscale funnel --bg 8787
```

Tailscale fournit une adresse HTTPS stable du type `https://mon-pc.xxxx.ts.net`. L'adresse du jeu est alors `wss://mon-pc.xxxx.ts.net/ws`. Vérifie avec `https://mon-pc.xxxx.ts.net/health`.

Sans Docker : `cd server && npm ci && npm run build && TRUST_PROXY=1 npm start`.

### Option 2 : une machine gratuite dans le cloud

Une machine « Always Free » d'Oracle Cloud convient. L'inscription demande une carte bancaire pour vérification.

1. Crée une machine Ubuntu et ouvre les ports 80 et 443 dans le pare-feu Oracle et dans celui de la machine.
2. Crée un sous-domaine gratuit sur [DuckDNS](https://www.duckdns.org) qui pointe vers son adresse IP.
3. Installe Docker, copie le projet, puis :

```bash
DOMAIN=monjeu.duckdns.org docker compose --profile https up -d --build
```

Caddy obtient le certificat HTTPS tout seul. L'adresse du jeu est `wss://monjeu.duckdns.org/ws`.

### À savoir sur les offres gratuites

Les hébergeurs gratuits qui endorment le serveur, comme l'offre gratuite de Render, effacent le disque à chaque mise en veille. Le jeu fonctionne, mais l'historique disparaît. Vérifie les conditions en vigueur avant de choisir.

### Carte et lieux

Le fond de carte vient des serveurs publics d'OpenStreetMap, ce qui convient à un petit groupe d'amis ([règles d'usage](https://operations.osmfoundation.org/policies/tiles/)). Pour un usage plus large, indique un autre fournisseur ou ton propre serveur avec `EXPO_PUBLIC_TILE_URL`. Les lieux des énigmes viennent d'Overpass, avec Nominatim en secours. Si aucun ne répond, le jeu place des points de passage dans la zone.

## Construire et distribuer l'application

Le GPS en arrière-plan et le talkie demandent un build natif. Expo Go ne suffit pas.

### iPhone gratuitement, avec un Mac et Xcode

Un compte Apple gratuit suffit pour installer l'app sur un iPhone branché à un Mac. Suis le **[guide d'installation sur iPhone](docs/installation-iphone.md)**, qui détaille chaque étape.

1. Installe Xcode (26.4 ou plus récent), puis Node.js et CocoaPods avec [Homebrew](https://brew.sh) : `brew install node cocoapods`.
2. À la racine du projet, prépare l'app :

   ```bash
   bash scripts/setup-ios.sh
   ```

3. Dans Xcode, connecte ton compte Apple, branche l'iPhone, active le mode développeur, choisis ton équipe gratuite et clique sur **▶**.
4. Sur l'iPhone, fais confiance au développeur dans **Réglages > Général > VPN et gestion de l'appareil**.

L'app fonctionne environ 7 jours, puis se réinstalle de la même façon. Un compte Apple gratuit couvre 3 iPhone au maximum.

Le script prépare le projet Xcode en configuration Release, avec l'adresse du serveur `wss://traque.lilianjautrou.fr/ws` et l'identifiant `fr.oxilian37.latraque`. `--server` et `--app-id` changent ces valeurs, et `--help` liste les autres options.

### APK Android avec GitHub Actions, sans compte Expo

Le workflow `.github/workflows/android-apk.yml` compile un APK signé à chaque push sur `main`, ou à la main depuis l'onglet **Actions**. Il le publie dans une Release GitHub. Le lien de téléchargement ne change pas : https://github.com/Oxilian37/LaTraque/releases/latest/download/la-traque.apk. Tant que le dépôt est privé, ce lien ne fonctionne que pour les personnes qui y ont accès.

L'identifiant de l'app (`fr.oxilian37.latraque`) et l'adresse du serveur (`wss://traque.lilianjautrou.fr/ws`) sont définis dans le workflow. L'APK vise les téléphones 64 bits (`arm64-v8a`).

Pour créer la clé de signature, lance une seule fois cette commande sous Linux, à la racine du dépôt :

```bash
./scripts/setup-android-key.sh
```

Le script génère un keystore et son mot de passe dans `~/.la-traque/` (ou dans le dossier passé en argument) avec `keytool` ou `openssl`. Il refuse d'écraser une clé existante. Si `gh` est connecté (`gh auth login`), il enregistre les secrets sur GitHub et lance le build. Sinon, il indique quel fichier copier dans chaque secret.

Les quatre secrets se trouvent dans **Settings > Secrets and variables > Actions** :

| Secret | Contenu |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Keystore encodé en base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Mot de passe du keystore |
| `ANDROID_KEY_ALIAS` | Alias de la clé |
| `ANDROID_KEY_PASSWORD` | Mot de passe de la clé |

Garde une copie de `~/.la-traque/` en lieu sûr. Un APK signé avec une autre clé ne peut pas s'installer par-dessus l'ancien.

### Préparer EAS

EAS est une autre façon de compiler l'app. Tu n'en as pas besoin pour l'installation gratuite sur iPhone décrite plus haut.

Un compte Expo gratuit suffit (15 builds Android et 15 builds iOS par mois au moment de l'écriture). Pour installer un build EAS sur un iPhone, il faut en plus un abonnement Apple Developer Program.

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest env:set --environment preview --environment production --name EXPO_PUBLIC_SERVER_URL --value wss://monjeu.duckdns.org/ws --visibility plaintext
npx eas-cli@latest env:set --environment preview --environment production --name APP_ID --value fr.tonnom.latraque --visibility plaintext
```

### Build de développement

```bash
npx eas-cli@latest build --profile development --platform android
EXPO_PUBLIC_SERVER_URL=ws://192.168.1.20:8787/ws npm start
```

Remplace `192.168.1.20` par l'adresse locale de ton ordinateur. En développement, cette variable passe devant l'adresse déjà enregistrée sur le téléphone. Avec Android Studio ou Xcode installés, `npm run android` ou `npm run ios` construit directement sur ta machine. Ce build de développement dépend de ton ordinateur. Pour jouer dehors sur iPhone, utilise `scripts/setup-ios.sh`.

### Android : lien d'installation

```bash
npx eas-cli@latest build --profile preview --platform android
```

EAS produit un APK et un lien à envoyer à tes amis. Ils devront autoriser l'installation d'applications inconnues. Aucun compte Google Play n'est nécessaire.

### iPhone : TestFlight

TestFlight exige un abonnement Apple Developer Program (99 $ par an).

```bash
npx eas-cli@latest build --profile production --platform ios --auto-submit
```

Ajoute ensuite tes amis comme testeurs dans App Store Connect. Un groupe de testeurs externes passe par une première vérification d'Apple. Chaque build TestFlight expire après 90 jours.

### Sur le téléphone

- Autorise la position **Toujours** et la position exacte.
- Autorise les notifications pour voir les alertes écran verrouillé.
- Sur Android, désactive l'optimisation de batterie pour l'app si le suivi s'interrompt.
- Pour parler écran verrouillé, active l'option dans le menu de la partie : le bouton lecture des commandes multimédia ouvre alors le talkie.

## Données

- Aucun compte. Le téléphone garde un identifiant secret aléatoire, dont le serveur ne stocke qu'une empreinte.
- La position n'est transmise que pendant une partie.
- Les trajets sont conservés 30 jours et visibles seulement par les participants.
- « Effacer mes données » supprime le profil, l'historique et les trajets du joueur.
- Une partie en cours reprend si le serveur redémarre en moins de 15 minutes.
