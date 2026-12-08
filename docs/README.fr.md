<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria pour le web

**Votre Hermes Agent, dans un onglet du navigateur**

Une application web pour [Hermes Agent](https://github.com/NousResearch/hermes-agent), servie à la même adresse que votre passerelle Hermes.<br>
Deux fichiers statiques et aucun serveur propre : elle communique avec la passerelle que vous faites déjà tourner.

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
- C’est une page statique à côté de la passerelle Hermes : elle utilise la connexion de Hermes lui-même et ne communique qu’avec votre propre Hermes.
- Ce n’est pas une extension Hermes. Rien n’est installé dans Hermes, et l’agent ne reçoit ni outil ni hook.

> [!NOTE]
> Talaria est un client non officiel. Il n’est ni conçu, ni approuvé, ni pris en charge par Nous Research.

<p align="center">
  <img src="images/screenshots/chat.png" width="100%" alt="A Talaria chat with a reply that has a table">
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
- L’état de la passerelle, l’utilisation des derniers jours et les extensions installées dans Hermes.

### Dans le navigateur

- Thèmes clair et sombre conformes au contraste WCAG AA, ou qui suivent le système.
- Notifications du navigateur quand une réponse se termine, attend votre réponse ou qu’une tâche planifiée remet son rapport pendant que l’onglet est en arrière-plan. L’onglet Tâches et le titre de l’onglet du navigateur comptent les rapports non lus.
- Raccourcis clavier : ⌘K (Ctrl+K) pour rechercher dans les discussions, ⇧⌘O (Ctrl+Shift+O) pour une nouvelle discussion.
- Une mise en page pour les téléphones comme pour les grands écrans.
- En dix langues, les mêmes que l’app Android : English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch et Italiano. Elle suit les langues du navigateur, ou celle que vous choisissez dans les paramètres.

## Installation

Talaria tient en deux fichiers, `site/index.html` et `site/app.js`. Un proxy inverse les sert sous `/talaria/` et transmet toutes les autres requêtes, WebSocket compris, à la passerelle Hermes. Le navigateur voit ainsi Talaria et Hermes à une seule adresse, si bien que la connexion de Hermes vaut pour les deux.

Il vous faut :

- Hermes 0.23.6 ou version ultérieure, avec la passerelle qui sert la Webapp : `hermes config set webapp.enabled true`.
- Un fournisseur de connexion pour Hermes. Talaria n’a pas de connexion propre et vous envoie vers la page de connexion de Hermes. Voir [Authentification](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) dans la documentation de Hermes.
- Un proxy inverse que vous faites tourner sur l’hôte Hermes ou à côté, par exemple nginx ou Caddy.

> [!IMPORTANT]
> Talaria ne s’installe plus avec `hermes plugins install` et ne fonctionne plus dans un tableau de bord lancé avec `hermes dashboard`. Si vous avez installé une version antérieure, supprimez-la avec `hermes plugins remove talaria`.

### 1. Récupérer les fichiers

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

Les exemples ci-dessous supposent que le clone se trouve dans `/srv/hermes-talaria-web`. `site/` est versionné : il n’y a donc rien à compiler.

### 2. Indiquer à Hermes son adresse publique

Définissez l’adresse que votre navigateur ouvrira, puis redémarrez la passerelle :

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

La passerelle continue d’écouter sur `127.0.0.1:9120` (`webapp.host` et `webapp.port`). `webapp.public_url` active la connexion et indique à Hermes où revenir ensuite.

L’adresse ne peut pas être `localhost` ni `127.0.0.1` : avec l’une d’elles, Hermes laisse la connexion par navigateur désactivée, et Talaria ne peut pas se connecter. Pour tout essayer sur un seul ordinateur, utilisez un nom tel que `http://talaria.localhost:8080`, que les navigateurs résolvent vers ce même ordinateur.

### 3. Configurer le proxy inverse

**nginx**

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name hermes.example.com;
    # ssl_certificate and ssl_certificate_key go here.
    absolute_redirect off;

    location = /talaria { return 301 /talaria/; }
    location /talaria/ {
        alias /srv/hermes-talaria-web/site/;
        index index.html;
    }

    location / {
        proxy_pass http://127.0.0.1:9120;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1h;
        proxy_buffering off;
    }
}
```

**Caddy**

```caddyfile
hermes.example.com {
    redir /talaria /talaria/
    handle_path /talaria/* {
        root * /srv/hermes-talaria-web/site
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

Tout autre proxy fonctionne de la même façon : `/talaria/` est un dossier de fichiers statiques, et tout le reste va à la passerelle, mises à niveau WebSocket autorisées. Gardez le port de la passerelle fermé aux autres machines ; seul le proxy doit pouvoir l’atteindre.

**Hermes dans Docker.** Une passerelle qui écoute sur `127.0.0.1` à l’intérieur de son conteneur est injoignable depuis un autre conteneur. Lancez le proxy dans le réseau du conteneur Hermes (`--network container:<name>`, ou `network_mode: "container:<name>"` dans Compose) et publiez le port du proxy sur le conteneur Hermes.

### 4. Ouvrir Talaria

Rendez-vous sur `https://hermes.example.com/talaria/`. La première visite vous envoie vers la page de connexion de Hermes, puis vous ramène. La Webapp de Hermes reste à `https://hermes.example.com/` ; le sélecteur de bots, en bas à gauche de Talaria, y renvoie.

Pour mettre à jour, lancez `git pull` dans le clone et rechargez la page.

### Où commencent les nouvelles discussions

Les nouvelles discussions, ainsi que l’onglet Fichiers à son ouverture, commencent dans le dossier défini par `terminal.cwd` dans le `config.yaml` du profil. Ce fichier est `~/.hermes/config.yaml` pour le profil par défaut et `~/.hermes/profiles/<name>/config.yaml` pour les autres. Indiquez un chemin complet qui existe, par exemple `cwd: /Users/you/hermes`, puis redémarrez la passerelle.

Avec `cwd: .` ou sans paramètre, le profil par défaut commence dans votre dossier personnel et les autres profils dans leur propre dossier de profil. Les discussions existantes conservent leur dossier.

L’onglet Fichiers rouvre le dernier dossier que vous avez consulté dans ce navigateur. Quand le dossier par défaut change, il repart plutôt du nouveau dossier par défaut.

## Ce qu’elle fait sur votre hôte

- Elle s’exécute dans votre navigateur. Ce n’est pas une extension Hermes : rien n’est installé dans Hermes, l’agent ne reçoit ni outil, ni hook, ni middleware, et rien ne s’exécute dans le processus Hermes.
- Elle ne communique qu’avec l’adresse depuis laquelle elle est chargée, via les routes REST et le socket de la passerelle elle-même, connectée en votre nom. Elle ne charge rien depuis d’autres sites et n’envoie aucune télémétrie.
- Elle ne lit et n’écrit des fichiers sur l’hôte Hermes que lorsque vous utilisez l’onglet Fichiers ou joignez un fichier, via les routes de fichiers de la passerelle, qui décident de ce qui est accessible.
- Elle conserve quelques réglages dans le stockage local de ce navigateur (thème, dernière discussion et dernier onglet, mode Focus, dossier de l’onglet Fichiers, notifications). La connexion reste gérée par Hermes.
- Elle ne vous demande jamais votre mot de passe administrateur. Quand l’agent en a besoin pour une commande, Talaria affiche la commande et vous laisse passer la demande ; vous lancez vous-même la commande si vous le souhaitez. Pour laisser l’agent utiliser `sudo` de lui-même, donnez plutôt le mot de passe à Hermes : ajoutez `SUDO_PASSWORD` au `.env` de votre répertoire Hermes (`~/.hermes/.env`) et redémarrez la passerelle. Hermes l’utilise alors sans demander, et il ne passe jamais par le navigateur.
- Les notifications du navigateur restent désactivées tant que vous ne les activez pas.

## Compiler depuis les sources

Il vous faut Node.js 20 ou version ultérieure. Les sources se trouvent dans `web/` ; `site/`, à la racine du dépôt, est ce que sert le proxy inverse.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` est versionné : chaque modification comprend donc une compilation. `app.js` contient tout : React, toutes les langues, la feuille de style, KaTeX et ses polices, highlight.js et les licences des paquets inclus qu’affiche Paramètres → À propos.

## État du projet

Talaria pour le web suit l’app Android : elle reprend les mêmes fonctionnalités et les mêmes règles de communication avec Hermes, décrites dans les [notes sur les fonctionnalités](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) et les [notes sur l’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) du dépôt Android.

## Remerciements

Talaria s’inspire de [hermes-conduit](https://github.com/kaishi00/hermes-conduit), le client iOS de kaishi00, et est écrit de zéro sur l’API native de Hermes. Il doit son nom aux sandales ailées d’Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) est développé par Nous Research. Les icônes sont des [Phosphor Icons](https://phosphoricons.com).

## Licence

[MIT](../LICENSE), comme [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Les paquets tiers inclus conservent leurs propres licences, répertoriées dans Paramètres → À propos → Licences open source.
