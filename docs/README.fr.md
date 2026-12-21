<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria pour le web

**Votre Hermes Agent, dans un onglet du navigateur**

Une application web pour [Hermes Agent](https://github.com/NousResearch/hermes-agent), servie à la même adresse que votre passerelle Hermes.<br>
Quelques fichiers statiques et aucun serveur propre : elle communique avec la passerelle que vous faites déjà tourner.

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
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Fonctionnalités

### Discussions

- Les réponses s’affichent en direct, avec Markdown, réflexion et appels d’outils. Arrêtez une réponse, ou envoyez un message pendant qu’elle s’écrit : mettez-le en file d’attente ou guidez l’agent.
- Autorisez les appels d’outils (une fois, pour la discussion, toujours, ou refusez-les), répondez aux questions de l’agent et fournissez-lui une clé quand il la demande.
- Saisissez `/env MY_API_KEY` dans la discussion pour ouvrir le formulaire du fichier `.env` du profil. Saisissez la valeur uniquement dans le champ masqué ou sélectionnez-la dans la boîte de réception privée.
- Dans la boîte de réception, sélectionnez « Privé » en haut à droite. Associez votre appareil hors ligne avec [Talaria CLI](https://github.com/0t2/talaria-cli#install) sur votre Mac pour recevoir du texte et des fichiers chiffrés en dehors des discussions.
- Blocs de code avec coloration syntaxique, formules (KaTeX) et fichiers désignés par l’agent, prévisualisés dans la réponse. Les diagrammes Mermaid sont dessinés une fois la réponse terminée.
- Images et fichiers dans les deux sens, par glisser-déposer ou par collage. Commandes slash, réactions, nouvelle discussion à partir de n’importe quelle réponse, utilisation et compression du contexte.
- Dictez un message au micro et faites lire une réponse à voix haute, grâce à la reconnaissance et à la synthèse vocales de Hermes lui-même. Si le fournisseur du bot sait les diffuser en continu, les mots s’affichent pendant que vous parlez.
- Choisissez le modèle, le niveau de réflexion et la vitesse de chaque discussion.
- La liste des discussions indique celles qui répondent, qui vous attendent ou qui sont non lues. Les discussions peuvent être recherchées, épinglées, renommées et archivées, et sont regroupées par projet.
- Commencez une discussion dans un projet ou dans n’importe quel dossier de l’hôte Hermes.

### Bots et groupes

- Chaque profil Hermes est un bot, avec ses propres discussions, son modèle et ses fonctionnalités.
- Discussions de groupe : des salons de deux à six bots, gérés par Hermes lui-même. Parlez à tous à la fois, ou à un seul avec `@name`.
- Mode Focus : un seul bot ou salon à la fois, tout le reste à portée de clic.

### Votre hôte Hermes

- Parcourez, prévisualisez, modifiez, importez et téléchargez des fichiers sur l’ordinateur qui exécute Hermes. L’audio et la vidéo se lisent dans la page et les PDF s’ouvrent dans la visionneuse du navigateur, dans l’onglet Fichiers comme dans les chats.
- Un terminal sur cet ordinateur, ouvert depuis l’onglet Fichiers dans le dossier affiché. Les programmes plein écran comme `top`, `vim` et `less` y fonctionnent. Le fermer termine le shell.
- Tâches planifiées : créez, modifiez, mettez en pause et lancez. Leurs rapports s’accumulent dans une boîte de réception que vous lisez comme vos e-mails.
- Tableaux Kanban : tâches, responsables, commentaires et agents d’exécution qui s’en occupent.
- L’écran d’un bot, quand Hermes lui fait tourner un bureau : regardez-le, démarrez-le ou arrêtez-le, et prenez le contrôle.
- Compétences, centre de compétences, outils, serveurs MCP, fournisseurs et modèles de chaque profil, et création de bots.
- L’état de la passerelle, l’utilisation des derniers jours et les extensions installées dans Hermes.

### Dans le navigateur

- Thèmes clair et sombre conformes au contraste WCAG AA, ou qui suivent le système.
- Notifications du navigateur quand une réponse se termine, attend votre réponse ou qu’une tâche planifiée remet son rapport pendant que l’onglet est en arrière-plan. La boîte de réception regroupe les demandes, les discussions non lues et les rapports de tous les bots. Filtrez par bot ou marquez les discussions et rapports correspondants comme lus.
- Raccourcis clavier : ⌘K (Ctrl+K) pour rechercher dans les discussions, ⇧⌘O (Ctrl+Shift+O) pour une nouvelle discussion.
- Une mise en page pour les téléphones comme pour les grands écrans.
- En dix langues, les mêmes que l’app Android : English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch et Italiano. Elle suit les langues du navigateur, ou celle que vous choisissez dans les paramètres.

## Installation

**TL;DR :** clonez ce dépôt, indiquez à Hermes l’adresse que votre navigateur ouvrira, et laissez un proxy inverse servir `site/` sous `/talaria/` devant la passerelle. Ou donnez [le prompt ci-dessous](#laisser-votre-hermes-sen-charger) à votre Hermes : il examine votre installation et suggère laquelle des trois façons convient.

| | TL;DR | À choisir quand |
|---|---|---|
| **Un domaine à vous** | nginx ou Caddy avec un certificat, comme à l’[étape 3](#3-configurer-le-proxy-inverse). | Vous faites déjà tourner un proxy avec HTTPS sur cet hôte, ou vous voulez joindre Hermes sans VPN. |
| **[Tailscale](#exemple--caddy-derrière-tailscale-serve)** | Caddy en loopback, et une ligne `tailscale serve` pour le HTTPS. Aucun certificat à gérer, aucun port ouvert. | L’hôte Hermes est sur un tailnet et vous ne l’ouvrez que depuis vos propres appareils. |
| **Un seul ordinateur** | Un nom tel que `http://talaria.localhost:8080`, sans HTTPS. | Vous voulez l’essayer sur l’ordinateur où tourne Hermes. |

Talaria est le dossier `site/` : `index.html`, `app.js`, `inbox/` (chargé à l’ouverture de la boîte de réception privée), `math/` (chargé à la première formule), `mermaid/`, où le navigateur ne va chercher des fichiers que lorsqu’une réponse contient un diagramme, et `terminal/`, chargé seulement quand vous ouvrez un terminal. Un proxy inverse sert le dossier sous `/talaria/` et transmet toutes les autres requêtes, WebSocket compris, à la passerelle Hermes. Le navigateur voit ainsi Talaria et Hermes à une seule adresse, si bien que la connexion de Hermes vaut pour les deux.

Il vous faut :

- Talaria prend en charge Hermes 0.23.6 et 1.0.0 et est testé avec ces deux versions. Activez la Webapp de la passerelle avec `hermes config set webapp.enabled true`. « Arrêter » termine la réponse ; les messages en attente sont envoyés ensuite, depuis la file d’attente de la passerelle ou, sur les serveurs qui n’en ont pas, depuis la page.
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

<a name="hermes-connection"></a>

### 3. Configurer le proxy inverse

**nginx**

La compression réduit la taille du téléchargement JavaScript lors de la première visite et après les mises à jour.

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
        gzip on;
        gzip_types text/javascript application/javascript;
        gzip_vary on;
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
        # Dictations, pictures and files go to Hermes in one request; nginx refuses over 1 MB by default.
        client_max_body_size 40m;
    }
}
```

**Caddy**

```caddyfile
hermes.example.com {
    redir /talaria /talaria/
    handle_path /talaria/* {
        encode zstd gzip
        root * /srv/hermes-talaria-web/site
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

Tout autre proxy fonctionne de la même façon : `/talaria/` est un dossier de fichiers statiques, sous-dossiers compris, et tout le reste va à la passerelle, mises à niveau WebSocket autorisées. Servez les fichiers `.js` avec un `Content-Type` JavaScript, comme `text/javascript`, ainsi que le font le `mime.types` habituel de nginx et Caddy : les navigateurs n’exécutent pas un script de module d’un autre type. Gardez le port de la passerelle fermé aux autres machines ; seul le proxy doit pouvoir l’atteindre.

**Hermes dans Docker.** Une passerelle qui écoute sur `127.0.0.1` à l’intérieur de son conteneur est injoignable depuis un autre conteneur. Lancez le proxy dans le réseau du conteneur Hermes (`--network container:<name>`, ou `network_mode: "container:<name>"` dans Compose) et publiez le port du proxy sur le conteneur Hermes.

### 4. Ouvrir Talaria

Rendez-vous sur `https://hermes.example.com/talaria/`. La première visite vous envoie vers la page de connexion de Hermes, puis vous ramène. La Webapp de Hermes reste à `https://hermes.example.com/` ; le sélecteur de bots, en bas à gauche de Talaria, y renvoie.

Pour mettre à jour, lancez `git pull` dans le clone et rechargez la page.

### En cas de problème

| Symptôme | Points à vérifier |
|---|---|
| `/talaria/` affiche une page vide ou renvoie une erreur 404 | Étapes 1 et 3. Servez tout le dossier `site/` sous `/talaria/`, avec un type de contenu JavaScript pour `app.js`. |
| La page de connexion ne s’affiche jamais ou revient en boucle | Étape 2. Vérifiez le fournisseur d’authentification et réglez `webapp.public_url` sur l’adresse ouverte dans le navigateur, port compris, sans `/talaria/`. Redémarrez la passerelle après toute modification. |
| « Connexion à Hermes impossible » ou erreur 404 dans la liste des discussions sur les anciennes versions | [Étape 3](#hermes-connection). Vérifiez que `webapp.enabled` vaut true et que le proxy transmet `/api/` à la passerelle. Vérifiez `/api/health` à la même adresse, puis cliquez sur **Réessayer**. |
| La liste des discussions s’affiche, mais les réponses n’apparaissent pas en temps réel | [Étape 3](#hermes-connection). Vérifiez que le proxy autorise la mise à niveau vers WebSocket sur `/api/ws`. |

Le problème persiste ? Ouvrez le [formulaire de signalement](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) depuis **Paramètres → Général → À propos** pour que la version de Talaria soit préremplie.

### Exemple : Caddy derrière tailscale serve

**TL;DR :** Caddy écoute en loopback et fait la répartition de `/talaria/` ; `tailscale serve` lui apporte HTTPS à l’intérieur de votre tailnet. Quatre commandes et un petit fichier.

C’est une configuration avec laquelle Talaria est utilisé : Hermes installé directement sur un Mac, Caddy depuis Homebrew, et le navigateur sur un autre appareil du même tailnet. Remplacez `<machine>.<tailnet>.ts.net` par le nom de la machine sur le tailnet (`tailscale status` l’affiche), `8446` par n’importe quel port HTTPS que `tailscale serve status` ne liste pas encore, et `9130` par n’importe quel port local libre.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Le Caddyfile (`/opt/homebrew/etc/Caddyfile` avec Homebrew, `/etc/caddy/Caddyfile` sur la plupart des systèmes Linux) :

```caddyfile
:9130 {
    bind 127.0.0.1
    redir /talaria /talaria/
    handle_path /talaria/* {
        encode zstd gzip
        root * /srv/hermes-talaria-web/site
        header Cache-Control no-cache
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:9120
    }
}
```

```sh
brew services start caddy          # or: sudo systemctl reload caddy
tailscale serve --bg --https=8446 http://127.0.0.1:9130
```

Ouvrez ensuite `https://<machine>.<tailnet>.ts.net:8446/talaria/` sur n’importe quel appareil du tailnet. `tailscale serve` (contrairement à `tailscale funnel`) reste à l’intérieur du tailnet, et Tailscale fournit le certificat. Caddy n’a pas besoin du sien ici, car il n’écoute qu’en loopback.

Pour revenir en arrière : `tailscale serve --https=8446 off`, puis retirez le bloc du Caddyfile.

### Laisser votre Hermes s’en charger

**TL;DR :** collez ceci dans une discussion avec votre Hermes. Il vérifie votre installation, recommande l’une des trois façons selon votre environnement, et attend votre réponse avant de modifier quoi que ce soit. Le prompt est en anglais et fonctionne quelle que soit la langue dans laquelle vous discutez.

```text
Set up Talaria for the web beside this Hermes. Read the README at
https://github.com/0t2/hermes-talaria-web first ("Install"), then work through the steps
below. Ask me before anything that changes this machine outside Hermes, and before you
restart the gateway: a restart interrupts the chats that are running, this one included.

1. Check, and tell me what you found:
   - your Hermes version (Talaria is tested on 0.23.6 and 1.0.0), and `webapp.enabled`,
     `webapp.host`, `webapp.port` and `webapp.public_url` as they are now;
   - whether a sign-in provider is set up for Hermes. Talaria has no sign-in of its own;
   - whether you run on the host or inside a Docker container;
   - whether nginx or Caddy is already installed or running here, and what it serves;
   - whether this machine has Tailscale (`tailscale status`, `tailscale serve status`);
   - whether an older Talaria is installed as a plugin (`hermes plugins list`).

2. Recommend one way, in two or three sentences that name what you found in step 1,
   and wait for my answer:
   - A domain of my own with HTTPS: recommend it when a proxy with a certificate
     already runs here, or when I want to reach Hermes without a VPN. Ask me for the
     domain name.
   - Tailscale: Caddy on loopback and one `tailscale serve` line. Recommend it when
     this machine is on a tailnet and I only open Hermes from my own devices.
   - One computer: `http://talaria.localhost:<port>`. Recommend it when I only want to
     try it on this computer.
   Use the proxy I already have instead of installing a second one. Never suggest
   `localhost` or `127.0.0.1` as the public address: Hermes leaves sign-in off for them.

3. Once I have chosen:
   - clone the repository to a folder you tell me, or use the clone I name;
   - set `webapp.enabled` and `webapp.public_url`, and restart the gateway when I say so;
   - show me the proxy configuration before you apply it. Add to an existing
     configuration; do not replace it. Pick ports that are free, and leave what
     `tailscale serve status` already lists alone;
   - if you are inside a container and cannot do these on the host, give me the
     commands and the configuration filled in for this machine, point out the
     "Hermes in Docker" note in the README, and wait until I say they ran.

4. Check through the public address: `/talaria/` returns the page and `/api/health`
   answers. Tell me what each returned.

5. Finish with the address to open, and say that the first visit goes to Hermes's
   sign-in page. If an older Talaria plugin is installed, offer to remove it with
   `hermes plugins remove talaria`.
```

### Où commencent les nouvelles discussions

Les nouvelles discussions, ainsi que l’onglet Fichiers à son ouverture, commencent dans le dossier défini par `terminal.cwd` dans le `config.yaml` du profil. Ce fichier est `~/.hermes/config.yaml` pour le profil par défaut et `~/.hermes/profiles/<name>/config.yaml` pour les autres. Indiquez un chemin complet qui existe, par exemple `cwd: /Users/you/hermes`, puis redémarrez la passerelle.

Avec `cwd: .` ou sans paramètre, le profil par défaut commence dans votre dossier personnel et les autres profils dans leur propre dossier de profil. Les discussions existantes conservent leur dossier.

L’onglet Fichiers rouvre le dernier dossier que vous avez consulté dans ce navigateur. Quand le dossier par défaut change, il repart plutôt du nouveau dossier par défaut.

## Ce qu’elle fait sur votre hôte

- Elle s’exécute dans votre navigateur. Ce n’est pas une extension Hermes : rien n’est installé dans Hermes, l’agent ne reçoit ni outil, ni hook, ni middleware, et rien ne s’exécute dans le processus Hermes.
- Elle ne communique qu’avec l’adresse depuis laquelle elle est chargée, via les routes REST et le socket de la passerelle elle-même, connectée en votre nom. Elle ne charge rien depuis d’autres sites et n’envoie aucune télémétrie. La seule exception est une police que vous demandez vous-même : tant que « Charger une police depuis Google Fonts » est activé dans les Paramètres (désactivé par défaut), le navigateur télécharge chez Google la feuille de style et les fichiers de cette police à chaque ouverture de la page.
- Hermes contrôle l’accès aux fichiers pour les pièces jointes, les aperçus, l’onglet Fichiers et la boîte de réception privée. Le navigateur conserve la clé d’association dans IndexedDB et déchiffre les messages sur l’appareil.
- Elle n’ouvre un shell sur l’hôte Hermes que lorsque vous ouvrez un terminal dans l’onglet Fichiers, via le socket de terminal propre à la Webapp. Le shell tourne sous l’utilisateur qui exécute Hermes, avec ses droits. Fermer le terminal le termine ; un shell resté sans fenêtre (rechargement, connexion perdue) est terminé par Hermes au bout de 15 minutes.
- Elle conserve quelques réglages dans le stockage local de ce navigateur (thème, taille du texte, police, dernière discussion et dernier onglet, mode Focus, dossier de l’onglet Fichiers, notifications). La connexion reste gérée par Hermes.
- Quand une commande de l’agent a besoin de `sudo`, Talaria affiche la commande et demande le mot de passe de l’hôte, ou vous laisse passer la demande. Le mot de passe va uniquement à votre serveur Hermes, qui le garde jusqu’à son redémarrage ; Talaria ne le stocke pas. Pour laisser l’agent utiliser `sudo` sans demander, ajoutez `SUDO_PASSWORD` au `.env` de votre répertoire Hermes (`~/.hermes/.env`) et redémarrez la passerelle.
- Les notifications du navigateur restent désactivées tant que vous ne les activez pas.
- Elle n’ouvre le micro que pendant que vous dictez, après que vous avez appuyé sur le bouton du micro et l’avez autorisé dans le navigateur. L’enregistrement part chez Hermes pour être transcrit et n’est pas conservé dans le navigateur.

## Compiler depuis les sources

Il vous faut Node.js 20 ou version ultérieure. Les sources se trouvent dans `web/` ; `site/`, à la racine du dépôt, est ce que sert le proxy inverse.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` est versionné : chaque modification comprend donc une compilation. `app.js` contient l’application : React, toutes les langues, la feuille de style, highlight.js et les licences qu’affiche Paramètres → À propos, y compris celles de Mermaid. Mermaid est compilé à part dans `mermaid/`, en modules ES découpés par type de diagramme, parce qu’il pèse plusieurs mégaoctets et que la plupart des réponses n’ont pas de diagramme ; `app.js` ne le charge que lorsqu’une réponse en contient un. xterm.js, qui dessine le terminal sur l’hôte Hermes, est compilé de la même façon dans `terminal/`, avec sa feuille de style, et chargé seulement à l’ouverture d’un terminal. Dès qu’une réponse contient une formule, le navigateur charge KaTeX et ses polices intégrées depuis `math/math.js`.

## État du projet

Talaria pour le web suit l’app Android : elle reprend les mêmes fonctionnalités et les mêmes règles de communication avec Hermes, décrites dans les [notes sur les fonctionnalités](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) et les [notes sur l’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) du dépôt Android.

## Remerciements

Talaria s’inspire de [hermes-conduit](https://github.com/kaishi00/hermes-conduit), le client iOS de kaishi00. C’est un projet indépendant, écrit de zéro sur l’API native de Hermes : il ne partage aucun code avec hermes-conduit et n’est compatible ni avec l’extension de Conduit ni avec son protocole. Il doit son nom aux sandales ailées d’Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) est développé par Nous Research. Les icônes sont des [Phosphor Icons](https://phosphoricons.com).

## Licence

[MIT](../LICENSE), comme [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Les paquets tiers inclus conservent leurs propres licences, répertoriées dans Paramètres → À propos → Licences open source.
