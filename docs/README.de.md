<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria für das Web

**Ihr Hermes Agent, in einem Browser-Tab**

Eine Web-App für [Hermes Agent](https://github.com/NousResearch/hermes-agent), bereitgestellt unter derselben Adresse wie Ihr Hermes-Gateway.<br>
Zwei statische Dateien und kein eigener Server: Sie spricht mit dem Gateway, das Sie bereits betreiben.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;<b>Deutsch</b>&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[Installation](#installation) · [Änderungsprotokoll](../CHANGELOG.md) · [Talaria für Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**Kurz gesagt**

- Die Chats, Bots, Gruppenchats, Dateien, geplanten Aufgaben und Boards der Android-App [Talaria](https://github.com/0t2/hermes-talaria-android), in Ihrem Browser.
- Talaria ist eine statische Seite neben dem Hermes-Gateway: Es nutzt die Anmeldung von Hermes selbst und spricht nur mit Ihrem eigenen Hermes.
- Es ist kein Hermes-Plugin. In Hermes wird nichts installiert, und der Agent erhält keine Werkzeuge oder Hooks.

> [!NOTE]
> Talaria ist ein inoffizieller Client. Er wird von Nous Research weder entwickelt noch unterstützt oder empfohlen.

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

## Funktionen

### Chat

- Antworten erscheinen live, mit Markdown, Denkprozess und Tool-Aufrufen. Stoppen Sie eine Antwort oder senden Sie eine Nachricht, während sie noch läuft: Stellen Sie sie in die Warteschlange oder lenken Sie den Agenten.
- Geben Sie Tool-Aufrufe frei (einmal, für den Chat, immer – oder lehnen Sie sie ab), beantworten Sie Rückfragen des Agenten und geben Sie ihm einen Schlüssel, wenn er danach fragt. Talaria fragt nie nach Ihrem Administratorpasswort: Braucht der Agent eines, zeigt Talaria den Befehl an, damit Sie ihn selbst in einem Terminal ausführen oder überspringen können.
- Codeblöcke mit Syntaxhervorhebung, Formeln (KaTeX) und Dateien, auf die der Agent verweist, als Vorschau in der Antwort. Mermaid-Diagramme werden als Quelltext angezeigt.
- Bilder und Dateien in beide Richtungen, per Ablegen oder Einfügen. Slash-Befehle, Reaktionen, Verzweigen ab jeder Antwort, Nutzung und Kontextkomprimierung.
- Wählen Sie Modell, Denktiefe und Geschwindigkeit für jeden Chat.
- Die Chatliste zeigt, welche Chats gerade antworten, auf Sie warten oder ungelesen sind. Chats lassen sich durchsuchen, anheften, umbenennen und archivieren und sind nach Projekt gruppiert.
- Beginnen Sie einen Chat in einem Projekt oder in einem beliebigen Ordner auf dem Hermes-Host.

### Bots und Gruppen

- Jedes Hermes-Profil ist ein Bot mit eigenen Chats, eigenem Modell und eigenen Funktionen.
- Gruppenchats: Räume mit zwei bis sechs Bots, die Hermes selbst betreibt. Sprechen Sie alle an oder einen einzelnen per `@name`.
- Fokusmodus: jeweils ein Bot oder Raum, alles andere ist nur einen Klick entfernt.

### Ihr Hermes-Host

- Dateien auf dem Rechner, auf dem Hermes läuft, durchsuchen, in der Vorschau ansehen, bearbeiten, hochladen und herunterladen.
- Geplante Aufgaben: erstellen, bearbeiten, pausieren und ausführen. Ihre Berichte sammeln sich in einem Posteingang, den Sie wie E-Mails lesen können.
- Kanban-Boards: Aufgaben, Zuweisungen, Kommentare und die Worker, die daran arbeiten.
- Skills, die Skill-Zentrale, Werkzeuge, MCP-Server, Anbieter und Modelle für jedes Profil sowie neue Bots.
- Der Zustand des Gateways, die Nutzung der letzten Tage und die in Hermes installierten Plugins.

### Im Browser

- Helle und dunkle Designs mit Kontrast nach WCAG AA, oder wie das System.
- Browserbenachrichtigungen, wenn eine Antwort fertig ist, etwas Ihre Antwort braucht oder ein geplanter Auftrag seinen Bericht liefert, während der Tab im Hintergrund ist. Der Tab „Aufträge“ und der Titel des Browser-Tabs zählen ungelesene Berichte.
- Tastenkürzel: ⌘K (Ctrl+K) zum Durchsuchen der Chats, ⇧⌘O (Ctrl+Shift+O) für einen neuen Chat.
- Ein Layout für Smartphones ebenso wie für breite Bildschirme.
- In zehn Sprachen, denselben wie in der Android-App: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch und Italiano. Es folgt den Sprachen des Browsers oder der Sprache, die Sie in den Einstellungen wählen.

## Installation

Talaria besteht aus zwei Dateien, `site/index.html` und `site/app.js`. Ein Reverse-Proxy liefert sie unter `/talaria/` aus und leitet alle anderen Anfragen, auch WebSocket, an das Hermes-Gateway weiter. Der Browser sieht Talaria und Hermes dadurch unter einer Adresse, sodass die Anmeldung von Hermes für beide gilt.

Sie benötigen:

- Hermes 0.23.6 oder neuer, wobei das Gateway die Webapp bereitstellt: `hermes config set webapp.enabled true`.
- Einen Anmeldeanbieter für Hermes. Talaria hat keine eigene Anmeldung und schickt Sie zur Anmeldeseite von Hermes. Siehe [Authentifizierung](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) in der Hermes-Dokumentation.
- Einen Reverse-Proxy, den Sie auf dem Hermes-Host oder daneben betreiben, etwa nginx oder Caddy.

> [!IMPORTANT]
> Talaria wird nicht mehr mit `hermes plugins install` installiert und läuft nicht mehr in einem mit `hermes dashboard` gestarteten Dashboard. Wenn Sie eine frühere Version installiert haben, entfernen Sie sie mit `hermes plugins remove talaria`.

### 1. Dateien holen

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

Die folgenden Beispiele gehen davon aus, dass der Klon unter `/srv/hermes-talaria-web` liegt. `site/` ist eingecheckt, es gibt also nichts zu bauen.

### 2. Hermes seine öffentliche Adresse mitteilen

Legen Sie die Adresse fest, die Ihr Browser öffnen wird, und starten Sie dann das Gateway neu:

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

Das Gateway lauscht weiterhin auf `127.0.0.1:9120` (`webapp.host` und `webapp.port`). `webapp.public_url` schaltet die Anmeldung ein und teilt Hermes mit, wohin es danach zurückkehren soll.

Die Adresse darf weder `localhost` noch `127.0.0.1` sein: Damit lässt Hermes die Anmeldung im Browser ausgeschaltet, und Talaria kann sich nicht anmelden. Um alles auf einem einzigen Rechner auszuprobieren, verwenden Sie einen Namen wie `http://talaria.localhost:8080`, den Browser auf denselben Rechner auflösen.

### 3. Reverse-Proxy einrichten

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

Jeder andere Proxy funktioniert genauso: `/talaria/` ist ein Ordner mit statischen Dateien, und alles andere geht an das Gateway, wobei WebSocket-Upgrades erlaubt sind. Halten Sie den Port des Gateways für andere Rechner geschlossen; nur der Proxy sollte ihn erreichen.

**Hermes in Docker.** Ein Gateway, das in seinem Container auf `127.0.0.1` lauscht, ist von einem anderen Container aus nicht erreichbar. Lassen Sie den Proxy im Netzwerk des Hermes-Containers laufen (`--network container:<name>`, in Compose `network_mode: "container:<name>"`) und veröffentlichen Sie den Port des Proxys am Hermes-Container.

### 4. Talaria öffnen

Rufen Sie `https://hermes.example.com/talaria/` auf. Beim ersten Besuch werden Sie zur Anmeldeseite von Hermes geschickt und danach zurückgebracht. Die Hermes-Webapp bleibt unter `https://hermes.example.com/`; der Bot-Umschalter unten links in Talaria verlinkt dorthin.

Zum Aktualisieren führen Sie im Klon `git pull` aus und laden die Seite neu.

### Wo neue Chats beginnen

Neue Chats und der Tab „Dateien“ beim Öffnen beginnen in dem Ordner, der in der `config.yaml` des Profils unter `terminal.cwd` festgelegt ist. Diese Datei ist `~/.hermes/config.yaml` für das Standardprofil und `~/.hermes/profiles/<name>/config.yaml` für die anderen. Setzen Sie dort einen vollständigen, existierenden Pfad, etwa `cwd: /Users/you/hermes`, und starten Sie das Gateway dann neu.

Bei `cwd: .` oder ohne Einstellung beginnt das Standardprofil in Ihrem Home-Ordner und die anderen Profile in ihrem jeweiligen Profilordner. Bestehende Chats behalten ihren Ordner.

Der Tab „Dateien“ öffnet wieder den Ordner, den Sie in diesem Browser zuletzt angesehen haben. Ändert sich der Standardordner, beginnt er stattdessen beim neuen Standard.

## Was es auf Ihrem Host tut

- Es läuft in Ihrem Browser. Es ist kein Hermes-Plugin: In Hermes wird nichts installiert, der Agent erhält keine Werkzeuge, Hooks oder Middleware, und im Hermes-Prozess läuft nichts.
- Es spricht nur mit der Adresse, von der es geladen wird, über die eigenen REST-Routen und den Socket des Gateways, angemeldet als Sie. Es lädt nichts von anderen Websites und sendet keine Telemetrie.
- Es liest und schreibt Dateien auf dem Hermes-Host nur, wenn Sie den Tab „Dateien“ verwenden oder eine Datei anhängen, und zwar über die Dateirouten des Gateways, die entscheiden, worauf zugegriffen werden darf.
- Es speichert einige Einstellungen im lokalen Speicher dieses Browsers (Design, letzter Chat und Tab, Fokusmodus, Ordner des Tabs „Dateien“, Benachrichtigungen). Die Anmeldung bleibt bei Hermes.
- Es fragt nie nach Ihrem Administratorpasswort. Braucht der Agent eines für einen Befehl, zeigt Talaria den Befehl an und lässt Sie die Anfrage überspringen; wenn Sie den Befehl ausführen möchten, tun Sie das selbst. Soll der Agent `sudo` eigenständig verwenden, geben Sie das Passwort stattdessen Hermes: Fügen Sie `SUDO_PASSWORD` zur `.env` in Ihrem Hermes-Home-Verzeichnis (`~/.hermes/.env`) hinzu und starten Sie das Gateway neu. Hermes verwendet es dann ohne Rückfrage, und es gelangt nie in den Browser.
- Browserbenachrichtigungen sind aus, bis Sie sie einschalten.

## Aus dem Quellcode bauen

Sie benötigen Node.js 20 oder neuer. Der Quellcode liegt in `web/`; `site/` im Stammverzeichnis des Repositorys ist das, was der Reverse-Proxy ausliefert.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` ist eingecheckt, daher gehört zu jeder Änderung ein Build. `app.js` enthält alles: React, alle Sprachen, das Stylesheet, KaTeX samt Schriften, highlight.js und die Lizenzen der gebündelten Pakete, die unter Einstellungen → Info angezeigt werden.

## Status

Talaria für das Web folgt der Android-App: Es übernimmt dieselben Funktionen und dieselben Regeln für die Kommunikation mit Hermes, die in den [Funktionsnotizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) und [API-Notizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) des Android-Repositorys beschrieben sind.

## Danksagung

Talaria ist von [hermes-conduit](https://github.com/kaishi00/hermes-conduit) inspiriert, dem iOS-Client von kaishi00, und wurde von Grund auf auf Basis der nativen Hermes-API geschrieben. Benannt ist es nach den geflügelten Sandalen des Hermes benannt. [Hermes Agent](https://github.com/NousResearch/hermes-agent) stammt von Nous Research. Die Icons sind [Phosphor Icons](https://phosphoricons.com).

## Lizenz

[MIT](../LICENSE), wie [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Die gebündelten Drittanbieterpakete behalten ihre eigenen Lizenzen. Sie sind unter Einstellungen → Info → Open-Source-Lizenzen aufgeführt.
