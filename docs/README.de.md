<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria für das Web

**Ihr Hermes Agent, in einem Browser-Tab**

Eine Web-App für [Hermes Agent](https://github.com/NousResearch/hermes-agent), bereitgestellt unter derselben Adresse wie Ihr Hermes-Gateway.<br>
Ein paar statische Dateien und kein eigener Server: Sie spricht mit dem Gateway, das Sie bereits betreiben.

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
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Funktionen

### Chat

- Antworten erscheinen live, mit Markdown, Denkprozess und Tool-Aufrufen. Stoppen Sie eine Antwort oder senden Sie eine Nachricht, während sie noch läuft: Stellen Sie sie in die Warteschlange oder lenken Sie den Agenten.
- Geben Sie Tool-Aufrufe frei (einmal, für den Chat, immer – oder lehnen Sie sie ab), beantworten Sie Rückfragen des Agenten und geben Sie ihm einen Schlüssel, wenn er danach fragt.
- Geben Sie im Chat `/env MY_API_KEY` ein, um das Formular für die `.env` des Profils zu öffnen. Tragen Sie den Wert nur im verdeckten Feld ein oder wählen Sie ihn im privaten Posteingang aus.
- Wählen Sie im Posteingang oben rechts „Privat“. Koppeln Sie Ihr Gerät offline mit [Talaria CLI](https://github.com/0t2/talaria-cli#install) auf Ihrem Mac, um verschlüsselte Texte und Dateien außerhalb des Chats zu empfangen.
- Codeblöcke mit Syntaxhervorhebung, Formeln (KaTeX) und Dateien, auf die der Agent verweist, als Vorschau in der Antwort. Mermaid-Diagramme werden gezeichnet, sobald die Antwort vollständig ist.
- Bilder und Dateien in beide Richtungen, per Ablegen oder Einfügen. Slash-Befehle, Reaktionen, Verzweigen ab jeder Antwort, Nutzung und Kontextkomprimierung.
- Nachrichten mit dem Mikrofon diktieren und Antworten vorlesen lassen, über die Spracherkennung und Sprachausgabe von Hermes selbst. Kann der Anbieter des Bots streamen, erscheinen die Worte schon beim Sprechen.
- Wählen Sie Modell, Denktiefe und Geschwindigkeit für jeden Chat.
- Die Chatliste zeigt, welche Chats gerade antworten, auf Sie warten oder ungelesen sind. Chats lassen sich durchsuchen, anheften, umbenennen und archivieren und sind nach Projekt gruppiert.
- Beginnen Sie einen Chat in einem Projekt oder in einem beliebigen Ordner auf dem Hermes-Host.

### Bots und Gruppen

- Jedes Hermes-Profil ist ein Bot mit eigenen Chats, eigenem Modell und eigenen Funktionen.
- Gruppenchats: Räume mit zwei bis sechs Bots, die Hermes selbst betreibt. Sprechen Sie alle an oder einen einzelnen per `@name`.
- Fokusmodus: jeweils ein Bot oder Raum, alles andere ist nur einen Klick entfernt.

### Ihr Hermes-Host

- Dateien auf dem Rechner, auf dem Hermes läuft, durchsuchen, in der Vorschau ansehen, bearbeiten, hochladen und herunterladen. Audio und Video werden in der Seite abgespielt und PDFs im Viewer des Browsers geöffnet, im Tab „Dateien“ wie in Chats.
- Ein Terminal auf diesem Rechner, geöffnet im Tab „Dateien“ in dem Ordner, den er zeigt. Vollbildprogramme wie `top`, `vim` und `less` laufen darin. Schließen beendet die Shell.
- Geplante Aufgaben: erstellen, bearbeiten, pausieren und ausführen. Ihre Berichte sammeln sich in einem Posteingang, den Sie wie E-Mails lesen können.
- Kanban-Boards: Aufgaben, Zuweisungen, Kommentare und die Worker, die daran arbeiten.
- Der Bildschirm eines Bots, wenn Hermes einen Desktop für ihn betreibt: ansehen, starten oder stoppen und die Steuerung übernehmen.
- Skills, die Skill-Zentrale, Werkzeuge, MCP-Server, Anbieter und Modelle für jedes Profil sowie neue Bots.
- Der Zustand des Gateways, die Nutzung der letzten Tage und die in Hermes installierten Plugins.

### Im Browser

- Helle und dunkle Designs mit Kontrast nach WCAG AA, oder wie das System.
- Browserbenachrichtigungen, wenn eine Antwort fertig ist, etwas Ihre Antwort braucht oder ein geplanter Auftrag seinen Bericht liefert, während der Tab im Hintergrund ist. Der Posteingang bündelt Anfragen, ungelesene Chats und Berichte aller Bots. Sie können nach Bot filtern oder alle passenden Chats und Berichte als gelesen markieren.
- Tastenkürzel: ⌘K (Ctrl+K) zum Durchsuchen der Chats, ⇧⌘O (Ctrl+Shift+O) für einen neuen Chat.
- Ein Layout für Smartphones ebenso wie für breite Bildschirme.
- In zehn Sprachen, denselben wie in der Android-App: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch und Italiano. Es folgt den Sprachen des Browsers oder der Sprache, die Sie in den Einstellungen wählen.

## Installation

**TL;DR:** Klonen Sie dieses Repository, teilen Sie Hermes die Adresse mit, die Ihr Browser öffnen wird, und lassen Sie einen Reverse-Proxy vor dem Gateway `site/` unter `/talaria/` ausliefern. Oder geben Sie [den Prompt weiter unten](#hermes-die-einrichtung-überlassen) Ihrem Hermes: Er sieht sich Ihre Umgebung an und schlägt vor, welcher der drei Wege passt.

| | TL;DR | Geeignet, wenn |
|---|---|---|
| **Eine eigene Domain** | nginx oder Caddy mit Zertifikat, wie in [Schritt 3](#3-reverse-proxy-einrichten). | Sie auf diesem Host bereits einen Proxy mit HTTPS betreiben oder Hermes ohne VPN erreichen möchten. |
| **[Tailscale](#beispiel-caddy-hinter-tailscale-serve)** | Caddy auf Loopback und eine Zeile `tailscale serve` für HTTPS. Kein Zertifikat zu verwalten, kein Port geöffnet. | der Hermes-Host in einem Tailnet ist und Sie ihn nur von Ihren eigenen Geräten aus öffnen. |
| **Ein einziger Rechner** | Ein Name wie `http://talaria.localhost:8080`, ohne HTTPS. | Sie es auf dem Rechner ausprobieren möchten, auf dem Hermes läuft. |

Talaria ist der Ordner `site/`: `index.html`, `app.js`, `inbox/` (wird beim Öffnen des privaten Posteingangs geladen), `math/` (wird bei der ersten Formel geladen), `mermaid/`, aus dem der Browser nur dann etwas lädt, wenn eine Antwort ein Diagramm enthält, und `terminal/`, das er erst lädt, wenn Sie ein Terminal öffnen. Ein Reverse-Proxy liefert den Ordner unter `/talaria/` aus und leitet alle anderen Anfragen, auch WebSocket, an das Hermes-Gateway weiter. Der Browser sieht Talaria und Hermes dadurch unter einer Adresse, sodass die Anmeldung von Hermes für beide gilt.

Sie benötigen:

- Talaria unterstützt Hermes 0.23.6 und 1.0.0 und wird mit beiden Versionen getestet. Aktiviere die Webapp des Gateways mit `hermes config set webapp.enabled true`. „Stoppen“ beendet die Antwort; wartende Nachrichten werden danach gesendet, aus der Warteschlange des Gateways oder, auf Servern ohne eine, aus der Seite.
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

<a name="hermes-connection"></a>

### 3. Reverse-Proxy einrichten

**nginx**

Die Komprimierung verkleinert den JavaScript-Download beim ersten Besuch und nach Updates.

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

Jeder andere Proxy funktioniert genauso: `/talaria/` ist ein Ordner mit statischen Dateien samt Unterordnern, und alles andere geht an das Gateway, wobei WebSocket-Upgrades erlaubt sind. Liefern Sie `.js`-Dateien mit einem JavaScript-`Content-Type` wie `text/javascript` aus, wie es die üblichen `mime.types` von nginx und Caddy tun: Ein Modul-Skript mit einem anderen Typ führen Browser nicht aus. Halten Sie den Port des Gateways für andere Rechner geschlossen; nur der Proxy sollte ihn erreichen.

**Hermes in Docker.** Ein Gateway, das in seinem Container auf `127.0.0.1` lauscht, ist von einem anderen Container aus nicht erreichbar. Lassen Sie den Proxy im Netzwerk des Hermes-Containers laufen (`--network container:<name>`, in Compose `network_mode: "container:<name>"`) und veröffentlichen Sie den Port des Proxys am Hermes-Container.

### 4. Talaria öffnen

Rufen Sie `https://hermes.example.com/talaria/` auf. Beim ersten Besuch werden Sie zur Anmeldeseite von Hermes geschickt und danach zurückgebracht. Die Hermes-Webapp bleibt unter `https://hermes.example.com/`; der Bot-Umschalter unten links in Talaria verlinkt dorthin.

Zum Aktualisieren führen Sie im Klon `git pull` aus und laden die Seite neu.

### Wenn etwas nicht funktioniert

| Symptom | Was Sie prüfen können |
|---|---|
| `/talaria/` bleibt leer oder gibt 404 zurück | Schritte 1 und 3. Stellen Sie den gesamten Ordner `site/` unter `/talaria/` bereit und liefern Sie `app.js` mit einem JavaScript-Inhaltstyp aus. |
| Die Anmeldung erscheint nie oder beginnt immer wieder von vorn | Schritt 2. Prüfen Sie den Anmeldeanbieter und setzen Sie `webapp.public_url` auf die Adresse im Browser einschließlich Port, ohne `/talaria/`. Starten Sie das Gateway nach Änderungen neu. |
| „Keine Verbindung zu Hermes“ oder 404 in der Chatliste bei älteren Versionen | [Schritt 3](#hermes-connection). Prüfen Sie, ob `webapp.enabled` auf true steht und der Proxy `/api/` an das Gateway weiterleitet. Rufen Sie unter derselben Adresse `/api/health` auf und wählen Sie dann **Erneut versuchen**. |
| Die Chatliste lädt, aber Antworten erscheinen nicht in Echtzeit | [Schritt 3](#hermes-connection). Prüfen Sie, ob der Proxy WebSocket-Upgrades für `/api/ws` zulässt. |

Bleibt das Problem bestehen? Unter **Einstellungen → Allgemein → Info** öffnen Sie eine [Fehlermeldung](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) mit vorausgefüllter Talaria-Version.

### Beispiel: Caddy hinter tailscale serve

**TL;DR:** Caddy lauscht auf Loopback und übernimmt die Aufteilung für `/talaria/`; `tailscale serve` gibt ihm HTTPS innerhalb Ihres Tailnets. Vier Befehle und eine kleine Datei.

Mit diesem Aufbau wird Talaria tatsächlich genutzt: Hermes direkt auf einem Mac installiert, Caddy aus Homebrew und der Browser auf einem anderen Gerät im selben Tailnet. Ersetzen Sie `<machine>.<tailnet>.ts.net` durch den Tailnet-Namen des Rechners (`tailscale status` zeigt ihn an), `8446` durch einen beliebigen HTTPS-Port, den `tailscale serve status` noch nicht aufführt, und `9130` durch einen beliebigen freien lokalen Port.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Das Caddyfile (`/opt/homebrew/etc/Caddyfile` mit Homebrew, `/etc/caddy/Caddyfile` auf den meisten Linux-Systemen):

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

Öffnen Sie dann `https://<machine>.<tailnet>.ts.net:8446/talaria/` auf einem beliebigen Gerät im Tailnet. `tailscale serve` bleibt (anders als `tailscale funnel`) innerhalb des Tailnets, und Tailscale stellt das Zertifikat bereit. Caddy braucht hier kein eigenes, weil es nur auf Loopback lauscht.

Zum Rückgängigmachen: `tailscale serve --https=8446 off`, und entfernen Sie den Block aus dem Caddyfile.

### Hermes die Einrichtung überlassen

**TL;DR:** Fügen Sie dies in einen Chat mit Ihrem Hermes ein. Er prüft Ihre Umgebung, empfiehlt einen der drei Wege für Ihre Situation und wartet auf Ihre Antwort, bevor er etwas ändert. Der Prompt ist auf Englisch und funktioniert unabhängig davon, in welcher Sprache Sie chatten.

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

### Wo neue Chats beginnen

Neue Chats und der Tab „Dateien“ beim Öffnen beginnen in dem Ordner, der in der `config.yaml` des Profils unter `terminal.cwd` festgelegt ist. Diese Datei ist `~/.hermes/config.yaml` für das Standardprofil und `~/.hermes/profiles/<name>/config.yaml` für die anderen. Setzen Sie dort einen vollständigen, existierenden Pfad, etwa `cwd: /Users/you/hermes`, und starten Sie das Gateway dann neu.

Bei `cwd: .` oder ohne Einstellung beginnt das Standardprofil in Ihrem Home-Ordner und die anderen Profile in ihrem jeweiligen Profilordner. Bestehende Chats behalten ihren Ordner.

Der Tab „Dateien“ öffnet wieder den Ordner, den Sie in diesem Browser zuletzt angesehen haben. Ändert sich der Standardordner, beginnt er stattdessen beim neuen Standard.

## Was es auf Ihrem Host tut

- Es läuft in Ihrem Browser. Es ist kein Hermes-Plugin: In Hermes wird nichts installiert, der Agent erhält keine Werkzeuge, Hooks oder Middleware, und im Hermes-Prozess läuft nichts.
- Es spricht nur mit der Adresse, von der es geladen wird, über die eigenen REST-Routen und den Socket des Gateways, angemeldet als Sie. Es lädt nichts von anderen Websites und sendet keine Telemetrie. Die einzige Ausnahme ist eine Schrift, die Sie selbst anfordern: Solange in den Einstellungen „Schrift von Google Fonts laden“ eingeschaltet ist (standardmäßig aus), lädt der Browser das Stylesheet und die Dateien dieser Schrift bei jedem Öffnen der Seite von Google.
- Hermes regelt den Dateizugriff für Anhänge, Vorschauen, den Tab „Dateien“ und den privaten Posteingang. Der Browser speichert den Kopplungsschlüssel in IndexedDB und entschlüsselt Nachrichten lokal.
- Es öffnet eine Shell auf dem Hermes-Host nur, wenn Sie im Tab „Dateien“ ein Terminal öffnen, über den eigenen Terminal-Socket der Webapp. Die Shell läuft als der Benutzer, unter dem Hermes läuft, mit dessen Rechten. Schließen beendet sie; eine Shell ohne Fenster (nach einem Neuladen oder Verbindungsabbruch) beendet Hermes nach 15 Minuten.
- Es speichert einige Einstellungen im lokalen Speicher dieses Browsers (Design, Textgröße, Schrift, letzter Chat und Tab, Fokusmodus, Ordner des Tabs „Dateien“, Benachrichtigungen). Die Anmeldung bleibt bei Hermes.
- Braucht ein Befehl des Agenten `sudo`, zeigt Talaria den Befehl und fragt nach dem Passwort des Hosts, oder Sie überspringen die Anfrage. Das Passwort geht nur an Ihren Hermes-Server, der es bis zum Neustart behält; Talaria speichert es nicht. Soll der Agent `sudo` ohne Rückfrage verwenden, fügen Sie `SUDO_PASSWORD` zur `.env` in Ihrem Hermes-Home-Verzeichnis (`~/.hermes/.env`) hinzu und starten Sie das Gateway neu.
- Browserbenachrichtigungen sind aus, bis Sie sie einschalten.
- Das Mikrofon wird nur geöffnet, während Sie diktieren: nachdem Sie die Mikrofontaste gedrückt und es im Browser erlaubt haben. Die Aufnahme geht zur Umwandlung in Text an Hermes und wird im Browser nicht aufbewahrt.

## Aus dem Quellcode bauen

Sie benötigen Node.js 20 oder neuer. Der Quellcode liegt in `web/`; `site/` im Stammverzeichnis des Repositorys ist das, was der Reverse-Proxy ausliefert.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` ist eingecheckt, daher gehört zu jeder Änderung ein Build. `app.js` enthält die App: React, alle Sprachen, das Stylesheet, highlight.js und die Lizenzen, die unter Einstellungen → Info angezeigt werden, auch die von Mermaid. Mermaid wird getrennt nach `mermaid/` gebaut, als ES-Module, aufgeteilt nach Diagrammart, weil es mehrere Megabyte groß ist und die meisten Antworten kein Diagramm haben; `app.js` lädt es erst, wenn eine Antwort eines enthält. xterm.js, das das Terminal auf dem Hermes-Host zeichnet, wird ebenso nach `terminal/` gebaut, samt Stylesheet, und erst geladen, wenn ein Terminal geöffnet wird. Bei der ersten Formel in einer Antwort lädt der Browser KaTeX und die eingebetteten Schriften gemeinsam aus `math/math.js`.

## Status

Talaria für das Web folgt der Android-App: Es übernimmt dieselben Funktionen und dieselben Regeln für die Kommunikation mit Hermes, die in den [Funktionsnotizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) und [API-Notizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) des Android-Repositorys beschrieben sind.

## Danksagung

Talaria ist von [hermes-conduit](https://github.com/kaishi00/hermes-conduit) inspiriert, dem iOS-Client von kaishi00. Es ist ein eigenständiges Projekt, von Grund auf für die native Hermes-API geschrieben: Es teilt keinen Code mit hermes-conduit und ist weder mit dem Conduit-Plugin noch mit dessen Protokoll kompatibel. Benannt ist es nach den geflügelten Sandalen des Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) stammt von Nous Research. Die Icons sind [Phosphor Icons](https://phosphoricons.com).

## Lizenz

[MIT](../LICENSE), wie [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Die gebündelten Drittanbieterpakete behalten ihre eigenen Lizenzen. Sie sind unter Einstellungen → Info → Open-Source-Lizenzen aufgeführt.
