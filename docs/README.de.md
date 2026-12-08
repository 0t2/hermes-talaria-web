<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria für das Web

**Ihr Hermes Agent, in einem Dashboard-Tab**

Ein Plugin für das Dashboard, das mit [Hermes Agent](https://github.com/NousResearch/hermes-agent) ausgeliefert wird. Es fügt neben dem integrierten Chat einen Talaria-Tab hinzu.<br>
Kein zusätzlicher Server: Es läuft in dem Dashboard, das Sie bereits haben.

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
- Es ist ein Dashboard-Plugin: Es nutzt die Anmeldung des Dashboards und spricht nur mit Ihrem eigenen Hermes.
- Es fügt dem Agenten keine Werkzeuge oder Hooks hinzu.

> [!NOTE]
> Talaria ist ein inoffizieller Client. Er wird von Nous Research weder entwickelt noch unterstützt oder empfohlen.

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
- Der Zustand des Gateways, die Nutzung der letzten Tage und die Plugins des Dashboards.

### Im Browser

- Helle und dunkle Designs mit Kontrast nach WCAG AA, oder wie das System.
- Browserbenachrichtigungen, wenn eine Antwort fertig ist, etwas Ihre Antwort braucht oder ein geplanter Auftrag seinen Bericht liefert, während der Tab im Hintergrund ist. Wo das Hermes-Gateway das Dashboard bereitstellt, zählen der Tab „Aufträge“ und der Titel des Browser-Tabs außerdem ungelesene Berichte; ein mit `hermes dashboard` gestartetes Dashboard führt diese Zählung nicht.
- Tastenkürzel: ⌘K (Ctrl+K) zum Durchsuchen der Chats, ⇧⌘O (Ctrl+Shift+O) für einen neuen Chat.
- Ein Layout für Smartphones ebenso wie für breite Bildschirme.
- In zehn Sprachen, denselben wie in der Android-App: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch und Italiano. Es folgt den Sprachen des Browsers oder der Sprache, die Sie in den Einstellungen wählen.

## Installation

Sie benötigen Hermes 0.23.4 oder neuer und ein Dashboard (`hermes dashboard`), bei dem Sie sich anmelden können.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Laden Sie danach die Dashboard-Seite neu. Talaria erscheint in der Seitenleiste nach „Chat“; das Dashboard muss nicht neu gestartet werden. Hermes weist darauf hin, dass das Plugin nicht aus seinem Katalog stammt, prüft es und installiert es. Hermes verwaltet es als Git-Checkout, sodass `hermes plugins check-updates` und die Plugin-Seite des Dashboards erkennen, wenn eine neue Version erschienen ist. Zum Aktualisieren führen Sie `hermes plugins update talaria` aus und laden die Seite neu.

### Installation durch Kopieren

Wenn der Hermes-Host GitHub nicht erreichen kann, kopieren Sie stattdessen einen Build:

1. Kopieren Sie das Plugin in den Ordner `plugins/talaria/` Ihres Hermes-Home-Verzeichnisses und lassen Sie den Ordner `dashboard/` unverändert. Das Hermes-Home-Verzeichnis ist `~/.hermes` oder `$HERMES_HOME`, sofern gesetzt (`/opt/data` im Docker-Image). Aus einem Klon dieses Repositorys:

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Aktivieren Sie es: Öffnen Sie im Dashboard „Plugins“ und klicken Sie bei talaria auf „Enable“, oder führen Sie `hermes plugins enable talaria` aus.
3. Laden Sie die Dashboard-Seite neu. Talaria erscheint in der Seitenleiste nach „Chat“. Das Dashboard muss nicht neu gestartet werden.

Zum Aktualisieren wiederholen Sie Schritt 1. Dabei wird `dashboard/dist/` vollständig ersetzt: `dist/index.js` ist ein kleiner Loader, der die App aus `dist/app/` und die Texte Ihrer Sprache aus `dist/app/locales/` importiert, und die Namen der Chunks ändern sich mit jedem Build, sodass sich zurückgelassene alte Chunks ansammeln würden.

### Wo neue Chats beginnen

Neue Chats und der Tab „Dateien“ beim Öffnen beginnen in dem Ordner, der in der `config.yaml` des Profils unter `terminal.cwd` festgelegt ist. Diese Datei ist `~/.hermes/config.yaml` für das Standardprofil und `~/.hermes/profiles/<name>/config.yaml` für die anderen. Setzen Sie dort einen vollständigen, existierenden Pfad, etwa `cwd: /Users/you/hermes`, und starten Sie das Dashboard dann neu.

Der Ordner, aus dem Sie `hermes dashboard` starten, spielt dafür keine Rolle, weil das Dashboard die Einstellung direkt liest. Bei `cwd: .` oder ohne Einstellung beginnt das Standardprofil in Ihrem Home-Ordner und die anderen Profile in ihrem jeweiligen Profilordner. Bestehende Chats behalten ihren Ordner.

Der Tab „Dateien“ öffnet wieder den Ordner, den Sie in diesem Browser zuletzt angesehen haben. Ändert sich der Standardordner, beginnt er stattdessen beim neuen Standard.

## Was es auf Ihrem Host tut

- Es läuft in Ihrem Browser, innerhalb der Dashboard-Seite. `__init__.py` registriert nichts: Der Agent erhält keine Werkzeuge, Hooks oder Middleware, und im Hermes-Prozess läuft nichts.
- Es spricht nur mit dem Dashboard, aus dem es geladen wird, über dessen eigene REST-Routen und Gateway-Socket, angemeldet als Sie. Es lädt nichts von anderen Websites und sendet keine Telemetrie.
- Es liest und schreibt Dateien auf dem Hermes-Host nur, wenn Sie den Tab „Dateien“ verwenden oder eine Datei anhängen, und zwar über die Dateirouten des Dashboards, die entscheiden, worauf zugegriffen werden darf.
- Es speichert einige Einstellungen im lokalen Speicher dieses Browsers (Design, letzter Chat und Tab, Fokusmodus, Ordner des Tabs „Dateien“, Benachrichtigungen). Die Anmeldung bleibt beim Dashboard.
- Es fragt nie nach Ihrem Administratorpasswort. Braucht der Agent eines für einen Befehl, zeigt Talaria den Befehl an und lässt Sie die Anfrage überspringen; wenn Sie den Befehl ausführen möchten, tun Sie das selbst. Soll der Agent `sudo` eigenständig verwenden, geben Sie das Passwort stattdessen Hermes: Fügen Sie `SUDO_PASSWORD` zur `.env` in Ihrem Hermes-Home-Verzeichnis (`~/.hermes/.env`) hinzu und starten Sie das Dashboard neu. Hermes verwendet es dann ohne Rückfrage, und es gelangt nie in den Browser.
- Browserbenachrichtigungen sind aus, bis Sie sie einschalten.

`hermes plugins validate` ist erfolgreich, und die Sicherheitsprüfung stuft das Plugin als sicher ein.

## Aus dem Quellcode bauen

Sie benötigen Node.js 20 oder neuer. Der Quellcode liegt in `web/`; das Stammverzeichnis des Repositorys ist das Plugin, wie Hermes es installiert.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` ist eingecheckt, daher gehört zu jeder Änderung ein Build. Der Build schreibt außerdem `dashboard/dist/licenses.json` mit den Lizenzen der gebündelten Pakete, die unter Einstellungen → Info angezeigt werden. `package.json` liegt in `web/` statt im Stammverzeichnis, damit Hermes beim Installieren des Plugins nicht anbietet, Node-Pakete zu installieren.

## Status

Talaria für das Web folgt der Android-App: Es übernimmt dieselben Funktionen und dieselben Regeln für die Kommunikation mit Hermes, die in den [Funktionsnotizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) und [API-Notizen](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) des Android-Repositorys beschrieben sind.

## Danksagung

Talaria ist von [hermes-conduit](https://github.com/kaishi00/hermes-conduit) inspiriert, dem iOS-Client von kaishi00, und wurde von Grund auf auf Basis der nativen Hermes-API geschrieben. Benannt ist es nach den geflügelten Sandalen des Hermes benannt. [Hermes Agent](https://github.com/NousResearch/hermes-agent) stammt von Nous Research. Die Icons sind [Phosphor Icons](https://phosphoricons.com).

## Lizenz

[MIT](../LICENSE), wie [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Die gebündelten Drittanbieterpakete behalten ihre eigenen Lizenzen. Sie sind im Tab unter Einstellungen → Info → Open-Source-Lizenzen aufgeführt.
