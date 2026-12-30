# Installer La Traque sur iPhone gratuitement, depuis un Mac

Ce guide t'explique, étape par étape, comment préparer La Traque sur ton Mac et l'installer sur un iPhone branché par câble. Tout est gratuit : les outils, ton compte Apple habituel et le serveur de jeu, qui est déjà en ligne. Tu n'as besoin ni d'abonnement Apple, ni de TestFlight, ni de publier l'app sur l'App Store.

Deux limites fixées par Apple sont à connaître avant de commencer :

- L'app cesse de s'ouvrir **environ 7 jours** après l'installation. Il faut alors [la réinstaller depuis le Mac](#réinstaller-après-7-jours).
- Un compte Apple gratuit peut servir pour **3 iPhone au maximum** sur une même période de 7 jours. Au-delà, [utilise un autre compte gratuit](#installer-sur-plusieurs-iphone).

Les autres limites sont [en bas de page](#les-limites-du-compte-gratuit).

## En bref

1. [Installe Xcode, Node.js et CocoaPods](#1-installer-les-outils-une-seule-fois) sur le Mac.
2. [Récupère le projet](#2-récupérer-le-projet).
3. [Lance le script](#3-préparer-le-projet) `bash scripts/setup-ios.sh`.
4. [Connecte ton compte Apple](#4-connecter-ton-compte-apple-gratuit-dans-xcode-une-seule-fois) dans Xcode.
5. [Branche l'iPhone](#5-brancher-liphone-et-activer-le-mode-développeur) et active le mode développeur.
6. [Signe l'app](#6-signer-lapp-avec-ton-compte-gratuit) avec ton compte gratuit.
7. [Installe l'app](#7-installer-lapp) avec le bouton **▶** de Xcode.
8. [Fais confiance au développeur](#8-faire-confiance-au-développeur-sur-liphone) sur l'iPhone.
9. [Lance le jeu](#9-lancer-le-jeu).

La première installation est la plus longue, surtout à cause du téléchargement de Xcode. Prévois une marge avant une partie. Si quelque chose bloque, regarde [En cas de problème](#en-cas-de-problème).

## Ce qu'il te faut

- **Un Mac** avec une puce Apple (M1 ou plus récente) et macOS Tahoe 26.6 ou plus récent. Pour vérifier, ouvre le menu Pomme, puis **À propos de ce Mac**. Un Mac Intel sous macOS Tahoe peut aussi convenir, avec quelques réserves [expliquées plus bas](#si-tu-as-un-mac-intel).
- **De la place et Internet** : prévois environ 50 Go libres sur le Mac. Il te faut aussi le mot de passe d'une session administrateur du Mac.
- **Un compte Apple gratuit**, celui que tu utilises déjà sur ton iPhone. Si tu n'en as pas, crée-en un sur [account.apple.com](https://account.apple.com).
- **Un iPhone** sous iOS 17 ou plus récent (**Réglages > Général > Informations**), avec son code de déverrouillage.
- **Un câble USB** qui transmet les données. Certains câbles bon marché servent seulement à recharger.
- **Le projet La Traque** : un accès au dépôt GitHub ou un fichier ZIP envoyé par la personne qui gère le projet.

Tu n'as pas de serveur à installer : l'app se connecte à celui qui est déjà en ligne. Les joueurs sur iPhone et sur Android peuvent jouer ensemble.

## 1. Installer les outils (une seule fois)

| Outil | À quoi il sert | Version nécessaire |
|---|---|---|
| Xcode | L'app d'Apple qui fabrique La Traque et l'installe sur l'iPhone | 26.4 ou plus récente |
| Homebrew | Installe les deux outils suivants | La dernière |
| Node.js | Prépare le code du jeu | 22.13+, 24.3+ ou 26+ |
| CocoaPods | Télécharge les composants iPhone du jeu | La dernière |

### Xcode

1. Ouvre l'**App Store** du Mac, cherche **Xcode** et installe-le. C'est gratuit et le téléchargement est volumineux.
2. Ouvre Xcode, accepte la licence et laisse-le installer ses composants. Si Xcode te demande quelles plateformes installer, coche **iOS**.
3. Dans la barre de menus, ouvre **Xcode > Settings** (ou **Réglages**, raccourci **Cmd+,**), puis **Components**. Vérifie que la plateforme iOS est installée. Sinon, clique sur **Get** à côté et attends la fin du téléchargement.

Xcode est en anglais. Les noms de menus de ce guide sont donc en anglais.

### Node.js et CocoaPods

Ouvre l'app **Terminal** : appuie sur **Cmd+Espace**, tape « Terminal », puis Entrée. Toutes les commandes de ce guide se collent dans le Terminal et se lancent avec Entrée.

Installe d'abord [Homebrew](https://brew.sh). Passe cette commande si tu l'as déjà :

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Le Terminal te demande le mot de passe de ton Mac. Rien ne s'affiche quand tu le tapes, c'est normal. Appuie ensuite sur Entrée pour confirmer.

À la fin, repère la partie **Next steps** et lance les commandes affichées juste en dessous. Sur un Mac à puce Apple, ce sont en général celles-ci :

```bash
echo >> ~/.zprofile
echo 'eval "$(/opt/homebrew/bin/brew shellenv zsh)"' >> ~/.zprofile
eval "$(/opt/homebrew/bin/brew shellenv zsh)"
```

Installe ensuite Node.js et CocoaPods :

```bash
brew install node cocoapods
```

Tu peux aussi installer la version **LTS** de Node.js depuis [nodejs.org](https://nodejs.org), avec l'installeur pour macOS. Dans ce cas, lance seulement `brew install cocoapods`. Les versions 23 et 25 de Node.js ne sont pas acceptées.

### Vérifier que tout est prêt

```bash
xcodebuild -version
node -v
pod --version
```

Chaque commande doit afficher un numéro de version. Si l'une d'elles affiche une erreur, consulte [En cas de problème](#en-cas-de-problème).

### Si tu as un Mac Intel

- Xcode 27 ne fonctionne pas sur un Mac Intel. Il te faut macOS Tahoe 26.2 ou plus récent et **Xcode 26.6**. Si l'App Store ne te le propose pas, connecte-toi gratuitement avec ton compte Apple sur la [page des téléchargements d'Apple](https://developer.apple.com/download/all/?q=Xcode%2026.6), télécharge Xcode 26.6 et place-le dans le dossier **Applications**.
- Avec Xcode 26, un iPhone sous iOS 16.4 suffit. En revanche, un iPhone sous iOS 27 peut être refusé.
- Homebrew ne prend plus officiellement en charge les Mac Intel. L'installation peut être très longue. Prends Node.js sur [nodejs.org](https://nodejs.org) et garde Homebrew seulement pour CocoaPods.

## 2. Récupérer le projet

Le dépôt GitHub est privé. Demande à la personne qui gère le projet de t'y ajouter comme collaborateur, ou de t'envoyer le projet en fichier ZIP. Si on t'a envoyé un ZIP, commence directement au point 3.

1. Connecte-toi à GitHub et ouvre https://github.com/Oxilian37/LaTraque. Une page « 404 » veut dire que tu n'es pas connecté ou que tu n'as pas encore accepté l'invitation.
2. Vérifie que la branche affichée est **main**, clique sur le bouton vert **Code**, puis sur **Download ZIP**.
3. Ouvre le dossier **Téléchargements**. Si tu y trouves un fichier ZIP, double-clique dessus. Safari le décompresse souvent tout seul.
4. Renomme le dossier obtenu (en général `LaTraque-main`) en `LaTraque`.
5. Glisse ce dossier dans ton dossier personnel, celui qui porte ton nom (dans le Finder : **Aller > Départ**, ou **Cmd+Maj+H**).

Quand tu ouvres `~/LaTraque`, tu dois voir directement les dossiers `docs`, `mobile`, `scripts` et `shared`. Évite le Bureau et Documents s'ils sont synchronisés avec iCloud, et évite les espaces dans le nom du dossier.

Pour relire ce guide sans GitHub, lance `open -e ~/LaTraque/docs/installation-iphone.md`.

### Variante avec Git

Git facilite la récupération des nouvelles versions. Comme le dépôt est privé, connecte-toi d'abord avec l'outil de GitHub :

```bash
brew install gh
gh auth login
gh repo clone Oxilian37/LaTraque ~/LaTraque
```

Pendant `gh auth login`, choisis **GitHub.com**, **HTTPS**, accepte d'authentifier Git et connecte-toi avec le navigateur.

## 3. Préparer le projet

```bash
cd ~/LaTraque
bash scripts/setup-ios.sh
```

Le script affiche d'abord le serveur et l'identifiant de l'app. Il vérifie ensuite tes outils, télécharge les dépendances et crée le projet iPhone. La première fois, compte plusieurs minutes. S'il manque un outil, le script s'arrête sur une ligne **Erreur** et te dit quoi faire.

Quand **Projet prêt** s'affiche, le script ouvre le projet dans Xcode et résume les étapes suivantes. S'il ne s'ouvre pas, lance :

```bash
open ~/LaTraque/mobile/ios/LaTraque.xcworkspace
```

Ouvre toujours le fichier `.xcworkspace`. Le fichier `.xcodeproj` qui se trouve à côté ne contient pas tous les composants.

L'app est préparée pour fonctionner seule, loin du Mac. Par défaut, elle utilise :

- le serveur `wss://traque.lilianjautrou.fr/ws` ;
- l'identifiant d'app `fr.oxilian37.latraque`.

Tu peux [changer ces valeurs](#changer-le-serveur-ou-lidentifiant). Si quelqu'un d'autre installe déjà La Traque avec son propre compte Apple, choisis dès le départ un identifiant à toi, par exemple `bash scripts/setup-ios.sh --app-id fr.camille.latraque`.

## 4. Connecter ton compte Apple gratuit dans Xcode (une seule fois)

1. Dans la barre de menus, ouvre **Xcode > Settings** (**Cmd+,**).
2. Clique sur **Apple Accounts** (ou **Accounts** selon la version).
3. Clique sur **Sign In** (ou sur **+**) et connecte-toi avec ton compte Apple. Valide le code de vérification si Apple t'en envoie un.
4. Ton nom apparaît, suivi de **(Personal Team)**. C'est ton équipe gratuite. Si Xcode propose de rejoindre un programme payant, ignore cette proposition.
5. Ferme la fenêtre.

## 5. Brancher l'iPhone et activer le mode développeur

1. Branche l'iPhone au Mac et déverrouille-le. Si le Mac demande s'il faut autoriser l'accessoire, accepte.
2. Sur l'iPhone, quand il te demande si tu veux te fier à cet ordinateur, accepte et tape ton code.
3. Dans Xcode, en haut de la fenêtre, clique sur le nom de l'appareil affiché à droite de **LaTraque** et choisis **Manage Devices…**. L'app **Device Hub** s'ouvre. Tu la trouves aussi dans **Xcode > Open Developer Tool > Device Hub**. Avec Xcode 26, passe par **Window > Devices and Simulators**.
4. Sélectionne l'iPhone dans la colonne de gauche et suis les instructions. Si un bouton **Pair** apparaît, clique dessus.
5. Sur l'iPhone, ouvre **Réglages > Confidentialité et sécurité**, descends tout en bas jusqu'à **Mode développeur** et active-le. Cette option n'apparaît qu'après avoir relié l'iPhone à Xcode.
6. Touche **Redémarrer**. Après le redémarrage, déverrouille l'iPhone, touche **Activer** et tape ton code.
7. Laisse Xcode préparer l'iPhone. La première fois, cela peut durer plusieurs minutes.

Le mode développeur doit rester activé pour que La Traque s'ouvre.

## 6. Signer l'app avec ton compte gratuit

1. Reviens dans la fenêtre du projet. En haut, à droite de **LaTraque**, choisis ton iPhone dans la liste. Ne prends ni un simulateur ni « My Mac ».
2. Dans la colonne de gauche, clique tout en haut sur **LaTraque** (l'icône bleue). Si la colonne est masquée, appuie sur **Cmd+1**.
3. Au centre, sous **TARGETS**, sélectionne **LaTraque**, puis ouvre l'onglet **Signing & Capabilities**.
4. Si tu vois le bouton **Set Up Signing**, clique dessus. Choisis ton équipe **(Personal Team)** dans **Team**, garde l'identifiant proposé et clique sur **Set Up**.
5. Si ce bouton n'apparaît pas, coche **Automatically manage signing** et choisis ton équipe **(Personal Team)** dans **Team**. Si tu vois les onglets **All**, **Debug** et **Release**, choisis **All**.
6. Si un bouton **Register** apparaît, clique dessus.
7. Attends que Xcode indique un profil et un certificat de signature, sans message d'erreur.

Si Xcode refuse l'identifiant, ou si le bouton **Set Up** reste grisé, c'est qu'un autre compte l'utilise déjà. Remplace-le dans le champ **Bundle Identifier** par un identifiant à toi, par exemple `fr.camille.latraque`. Utilise seulement des lettres sans accent, des chiffres, des points et des tirets. Le script retiendra ce choix à son prochain lancement.

## 7. Installer l'app

Clique sur le bouton **▶** (Run) dans la barre du haut de Xcode, ou appuie sur **Cmd+R**. Garde l'iPhone branché et déverrouillé.

La première compilation est longue et peut dépasser dix minutes. Les suivantes vont plus vite. Si le Mac demande l'accès au trousseau pour « codesign », tape le mot de passe du Mac et clique sur **Toujours autoriser**.

À la fin, l'icône **La Traque** apparaît sur l'iPhone. La première fois, Xcode affiche souvent une erreur disant qu'il n'a pas pu lancer l'app (« Could not launch » ou « profile has not been explicitly trusted »). C'est attendu : ferme ce message et passe à l'étape suivante.

## 8. Faire confiance au développeur sur l'iPhone

Si La Traque s'ouvre déjà, passe directement à l'étape 9.

1. Vérifie que l'iPhone est connecté à Internet.
2. Touche l'icône **La Traque**. Si un message parle d'un développeur non approuvé, touche **Annuler**.
3. Ouvre **Réglages > Général > VPN et gestion de l'appareil**.
4. Dans la partie consacrée aux apps de développeur, touche la ligne qui contient **Apple Development** et l'adresse du compte Apple utilisé dans Xcode.
5. Touche **Se fier à « … »** (ou **Faire confiance**, selon la version d'iOS) et confirme. Si l'iPhone propose **Autoriser et redémarrer**, accepte puis suis les instructions après le redémarrage.

Ici, le « développeur » est le compte Apple qui a servi à installer l'app.

## 9. Lancer le jeu

1. Dans Xcode, clique sur **■** (Stop), puis débranche l'iPhone.
2. Ouvre **La Traque**, choisis un pseudo et touche **C'est parti**.
3. Sur l'écran **Avant de sortir**, touche **Autoriser** sous **Position en arrière-plan**. Choisis d'abord l'option qui autorise la position pendant l'utilisation de l'app, en laissant la position exacte activée. À la seconde demande, choisis l'option qui autorise toujours.
4. Autorise les notifications, demandées juste après, pour recevoir les alertes écran verrouillé.
5. Si le jeu te renvoie vers les réglages, touche **Ouvrir les réglages**, puis **Position > Toujours**, et reviens dans le jeu.
6. Pour parler au talkie, touche **Autoriser** sous **Micro**. C'est facultatif.
7. Touche **Continuer**, puis suis le tutoriel ou touche **Passer**.
8. Sur l'accueil, le bouton **Créer une partie** doit être actif. L'iPhone est alors connecté au serveur.

Il faut au moins deux joueurs pour lancer une partie. L'un crée la partie et donne le code à cinq caractères aux autres. La simulation GPS et les bots n'existent pas dans cette version de l'app.

Pour parler écran verrouillé, ouvre le **Menu** pendant une partie et active **Parler écran verrouillé**. Le bouton lecture de l'écran verrouillé ouvre alors le talkie.

Garde le dossier `~/LaTraque` sur le Mac : il te servira pour réinstaller l'app.

## Installer sur plusieurs iPhone

### Jusqu'à 3 iPhone

Branche l'iPhone suivant et reprends à l'[étape 5](#5-brancher-liphone-et-activer-le-mode-développeur). Garde le même compte Apple dans Xcode et le même identifiant d'app. Le compte connecté sur l'iPhone de ton ami peut être différent.

### Plus de 3 iPhone

Chaque compte Apple gratuit couvre 3 iPhone. Pour les suivants :

1. Ajoute un autre compte Apple gratuit dans **Xcode > Settings > Apple Accounts**, par exemple celui du joueur, qui le saisit lui-même.
2. Branche l'iPhone et active le mode développeur ([étape 5](#5-brancher-liphone-et-activer-le-mode-développeur)).
3. Dans **Signing & Capabilities**, choisis l'équipe de ce nouveau compte et donne un autre identifiant, par exemple `fr.camille.latraque2`.
4. Installe l'app et fais confiance au développeur (étapes [7](#7-installer-lapp) à [9](#9-lancer-le-jeu)).

Note quel compte et quel identifiant vont avec chaque iPhone. Le script ne retient que le dernier couple utilisé. À la réinstallation, remets donc dans **Signing & Capabilities** l'équipe et l'identifiant de cet iPhone avant de cliquer sur **▶**.

Un ami qui a un Mac peut aussi suivre ce guide chez lui, avec son propre compte et son propre identifiant.

## Réinstaller après 7 jours

Passé environ 7 jours, l'app ne s'ouvre plus. L'iPhone peut afficher qu'elle n'est plus disponible. **Laisse l'app sur l'iPhone** : en réinstallant par-dessus, le joueur garde son pseudo et son historique. Si tu la supprimes, il repart de zéro.

1. Branche l'iPhone et déverrouille-le.
2. Dans le Terminal :

   ```bash
   cd ~/LaTraque
   bash scripts/setup-ios.sh
   ```

3. Vérifie que la ligne **Identifiant** affichée par le script correspond bien à celle de cet iPhone.
4. Dans Xcode, choisis l'iPhone en haut et clique sur **▶**.
5. Si Xcode signale un problème de signature, vérifie que ton équipe est toujours choisie dans **Signing & Capabilities**.
6. Si l'iPhone le redemande, [fais de nouveau confiance au développeur](#8-faire-confiance-au-développeur-sur-liphone).
7. Clique sur **■**, débranche l'iPhone et ouvre La Traque.

Garde le même compte Apple et le même identifiant d'app. Avec un autre identifiant, iOS installe une seconde copie vide de l'app.

### Renouveler en avance, avant une partie

Les 7 jours comptent à partir du moment où Apple délivre l'autorisation, et Xcode réutilise celle en cours jusqu'à son expiration. Si tu réinstalles au bout de 5 jours, il ne reste donc que 2 jours. Pour repartir sur 7 jours complets avant une partie :

1. Quitte Xcode (**Cmd+Q**).
2. Dans le Finder, appuie sur **Cmd+Maj+G** et colle `~/Library/Developer/Xcode/UserData/Provisioning Profiles`.
3. Mets les fichiers `.mobileprovision` de ce dossier à la corbeille. Xcode en recréera de nouveaux.
4. Relance le script et installe l'app comme ci-dessus.

Le plus simple est d'installer ou de renouveler l'app la veille ou le jour de la partie.

### Installer une nouvelle version du jeu

**Avec Git :**

```bash
cd ~/LaTraque
git pull
bash scripts/setup-ios.sh
```

**Avec un ZIP :**

1. Enregistre d'abord tes réglages, au cas où tu aurais changé l'identifiant dans Xcode :

   ```bash
   cd ~/LaTraque
   bash scripts/setup-ios.sh --no-open
   cd ~
   ```

2. Quitte Xcode et supprime l'ancien dossier `~/LaTraque`.
3. Télécharge le nouveau ZIP et remets le dossier au même endroit, comme à l'[étape 2](#2-récupérer-le-projet).
4. Lance `cd ~/LaTraque`, puis `bash scripts/setup-ios.sh`.

Installe ensuite par-dessus l'app existante.

## Changer le serveur ou l'identifiant

```bash
cd ~/LaTraque
bash scripts/setup-ios.sh --server wss://mon-serveur.fr/ws
bash scripts/setup-ios.sh --app-id fr.camille.latraque
```

Tu peux combiner les deux options dans la même commande. Le script complète l'adresse du serveur : `mon-serveur.fr` ou `https://mon-serveur.fr` deviennent `wss://mon-serveur.fr/ws`. Pour héberger ton propre serveur gratuitement, consulte le [README](../README.md#héberger-gratuitement).

Le script retient ces valeurs dans `~/.la-traque/ios.conf` pour les fois suivantes. Pour les relire :

```bash
cat ~/.la-traque/ios.conf
```

Pour revenir au serveur par défaut, repasse-le avec `--server wss://traque.lilianjautrou.fr/ws`.

L'adresse se règle uniquement avec ce script et n'apparaît pas dans le jeu. Un iPhone sur lequel un pseudo existe déjà garde son ancienne adresse. Pour appliquer la nouvelle, supprime l'app La Traque de l'iPhone avant de la réinstaller depuis Xcode. Tu devras choisir ton pseudo à nouveau.

### Toutes les options du script

| Option | Effet |
|---|---|
| `--server URL` | Change l'adresse du serveur intégrée à l'app |
| `--app-id ID` | Change l'identifiant de l'app |
| `--clean` | Réinstalle les dépendances et régénère le projet iPhone, en gardant tes réglages |
| `--no-open` | Prépare le projet sans ouvrir Xcode |
| `--dry-run` | Vérifie les outils et montre ce que le script ferait, sans rien modifier |
| `--help` | Affiche l'aide |

Le script accepte aussi les variables `EXPO_PUBLIC_SERVER_URL` et `APP_ID`. Les options `--server` et `--app-id` sont prioritaires.

## Les limites du compte gratuit

| Limite | Concrètement |
|---|---|
| Environ 7 jours de validité | Il faut réinstaller l'app depuis le Mac chaque semaine, ou juste avant de jouer. |
| 3 iPhone par compte Apple | Au quatrième iPhone, Xcode refuse. D'après Apple, chaque iPhone enregistré expire au bout de 7 jours. |
| 3 apps par iPhone | Un iPhone ne peut pas avoir plus de 3 apps installées de cette façon en même temps. |
| 10 identifiants d'app | Chaque nouvel identifiant compte pendant 7 jours. Évite d'en essayer beaucoup. |
| Pas d'installation à distance | Il n'y a ni lien ni fichier à envoyer. Chaque iPhone doit être relié à un Mac. |
| Pas de mise à jour automatique | Une nouvelle version du jeu se réinstalle depuis le Mac. |
| Pas de notifications push | Les notifications envoyées par un serveur via Apple sont indisponibles. La Traque n'en utilise pas : ses alertes sont créées par le téléphone pendant la partie. |
| Services Apple réservés | iCloud, achats intégrés, Game Center et d'autres services sont indisponibles. La Traque ne s'en sert pas. |

Le GPS en arrière-plan, le talkie et les alertes du jeu fonctionnent avec un compte gratuit.

Ces limites sont fixées par Apple et peuvent changer : [documentation Apple](https://developer.apple.com/help/account/basics/about-your-developer-account).

## En cas de problème

Pour contrôler tes outils sans rien modifier, lance `bash scripts/setup-ios.sh --dry-run` depuis `~/LaTraque`.

### Outils et script

| Problème | Solution |
|---|---|
| `command not found: brew` | Lance les commandes **Next steps** de l'[étape 1](#nodejs-et-cocoapods). Sur un Mac Intel, remplace `/opt/homebrew` par `/usr/local`. |
| `no such file or directory` avec `cd` ou `bash` | Vérifie que le dossier s'appelle `LaTraque`, qu'il est dans ton dossier personnel et qu'il contient directement `scripts`. |
| « accepte la licence de Xcode » | Ouvre Xcode une fois, ou lance `sudo xcodebuild -license accept`. |
| « Xcode n'est pas sélectionné » ou `xcode-select` | `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` |
| « Xcode … est trop ancien » | Mets à jour macOS, puis Xcode. Il faut Xcode 26.4 ou plus récent. |
| « Node.js … n'est pas pris en charge » | `brew upgrade node`, ou installe la version LTS depuis [nodejs.org](https://nodejs.org). Si tu utilises `nvm`, lance `nvm install --lts`. |
| « CocoaPods est introuvable » | `brew install cocoapods` |
| « CocoaPods a échoué » | Vérifie ta connexion et l'espace disque, puis `brew upgrade cocoapods` et `bash scripts/setup-ios.sh --clean`. |
| « identifiant d'app invalide » | Utilise un identifiant comme `fr.camille.latraque`, sans espace, accent ni `_`. |

### Xcode et iPhone

| Problème | Solution |
|---|---|
| L'iPhone n'apparaît pas dans Xcode | Déverrouille-le, essaie un autre câble, redémarre l'iPhone. Vérifie que la plateforme iOS est installée dans **Xcode > Settings > Components**. |
| L'iPhone est grisé ou indisponible | Survole-le pour lire la raison. Mets à jour iOS ou Xcode selon le message. |
| **Mode développeur** introuvable | Associe d'abord l'iPhone dans Device Hub, ou essaie une fois **▶**. |
| « Signing for "LaTraque" requires a development team » | Choisis ton équipe dans **Signing & Capabilities** ([étape 6](#6-signer-lapp-avec-ton-compte-gratuit)). |
| « Failed to register bundle identifier » | Choisis un autre identifiant dans **Bundle Identifier**. |
| « maximum number of registered iPhone devices » | La limite de 3 iPhone est atteinte. Attends la fin des 7 jours ou [utilise un autre compte Apple](#plus-de-3-iphone). |
| « maximum number of apps » | Supprime de l'iPhone une autre app installée de cette façon. |
| « maximum App ID limit » | Réutilise un identifiant déjà créé ou attends la fin des 7 jours. |
| Erreur de compilation | Quitte Xcode, puis `bash scripts/setup-ios.sh --clean`. Les avertissements jaunes peuvent être ignorés. |
| Erreur liée à `node` après une mise à jour de Node.js | Relance `bash scripts/setup-ios.sh`. |
| La ligne **Apple Development** est absente | Touche l'icône La Traque, puis **Annuler**, et reviens dans les réglages. |
| **Non vérifié** dans les réglages de l'iPhone | Connecte l'iPhone à Internet et touche **Vérifier l'app**. |
| Aucun bouton pour se fier au développeur | Un iPhone géré par une entreprise ou une école peut bloquer cette installation. Utilise un iPhone personnel. |

### Dans le jeu

| Problème | Solution |
|---|---|
| L'app affiche un écran de développement Expo | Dans Xcode : **Product > Scheme > Edit Scheme > Run**, mets **Build Configuration** sur **Release**, puis réinstalle. |
| « Serveur injoignable » | Vérifie la connexion de l'iPhone et l'adresse retenue par le script (`cat ~/.la-traque/ios.conf`). Si tu as changé de serveur, supprime l'app puis réinstalle-la. Ouvre https://traque.lilianjautrou.fr/health dans Safari : la page doit contenir `"ok":true`. |
| Impossible de continuer sans la position | **Réglages > Confidentialité et sécurité > Service de localisation** : active-le, choisis **La Traque**, puis **Toujours**. |
| Pas d'alertes écran verrouillé | **Réglages > Notifications > La Traque** : autorise les notifications. |
| L'app ne s'ouvre plus après une semaine | [Réinstalle-la](#réinstaller-après-7-jours) sans la supprimer. |
