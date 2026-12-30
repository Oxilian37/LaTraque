# Installer La Traque sur iPhone, gratuitement

Ce guide t'explique comment compiler La Traque sur ton Mac et l'installer sur un iPhone branché par câble. Ton compte Apple habituel suffit : pas d'abonnement, pas de TestFlight, pas d'App Store.

Deux limites à connaître avant de commencer :

- L'app cesse de s'ouvrir **7 jours** après l'installation. Il faut alors la réinstaller depuis le Mac.
- Un compte Apple gratuit peut servir pour **3 iPhone au maximum** sur une même période de 7 jours.

Les autres limites sont [en bas de page](#ce-qui-ne-marche-pas-sans-compte-payant).

## Ce qu'il te faut

- Un Mac récent avec macOS Tahoe 26.2 ou plus. Xcode 27 demande une puce Apple (M1 ou plus récente) et macOS 26.6 ou plus. Sur un Mac Intel compatible, utilise Xcode 26.4 à 26.6.
- De la place sur le Mac (prévois plusieurs dizaines de Go) et une connexion Internet.
- Un compte Apple (celui de ton iPhone ou de l'App Store).
- Un iPhone sous iOS 17 ou plus récent (iOS 16.4 suffit avec Xcode 26), son code de déverrouillage et un câble USB qui transmet les données.

## 1. Installer les outils (une seule fois)

### Xcode

1. Ouvre l'**App Store** du Mac, cherche **Xcode** et installe-le. Le téléchargement est volumineux.
2. Ouvre Xcode, accepte la licence et laisse-le installer ses composants. Si Xcode te demande quelles plateformes installer, coche **iOS**.
3. Vérifie dans **Xcode > Settings > Components** que la plateforme iOS est installée. Sinon, clique sur **Get** à côté.

### Node.js et CocoaPods

Ouvre l'app **Terminal** (Cmd+Espace, tape « Terminal », Entrée). Toutes les commandes de ce guide se collent dans le Terminal, puis se lancent avec Entrée.

Installe d'abord [Homebrew](https://brew.sh), qui sert à installer les deux autres outils. Passe cette commande si tu l'as déjà :

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Le Terminal te demande le mot de passe de ton Mac. Rien ne s'affiche quand tu le tapes, c'est normal. À la fin, copie et lance les commandes affichées sous **Next steps**.

Installe ensuite Node.js et CocoaPods :

```bash
brew install node cocoapods
```

Si tu préfères, tu peux aussi installer la version LTS de Node.js depuis [nodejs.org](https://nodejs.org). Les versions 22.13+, 24.3+ et 26+ conviennent.

## 2. Récupérer le projet

Si le dépôt GitHub est privé, demande d'abord à la personne qui gère le projet de t'y donner accès, ou de t'envoyer le projet en fichier ZIP.

1. Ouvre https://github.com/Oxilian37/LaTraque dans ton navigateur.
2. Clique sur le bouton vert **Code**, puis sur **Download ZIP**.
3. Décompresse le ZIP (double-clic dessus).
4. Renomme le dossier obtenu en `LaTraque` et place-le dans ton dossier personnel (dans le Finder : **Aller > Départ**). Évite le Bureau et Documents s'ils sont synchronisés avec iCloud, et évite les espaces dans le nom du dossier.

Tu utilises déjà Git ? Tu peux cloner le dépôt à la place :

```bash
git clone https://github.com/Oxilian37/LaTraque.git ~/LaTraque
```

## 3. Préparer le projet

```bash
cd ~/LaTraque
bash scripts/setup-ios.sh
```

Le script vérifie tes outils, télécharge les dépendances, crée le projet iPhone et l'ouvre dans Xcode. La première fois, compte plusieurs minutes. S'il manque un outil, le script s'arrête et te dit quoi faire.

L'app est préparée pour fonctionner seule, loin du Mac, et se connecte au serveur `wss://traque.lilianjautrou.fr/ws`.

## 4. Connecter ton compte Apple dans Xcode (une seule fois)

1. Dans la barre de menus, ouvre **Xcode > Settings**.
2. Clique sur **Apple Accounts** (ou **Accounts** selon la version).
3. Clique sur **Sign In** (ou sur **+**) et connecte-toi avec ton compte Apple.
4. Ton nom apparaît, suivi de **(Personal Team)**. C'est ton équipe gratuite. Ferme la fenêtre.

## 5. Brancher l'iPhone et activer le mode développeur

1. Branche l'iPhone au Mac et déverrouille-le.
2. Sur l'iPhone, quand il te demande si tu veux te fier à cet ordinateur, accepte et tape ton code.
3. Dans Xcode, en haut de la fenêtre, clique sur le nom de l'appareil affiché à droite de **LaTraque** et choisis **Manage Devices…**. L'app **Device Hub** s'ouvre (avec Xcode 26 : **Window > Devices and Simulators**).
4. Sélectionne l'iPhone dans la colonne de gauche. Si un bouton **Pair** apparaît, clique dessus.
5. Sur l'iPhone, ouvre **Réglages > Confidentialité et sécurité**, descends jusqu'à **Mode développeur** et active-le. Cette option n'apparaît qu'après avoir relié l'iPhone à Xcode.
6. Touche **Redémarrer**. Après le redémarrage, déverrouille l'iPhone, touche **Activer** et tape ton code.
7. Laisse Xcode préparer l'iPhone. La première fois, cela peut durer plusieurs minutes.

Le mode développeur doit rester activé pour que La Traque s'ouvre.

## 6. Signer l'app avec ton compte gratuit

1. Reviens dans la fenêtre du projet. En haut, à droite de **LaTraque**, choisis ton iPhone (pas un simulateur).
2. Dans la colonne de gauche, clique tout en haut sur **LaTraque** (l'icône bleue).
3. Au centre, sous **TARGETS**, sélectionne **LaTraque**, puis ouvre l'onglet **Signing & Capabilities**.
4. Si tu vois le bouton **Set Up Signing**, clique dessus. Choisis ton équipe **(Personal Team)** dans **Team**, garde l'identifiant proposé et clique sur **Set Up**.
5. Si ce bouton n'apparaît pas, coche **Automatically manage signing** et choisis ton équipe **(Personal Team)** dans **Team**.
6. Si un bouton **Register** apparaît, clique dessus.

Si Xcode refuse l'identifiant (`fr.oxilian37.latraque` par défaut), c'est qu'un autre compte l'utilise déjà. Remplace-le dans le champ **Bundle Identifier** par un identifiant à toi, par exemple `fr.camille.latraque`, sans espace ni accent. Le script retiendra ce choix la prochaine fois.

## 7. Installer l'app

Clique sur le bouton **▶** en haut à gauche, ou appuie sur **Cmd+R**. Garde l'iPhone déverrouillé.

La première compilation est longue et peut dépasser dix minutes. Les suivantes vont plus vite. Si le Mac demande l'accès au trousseau pour « codesign », tape le mot de passe du Mac et clique sur **Toujours autoriser**.

À la fin, Xcode peut afficher une erreur disant qu'il n'a pas pu lancer l'app. C'est attendu la première fois : l'icône La Traque est sur l'iPhone, il reste à autoriser le développeur.

## 8. Faire confiance au développeur sur l'iPhone

1. Vérifie que l'iPhone est connecté à Internet.
2. Touche l'icône **La Traque**. Si un message parle d'un développeur non approuvé, touche **Annuler**.
3. Ouvre **Réglages > Général > VPN et gestion de l'appareil**.
4. Dans la partie consacrée aux apps de développeur, touche la ligne qui contient **Apple Development** et l'adresse de ton compte Apple.
5. Touche **Se fier à « … »** (ou **Faire confiance**, selon la version d'iOS) et confirme. Si l'iPhone propose **Autoriser et redémarrer**, accepte puis suis les instructions après le redémarrage.

## 9. Lancer le jeu

1. Dans Xcode, clique sur **■** (Stop), puis débranche l'iPhone.
2. Ouvre **La Traque** et choisis un pseudo.
3. Pour la position, touche **Autoriser**. Choisis d'abord l'option qui autorise pendant l'utilisation de l'app, puis **Toujours autoriser** à la seconde demande. Laisse la position exacte activée.
4. Si le jeu te renvoie vers les réglages, touche **Ouvrir les réglages**, puis **Position > Toujours**, et reviens dans le jeu.
5. Autorise les notifications pour recevoir les alertes écran verrouillé, et le micro si tu veux parler au talkie.
6. Sur l'accueil, le bouton **Créer une partie** doit être actif. L'iPhone est alors connecté au serveur.

Pour un autre iPhone, branche-le et reprends à l'étape 5. Garde le même identifiant d'app tant que tu utilises le même compte Apple.

## Réinstaller après 7 jours

Passé 7 jours, l'app ne s'ouvre plus. Laisse-la sur l'iPhone : en réinstallant par-dessus, le joueur garde son pseudo et son historique.

1. Branche l'iPhone et déverrouille-le.
2. Dans le Terminal :

   ```bash
   cd ~/LaTraque
   bash scripts/setup-ios.sh
   ```

3. Dans Xcode, choisis l'iPhone en haut et clique sur **▶**.
4. Si Xcode signale un problème de signature, vérifie que ton équipe est toujours choisie dans **Signing & Capabilities**.
5. Clique sur **■** et débranche l'iPhone.

Garde le même compte Apple et le même identifiant d'app. Avec un autre identifiant, iOS installe une seconde copie vide de l'app.

### Renouveler en avance, avant une partie

Xcode réutilise l'autorisation en cours jusqu'à son expiration. Si tu réinstalles au bout de 5 jours, il ne reste donc que 2 jours. Pour repartir sur 7 jours complets avant une partie :

1. Quitte Xcode (Cmd+Q).
2. Dans le Finder, appuie sur **Cmd+Maj+G** et colle `~/Library/Developer/Xcode/UserData/Provisioning Profiles`.
3. Mets les fichiers `.mobileprovision` de ce dossier à la corbeille. Xcode en recréera de nouveaux.
4. Relance le script et installe l'app comme ci-dessus.

### Installer une nouvelle version du jeu

Si tu as cloné avec Git, lance `git pull` dans `~/LaTraque`. Si tu es passé par un ZIP, télécharge le nouveau ZIP et remplace l'ancien dossier `~/LaTraque`. Relance ensuite le script et installe par-dessus l'app existante.

## Changer le serveur ou l'identifiant

```bash
bash scripts/setup-ios.sh --server wss://mon-serveur.fr/ws
bash scripts/setup-ios.sh --app-id fr.camille.latraque
```

Le script retient ces valeurs dans `~/.la-traque/ios.conf` pour les fois suivantes.

Un iPhone sur lequel un pseudo existe déjà garde son ancienne adresse. Change-la dans le jeu : icône des réglages en haut à droite de l'accueil, champ **Adresse du serveur**, puis **Enregistrer**.

Autres options : `--clean` repart de zéro, `--no-open` n'ouvre pas Xcode, `--dry-run` montre ce que le script ferait sans rien modifier.

## Ce qui ne marche pas sans compte payant

| Limite | Concrètement |
|---|---|
| 7 jours de validité | Il faut réinstaller l'app depuis le Mac chaque semaine, ou juste avant de jouer. |
| 3 iPhone par compte Apple | Au quatrième iPhone, Xcode refuse. D'après Apple, chaque iPhone enregistré expire au bout de 7 jours. |
| 3 apps par iPhone | Un iPhone ne peut pas avoir plus de 3 apps installées de cette façon en même temps. |
| 10 identifiants d'app | Chaque nouvel identifiant compte pendant 7 jours. Évite d'en essayer beaucoup. |
| Pas d'installation à distance | Ni TestFlight, ni App Store, ni lien ou fichier à envoyer. Chaque iPhone doit être relié à un Mac. |
| Pas de mise à jour automatique | Une nouvelle version du jeu se réinstalle depuis le Mac. |
| Pas de notifications push | Les notifications envoyées par un serveur via Apple sont indisponibles. La Traque n'en utilise pas : ses alertes sont créées par le téléphone pendant la partie. |
| Services Apple réservés | iCloud, achats intégrés, Game Center et d'autres services exigent un compte payant. La Traque ne s'en sert pas. |

Le GPS en arrière-plan, le talkie et les alertes du jeu ne demandent aucun droit réservé aux comptes payants.

**Plus de 3 iPhone ?** Ajoute un autre compte Apple gratuit dans **Xcode > Settings > Apple Accounts**, par exemple celui du joueur, qui le saisit lui-même. Dans **Signing & Capabilities**, choisis son équipe et donne un autre identifiant, par exemple `fr.camille.latraque2`. Note quel compte et quel identifiant vont avec chaque iPhone, pour les réutiliser à la réinstallation.

Ces limites sont fixées par Apple et peuvent changer : [documentation Apple](https://developer.apple.com/help/account/basics/about-your-developer-account).

## En cas de problème

| Problème | Solution |
|---|---|
| `command not found: brew` | Lance les commandes **Next steps** affichées à la fin de l'installation de Homebrew, ou ouvre un nouveau Terminal. |
| Le script dit que Xcode n'est pas sélectionné | `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` |
| L'iPhone n'apparaît pas dans Xcode | Déverrouille-le, essaie un autre câble, redémarre l'iPhone. Vérifie que la plateforme iOS est installée dans **Xcode > Settings > Components**. |
| **Mode développeur** introuvable | Associe d'abord l'iPhone dans Device Hub, ou essaie une fois **▶**. |
| « Failed to register bundle identifier » | Choisis un autre identifiant dans **Bundle Identifier**. |
| « maximum number of registered iPhone devices » | La limite de 3 iPhone est atteinte. Attends la fin des 7 jours ou utilise un autre compte Apple. |
| « maximum number of apps » | Supprime de l'iPhone une autre app installée de cette façon. |
| L'iPhone est trop récent pour ton Xcode | Mets Xcode à jour depuis l'App Store. |
| Erreur de compilation ou de CocoaPods | Quitte Xcode, puis `bash scripts/setup-ios.sh --clean`. |
| L'app affiche un écran de développement Expo | Dans Xcode : **Product > Scheme > Edit Scheme > Run**, mets **Build Configuration** sur **Release**, puis réinstalle. |
| « Serveur injoignable » dans le jeu | Vérifie la connexion de l'iPhone et l'adresse dans les réglages du jeu. https://traque.lilianjautrou.fr/health doit répondre `"ok":true`. |
