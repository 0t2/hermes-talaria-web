<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria pour le web

**Votre Hermes Agent, dans un onglet du tableau de bord**

Une extension pour le tableau de bord fourni avec [Hermes Agent](https://github.com/NousResearch/hermes-agent). Elle ajoute un onglet Talaria à côté de la discussion intégrée.<br>
Aucun serveur supplémentaire : elle s’exécute dans le tableau de bord que vous avez déjà.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;<b>Français</b>&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[Installation](#installation) · [Journal des modifications](../CHANGELOG.md) · [Talaria pour Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**En bref**

- Les discussions, bots, discussions de groupe, fichiers, tâches planifiées et tableaux de l’app Android [Talaria](https://github.com/0t2/hermes-talaria-android), dans votre navigateur.
- C’est une extension du tableau de bord : elle utilise la connexion du tableau de bord et ne communique qu’avec votre propre Hermes.
- Elle n’ajoute ni outil ni hook à l’agent.

> [!NOTE]
> Talaria est un client non officiel. Il n’est ni conçu, ni approuvé, ni pris en charge par Nous Research.

<p align="center">
  <img src="images/screenshots/chat.png" width="100%" alt="The Talaria tab in the Hermes dashboard, with a reply that has a table">
</p>
<p align="center">
  <img src="images/screenshots/group.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Fonctionnalités

### Discussions

- Les réponses s’affichent en direct, avec Markdown, réflexion et appels d’outils. Arrêtez une réponse, ou envoyez un message pendant qu’elle s’écrit : mettez-le en file d’attente ou guidez l’agent.
- Autorisez les appels d’outils (une fois, pour la discussion, toujours, ou refusez-les), répondez aux questions de l’agent et fournissez-lui une clé quand il la demande. Talaria ne vous demande jamais votre mot de passe administrateur : quand l’agent en veut un, il affiche la commande pour que vous la lanciez vous-même dans un terminal, ou que vous passiez la demande.
- Blocs de code avec coloration syntaxique, formules (KaTeX) et fichiers désignés par l’agent, prévisualisés dans la réponse. Les diagrammes Mermaid s’affichent sous forme de source.
- Images et fichiers dans les deux sens, par glisser-déposer ou par collage. Commandes slash, réactions, nouvelle discussion à partir de n’importe quelle réponse, utilisation et compression du contexte.
- Choisissez le modèle, le niveau de réflexion et la vitesse de chaque discussion.
- La liste des discussions indique celles qui répondent, qui vous attendent ou qui sont non lues. Les discussions peuvent être recherchées, épinglées, renommées et archivées, et sont regroupées par projet.
- Commencez une discussion dans un projet ou dans n’importe quel dossier de l’hôte Hermes.

### Bots et groupes

- Chaque profil Hermes est un bot, avec ses propres discussions, son modèle et ses fonctionnalités.
- Discussions de groupe : des salons de deux à six bots, gérés par Hermes lui-même. Parlez à tous à la fois, ou à un seul avec `@name`.
- Mode Focus : un seul bot ou salon à la fois, tout le reste à portée de clic.

### Votre hôte Hermes

- Parcourez, prévisualisez, modifiez, importez et téléchargez des fichiers sur l’ordinateur qui exécute Hermes.
- Tâches planifiées : créez, modifiez, mettez en pause et lancez. Leurs rapports s’accumulent dans une boîte de réception que vous lisez comme vos e-mails.
- Tableaux Kanban : tâches, responsables, commentaires et agents d’exécution qui s’en occupent.
- Compétences, centre de compétences, outils, serveurs MCP, fournisseurs et modèles de chaque profil, et création de bots.
- L’état de la passerelle, l’utilisation des derniers jours et les extensions du tableau de bord.

### Dans le navigateur

- Thèmes clair et sombre conformes au contraste WCAG AA, ou qui suivent le système.
- Notifications du navigateur quand une réponse se termine, attend votre réponse ou qu’une tâche planifiée remet son rapport pendant que l’onglet est en arrière-plan. Quand le tableau de bord est servi par la passerelle Hermes, l’onglet Tâches et le titre de l’onglet du navigateur comptent aussi les rapports non lus ; un tableau de bord lancé avec `hermes dashboard` ne tient pas ce compte.
- Raccourcis clavier : ⌘K (Ctrl+K) pour rechercher dans les discussions, ⇧⌘O (Ctrl+Shift+O) pour une nouvelle discussion.
- Une mise en page pour les téléphones comme pour les grands écrans.
- En dix langues, les mêmes que l’app Android : English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch et Italiano. Elle suit les langues du navigateur, ou celle que vous choisissez dans les paramètres.

## Installation

Il vous faut Hermes 0.23.4 ou version ultérieure, et un tableau de bord (`hermes dashboard`) auquel vous pouvez vous connecter.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Rechargez ensuite la page du tableau de bord. Talaria apparaît dans la barre latérale après Chat ; le tableau de bord n’a pas besoin d’être redémarré. Hermes signale que l’extension ne vient pas de son catalogue, l’analyse, puis l’installe. Hermes la conserve sous forme de copie Git : `hermes plugins check-updates` et la page Plugins du tableau de bord peuvent donc savoir quand une nouvelle version est disponible. Pour mettre à jour, lancez `hermes plugins update talaria` et rechargez la page.

### Installation par copie

Si l’hôte Hermes ne peut pas joindre GitHub, copiez plutôt une version compilée :

1. Copiez l’extension dans le dossier `plugins/talaria/` de votre répertoire Hermes, en laissant le dossier `dashboard/` tel quel. Le répertoire Hermes est `~/.hermes`, ou `$HERMES_HOME` s’il est défini (`/opt/data` dans l’image Docker). Depuis un clone de ce dépôt :

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Activez-la : dans le tableau de bord, ouvrez Plugins et appuyez sur Enable pour talaria, ou lancez `hermes plugins enable talaria`.
3. Rechargez la page du tableau de bord. Talaria apparaît dans la barre latérale après Chat. Le tableau de bord n’a pas besoin d’être redémarré.

Pour mettre à jour, refaites l’étape 1. Elle remplace `dashboard/dist/` en entier : `dist/index.js` est un petit chargeur qui importe l’app depuis `dist/app/` et les textes de votre langue depuis `dist/app/locales/`, et les noms des chunks changent à chaque compilation, si bien que les anciens laissés sur place s’accumuleraient.

### Où commencent les nouvelles discussions

Les nouvelles discussions, ainsi que l’onglet Fichiers à son ouverture, commencent dans le dossier défini par `terminal.cwd` dans le `config.yaml` du profil. Ce fichier est `~/.hermes/config.yaml` pour le profil par défaut et `~/.hermes/profiles/<name>/config.yaml` pour les autres. Indiquez un chemin complet qui existe, par exemple `cwd: /Users/you/hermes`, puis redémarrez le tableau de bord.

Le dossier depuis lequel vous lancez `hermes dashboard` n’a aucune influence, car le tableau de bord lit directement ce paramètre. Avec `cwd: .` ou sans paramètre, le profil par défaut commence dans votre dossier personnel et les autres profils dans leur propre dossier de profil. Les discussions existantes conservent leur dossier.

L’onglet Fichiers rouvre le dernier dossier que vous avez consulté dans ce navigateur. Quand le dossier par défaut change, il repart plutôt du nouveau dossier par défaut.

## Ce qu’elle fait sur votre hôte

- Elle s’exécute dans votre navigateur, dans la page du tableau de bord. `__init__.py` n’enregistre rien : l’agent ne reçoit ni outil, ni hook, ni middleware, et rien ne s’exécute dans le processus Hermes.
- Elle ne communique qu’avec le tableau de bord qui la charge, via les routes REST et le socket de passerelle du tableau de bord lui-même, connectée en votre nom. Elle ne charge rien depuis d’autres sites et n’envoie aucune télémétrie.
- Elle ne lit et n’écrit des fichiers sur l’hôte Hermes que lorsque vous utilisez l’onglet Fichiers ou joignez un fichier, via les routes de fichiers du tableau de bord, qui décident de ce qui est accessible.
- Elle conserve quelques réglages dans le stockage local de ce navigateur (thème, dernière discussion et dernier onglet, mode Focus, dossier de l’onglet Fichiers, notifications). La connexion reste gérée par le tableau de bord.
- Elle ne vous demande jamais votre mot de passe administrateur. Quand l’agent en a besoin pour une commande, Talaria affiche la commande et vous laisse passer la demande ; vous lancez vous-même la commande si vous le souhaitez. Pour laisser l’agent utiliser `sudo` de lui-même, donnez plutôt le mot de passe à Hermes : ajoutez `SUDO_PASSWORD` au `.env` de votre répertoire Hermes (`~/.hermes/.env`) et redémarrez le tableau de bord. Hermes l’utilise alors sans demander, et il ne passe jamais par le navigateur.
- Les notifications du navigateur restent désactivées tant que vous ne les activez pas.

`hermes plugins validate` réussit, et son analyse de sécurité juge l’extension sûre.

## Compiler depuis les sources

Il vous faut Node.js 20 ou version ultérieure. Les sources se trouvent dans `web/` ; la racine du dépôt est l’extension telle que Hermes l’installe.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` est versionné : chaque modification comprend donc une compilation. La compilation écrit aussi `dashboard/dist/licenses.json`, les licences des paquets inclus qu’affiche Paramètres → À propos. `package.json` se trouve dans `web/` et non à la racine, pour que Hermes ne propose pas d’installer des paquets Node quand il installe l’extension.

## État du projet

Talaria pour le web suit l’app Android : elle reprend les mêmes fonctionnalités et les mêmes règles de communication avec Hermes, décrites dans les [notes sur les fonctionnalités](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) et les [notes sur l’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) du dépôt Android.

## Remerciements

Talaria s’inspire de [hermes-conduit](https://github.com/kaishi00/hermes-conduit), le client iOS de kaishi00, et est écrit de zéro sur l’API native de Hermes. Il doit son nom aux sandales ailées d’Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) est développé par Nous Research. Les icônes sont des [Phosphor Icons](https://phosphoricons.com).

## Licence

[MIT](../LICENSE), comme [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Les paquets tiers inclus conservent leurs propres licences, répertoriées dans Paramètres → À propos → Licences open source, dans l’onglet.
