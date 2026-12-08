<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria per il web

**Il tuo Hermes Agent, in una scheda della dashboard**

Un plugin per la dashboard inclusa in [Hermes Agent](https://github.com/NousResearch/hermes-agent). Aggiunge una scheda Talaria accanto alla chat integrata.<br>
Nessun server aggiuntivo: funziona all’interno della dashboard che usi già.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;<b>Italiano</b>&nbsp;</kbd></a>

[Installazione](#installazione) · [Registro delle modifiche](../CHANGELOG.md) · [Talaria per Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**In breve**

- Le chat, i bot, le chat di gruppo, i file, le pianificazioni e le bacheche dell’app Android [Talaria](https://github.com/0t2/hermes-talaria-android), nel tuo browser.
- È un plugin della dashboard: usa l’accesso della dashboard e comunica solo con il tuo Hermes.
- Non aggiunge strumenti né hook all’agente.

> [!NOTE]
> Talaria è un client non ufficiale. Non è realizzato, approvato né supportato da Nous Research.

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

## Funzionalità

### Chat

- Le risposte arrivano in tempo reale, con Markdown, ragionamento e chiamate agli strumenti. Ferma una risposta o invia un messaggio mentre un’altra è in corso: mettilo in coda o guida l’agente.
- Approva le chiamate agli strumenti (una volta, per la chat, sempre, oppure nega), rispondi alle domande dell’agente e forniscigli una chiave quando la chiede. Talaria non chiede mai la tua password di amministratore: quando l’agente ne vuole una, mostra il comando così puoi eseguirlo tu in un terminale, oppure saltarlo.
- Blocchi di codice con evidenziazione della sintassi, formule (KaTeX) e anteprime nella risposta dei file indicati dall’agente. I diagrammi Mermaid vengono mostrati come sorgente.
- Immagini e file in entrambe le direzioni, trascinati o incollati. Comandi slash, reazioni, nuove chat a partire da qualsiasi risposta, utilizzo e compressione del contesto.
- Scegli modello, livello di ragionamento e velocità per ogni chat.
- L’elenco delle chat mostra quali stanno rispondendo, ti aspettano o non sono lette. Le chat si possono cercare, fissare, rinominare e archiviare, e sono raggruppate per progetto.
- Avvia una chat in un progetto o in qualsiasi cartella dell’host Hermes.

### Bot e gruppi

- Ogni profilo Hermes è un bot con le sue chat, il suo modello e le sue funzionalità.
- Chat di gruppo: stanze da due a sei bot gestite direttamente da Hermes. Parla con tutti o con uno solo tramite `@name`.
- Modalità Focus: un bot o una stanza alla volta, con tutto il resto a un clic di distanza.

### Il tuo host Hermes

- Sfoglia, visualizza in anteprima, modifica, carica e scarica i file sul computer che esegue Hermes.
- Attività pianificate: crea, modifica, metti in pausa ed esegui. I loro resoconti si raccolgono in una posta in arrivo da leggere come la posta elettronica.
- Bacheche Kanban: attività, assegnatari, commenti e gli esecutori che ci lavorano.
- Competenze, raccolta di competenze, strumenti, server MCP, fornitori e modelli per ogni profilo, e nuovi bot.
- Lo stato del gateway, l’utilizzo degli ultimi giorni e i plugin della dashboard.

### Nel browser

- Temi chiaro e scuro con contrasto conforme a WCAG AA, oppure come il sistema.
- Notifiche del browser quando una risposta termina, qualcosa richiede la tua risposta o un’attività pianificata consegna il suo rapporto mentre la scheda è in background. Quando la dashboard è servita dal gateway di Hermes, la scheda Pianificazioni e il titolo della scheda del browser contano anche i rapporti non letti; una dashboard avviata con `hermes dashboard` non tiene questo conteggio.
- Scorciatoie da tastiera: ⌘K (Ctrl+K) per cercare nelle chat, ⇧⌘O (Ctrl+Shift+O) per una nuova chat.
- Un layout per i telefoni oltre che per gli schermi larghi.
- In dieci lingue, le stesse dell’app Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Segue le lingue del browser o quella che scegli nelle Impostazioni.

## Installazione

Ti servono Hermes 0.23.4 o versioni successive e una dashboard (`hermes dashboard`) a cui puoi accedere.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Poi ricarica la pagina della dashboard. Talaria compare nella barra laterale dopo Chat; non serve riavviare la dashboard. Hermes segnala che il plugin non proviene dal suo catalogo, lo analizza e lo installa. Hermes lo conserva come checkout Git, quindi `hermes plugins check-updates` e la pagina Plugin della dashboard possono segnalare quando esce una nuova versione. Per aggiornarlo, esegui `hermes plugins update talaria` e ricarica la pagina.

### Installazione per copia

Se l’host Hermes non può raggiungere GitHub, copia invece una build:

1. Copia il plugin nella cartella `plugins/talaria/` della tua home di Hermes, lasciando la cartella `dashboard/` così com’è. La home di Hermes è `~/.hermes`, oppure `$HERMES_HOME` se è impostata (`/opt/data` nell’immagine Docker). Da un clone di questo repository:

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Attivalo: nella dashboard apri Plugin e premi Attiva su talaria, oppure esegui `hermes plugins enable talaria`.
3. Ricarica la pagina della dashboard. Talaria compare nella barra laterale dopo Chat. Non serve riavviare la dashboard.

Per aggiornarlo, ripeti il passaggio 1. Sostituisce `dashboard/dist/` per intero: `dist/index.js` è un piccolo caricatore che importa l’app da `dist/app/` e i testi della tua lingua da `dist/app/locales/`, e i nomi dei chunk cambiano a ogni build, quindi quelli vecchi lasciati lì si accumulerebbero.

### Dove iniziano le nuove chat

Le nuove chat, e la scheda File quando si apre, iniziano nella cartella impostata da `terminal.cwd` nel `config.yaml` del profilo. Il file è `~/.hermes/config.yaml` per il profilo predefinito e `~/.hermes/profiles/<name>/config.yaml` per gli altri. Impostalo su un percorso completo esistente, ad esempio `cwd: /Users/you/hermes`, poi riavvia la dashboard.

La cartella da cui avvii `hermes dashboard` non conta, perché la dashboard legge direttamente l’impostazione. Con `cwd: .` o senza impostazione, il profilo predefinito inizia nella tua cartella home e gli altri profili nella propria cartella del profilo. Le chat che hai già mantengono la loro cartella.

La scheda File riapre l’ultima cartella che hai visto in questo browser. Quando la cartella predefinita cambia, riparte invece dalla nuova cartella predefinita.

## Che cosa fa sul tuo host

- Funziona nel tuo browser, all’interno della pagina della dashboard. `__init__.py` non registra nulla: l’agente non riceve strumenti, hook né middleware, e nulla viene eseguito nel processo di Hermes.
- Comunica solo con la dashboard da cui viene caricato, tramite le route REST e il socket del gateway della dashboard stessa, con il tuo accesso. Non carica nulla da altri siti e non invia telemetria.
- Legge e scrive file sull’host Hermes solo quando usi la scheda File o alleghi un file, tramite le route dei file della dashboard, che decidono che cosa è raggiungibile.
- Conserva alcune impostazioni nella memoria locale di questo browser (tema, ultima chat e scheda, modalità Focus, cartella della scheda File, notifiche). L’accesso resta gestito dalla dashboard.
- Non chiede mai la tua password di amministratore. Quando l’agente ne ha bisogno per un comando, Talaria mostra il comando e ti permette di saltare la richiesta; se vuoi, esegui tu il comando. Per permettere all’agente di usare `sudo` da solo, dai invece la password a Hermes: aggiungi `SUDO_PASSWORD` al file `.env` nella tua home di Hermes (`~/.hermes/.env`) e riavvia la dashboard. Hermes la userà senza chiedere, e non passerà mai dal browser.
- Le notifiche del browser restano disattivate finché non le attivi.

`hermes plugins validate` viene superato e la sua analisi di sicurezza considera il plugin sicuro.

## Compilare dal codice sorgente

Ti serve Node.js 20 o versioni successive. Il codice sorgente è in `web/`; la radice del repository è il plugin così come lo installa Hermes.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` è incluso nei commit, quindi ogni modifica comprende una build. La build scrive anche `dashboard/dist/licenses.json`, le licenze dei pacchetti inclusi mostrate in Impostazioni → Informazioni. `package.json` si trova in `web/` anziché nella radice, così Hermes non propone di installare pacchetti Node quando installa il plugin.

## Stato

Talaria per il web segue l’app Android: ne riprende le stesse funzionalità e le stesse regole per comunicare con Hermes, descritte nelle [note sulle funzionalità](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nelle [note sull’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) del repository Android.

## Ringraziamenti

Talaria è ispirato a [hermes-conduit](https://github.com/kaishi00/hermes-conduit), il client iOS di kaishi00, ed è scritto da zero sull’API nativa di Hermes. Prende il nome dai calzari alati di Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) è opera di Nous Research. Le icone sono [Phosphor Icons](https://phosphoricons.com).

## Licenza

[MIT](../LICENSE), come [hermes-conduit](https://github.com/kaishi00/hermes-conduit). I pacchetti di terze parti inclusi mantengono le proprie licenze, elencate nella scheda in Impostazioni → Informazioni → Licenze open source.
