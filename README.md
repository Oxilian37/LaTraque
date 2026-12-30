# La Traque

Jeu de poursuite en extérieur entre amis, sur iPhone et Android. Les **Veilleurs** traquent les **Lucioles**. Chaque Luciole capturée change de camp. Une seule Luciole libre à la fin du chrono fait gagner son camp.

## Organisation

| Dossier | Contenu |
|---|---|
| `shared/` | Configuration du jeu (`config.ts`), noms, agents et règles (`content.ts`), protocole, calculs GPS, codec vocal |
| `server/` | Serveur autoritaire Node.js + WebSocket, stockage en fichiers JSON |
| `mobile/` | Application Expo en TypeScript |
| `e2e/` | Parcours complet dans un navigateur |

Le serveur décide de tout et construit une vue propre à chaque joueur (`Room.view` dans `server/src/game.ts`). La position d'un adversaire n'est envoyée que s'il est hors zone ou révélé par un pouvoir. Le reste du temps, les joueurs ne reçoivent que des secteurs approximatifs, un indice de proximité ou une direction parmi huit.

## Lancer en local

Il faut Node.js 22 ou plus récent.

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

### Tests

```bash
npm test          # règles du jeu et partie complète à 8 clients
npm run test:load # 20 joueurs en temps réel avec talkie
npm run typecheck

# Parcours navigateur, avec le serveur et Expo web lancés
cd e2e && npm install && npx playwright-core install chromium && npm test
```

## Régler le jeu

L'hôte ne règle que la durée, le rythme des balayages et le diamètre de la zone. Tous les autres chiffres sont dans `shared/config.ts`.

Pour changer une valeur sans toucher au code, copie `config.example.json` en `config.override.json` et lance le serveur avec `CONFIG_FILE=../config.override.json`. L'application reçoit la configuration du serveur à la connexion.

### Variables du serveur

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port d'écoute | `8787` |
| `DATA_DIR` | Dossier des données | `./data` (`/data` avec Docker) |
| `CONFIG_FILE` | Fichier JSON de surcharge de la configuration | aucun |
| `CONFIG_JSON` | Même surcharge, écrite directement en JSON | aucun |
| `TRUST_PROXY` | `1` derrière un proxy (Coolify, Caddy, tunnel) | désactivé (`1` avec Docker) |
| `OVERPASS_URLS` | Serveurs Overpass, séparés par des virgules | miroirs publics |
| `NOMINATIM_URL` | Secours pour trouver des lieux (`off` pour désactiver) | Nominatim public |
| `DEV_MODE` | `1` pour le mode développement. Jamais en production. | désactivé |

### Variables de l'application

| Variable | Rôle |
|---|---|
| `EXPO_PUBLIC_SERVER_URL` | Adresse du serveur, par exemple `wss://jeu.exemple.fr/ws` |
| `APP_ID` | Identifiant unique de l'app, par exemple `fr.tonnom.latraque` |
| `EXPO_PUBLIC_TILE_URL` | Autre fond de carte, au format `https://…/{z}/{x}/{y}.png` |

Chaque joueur peut aussi changer l'adresse du serveur dans les réglages de l'accueil.

## Héberger sur Coolify

Cette branche est préparée pour Coolify. `docker-compose.yaml` décrit tout : construction depuis le `Dockerfile`, domaine généré vers le port `8787`, contrôle de santé sur `/health` et volume persistant `traque-data` monté sur `/data`. Les variables sont décrites dans `.env.example`.

1. Donne à Coolify l'accès au dépôt privé `https://github.com/Oxilian37/LaTraque.git` avec une GitHub App (**Sources > New source > GitHub App**) ou une Deploy Key en lecture seule.
2. Crée une ressource **Git Repository (with GitHub App)**, ou **Private Git Repository (with Deploy Key)** avec l'adresse `git@github.com:Oxilian37/LaTraque.git`. Choisis la branche `coolify` et le build pack **Docker Compose**.
3. Dans **Domains**, mets ton domaine en `https` avec le port interne `8787`, puis lance **Deploy**.

Le proxy de Coolify transmet les WebSockets sans réglage. L'adresse du jeu est `wss://ton-domaine/ws`. Garde une seule instance du serveur : les parties en cours vivent dans sa mémoire. Le vocal passe par la même connexion que le jeu.

Pour essayer l'image en local :

```bash
docker build -t la-traque .
docker run --rm -p 8787:8787 -v traque-data:/data la-traque
```

### Carte et lieux

Le fond de carte vient des serveurs publics d'OpenStreetMap, ce qui convient à un petit groupe d'amis ([règles d'usage](https://operations.osmfoundation.org/policies/tiles/)). Pour un usage plus large, indique un autre fournisseur ou ton propre serveur avec `EXPO_PUBLIC_TILE_URL`. Les lieux des énigmes viennent d'Overpass, avec Nominatim en secours. Si aucun ne répond, le jeu place des points de passage dans la zone.

## Construire et distribuer l'application

Le GPS en arrière-plan et le talkie demandent un build natif. Expo Go ne suffit pas.

### Préparer EAS

Un compte Expo gratuit suffit (15 builds Android et 15 builds iOS par mois au moment de l'écriture).

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest env:set --environment preview --environment production --name EXPO_PUBLIC_SERVER_URL --value wss://jeu.exemple.fr/ws --visibility plaintext
npx eas-cli@latest env:set --environment preview --environment production --name APP_ID --value fr.tonnom.latraque --visibility plaintext
```

### Build de développement

```bash
npx eas-cli@latest build --profile development --platform android
npm start
```

Dans les réglages de l'app, indique l'adresse locale de ton ordinateur, par exemple `ws://192.168.1.20:8787/ws`. Avec Android Studio ou Xcode installés, `npm run android` ou `npm run ios` construit directement sur ta machine.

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
