<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria per il web

**Il tuo Hermes Agent, in una scheda del browser**

Un’app web per [Hermes Agent](https://github.com/NousResearch/hermes-agent), servita allo stesso indirizzo del tuo gateway di Hermes.<br>
Due file statici e nessun server proprio: comunica con il gateway che usi già.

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
- È una pagina statica accanto al gateway di Hermes: usa l’accesso di Hermes stesso e comunica solo con il tuo Hermes.
- Non è un plugin di Hermes. In Hermes non viene installato nulla, e l’agente non riceve strumenti né hook.

> [!NOTE]
> Talaria è un client non ufficiale. Non è realizzato, approvato né supportato da Nous Research.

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
- Lo stato del gateway, l’utilizzo degli ultimi giorni e i plugin installati in Hermes.

### Nel browser

- Temi chiaro e scuro con contrasto conforme a WCAG AA, oppure come il sistema.
- Notifiche del browser quando una risposta termina, qualcosa richiede la tua risposta o un’attività pianificata consegna il suo rapporto mentre la scheda è in background. La scheda Pianificazioni e il titolo della scheda del browser contano i rapporti non letti.
- Scorciatoie da tastiera: ⌘K (Ctrl+K) per cercare nelle chat, ⇧⌘O (Ctrl+Shift+O) per una nuova chat.
- Un layout per i telefoni oltre che per gli schermi larghi.
- In dieci lingue, le stesse dell’app Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Segue le lingue del browser o quella che scegli nelle Impostazioni.

## Installazione

Talaria è fatto di due file, `site/index.html` e `site/app.js`. Un reverse proxy li serve sotto `/talaria/` e inoltra ogni altra richiesta, WebSocket compreso, al gateway di Hermes. Il browser vede così Talaria e Hermes a un unico indirizzo, quindi l’accesso di Hermes vale per entrambi.

Ti servono:

- Hermes 0.23.6 o versioni successive, con il gateway che serve la Webapp: `hermes config set webapp.enabled true`.
- Un provider di accesso per Hermes. Talaria non ha un accesso proprio e ti manda alla pagina di accesso di Hermes. Vedi [Autenticazione](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) nella documentazione di Hermes.
- Un reverse proxy che gestisci tu, sull’host Hermes o accanto, come nginx o Caddy.

> [!IMPORTANT]
> Talaria non si installa più con `hermes plugins install` e non funziona più in una dashboard avviata con `hermes dashboard`. Se avevi installato una versione precedente, rimuovila con `hermes plugins remove talaria`.

### 1. Scarica i file

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

Gli esempi qui sotto presuppongono che il clone si trovi in `/srv/hermes-talaria-web`. `site/` è inclusa nei commit, quindi non c’è nulla da compilare.

### 2. Indica a Hermes il suo indirizzo pubblico

Imposta l’indirizzo che il tuo browser aprirà, poi riavvia il gateway:

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

Il gateway continua ad ascoltare su `127.0.0.1:9120` (`webapp.host` e `webapp.port`). `webapp.public_url` attiva l’accesso e dice a Hermes dove tornare al termine.

L’indirizzo non può essere `localhost` né `127.0.0.1`: con uno di questi Hermes lascia disattivato l’accesso dal browser, e Talaria non riesce ad accedere. Per provare tutto su un solo computer, usa un nome come `http://talaria.localhost:8080`, che i browser risolvono sullo stesso computer.

### 3. Configura il reverse proxy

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

Qualsiasi altro proxy funziona allo stesso modo: `/talaria/` è una cartella di file statici e tutto il resto va al gateway, con gli upgrade WebSocket consentiti. Tieni la porta del gateway chiusa alle altre macchine: deve raggiungerla solo il proxy.

**Hermes in Docker.** Un gateway in ascolto su `127.0.0.1` dentro il suo container non è raggiungibile da un altro container. Esegui il proxy nella rete del container di Hermes (`--network container:<name>`, oppure `network_mode: "container:<name>"` in Compose) e pubblica la porta del proxy sul container di Hermes.

### 4. Apri Talaria

Vai su `https://hermes.example.com/talaria/`. Alla prima visita vieni mandato alla pagina di accesso di Hermes e poi riportato indietro. La Webapp di Hermes resta su `https://hermes.example.com/`; il selettore dei bot, in basso a sinistra in Talaria, rimanda lì.

Per aggiornarlo, esegui `git pull` nel clone e ricarica la pagina.

### Dove iniziano le nuove chat

Le nuove chat, e la scheda File quando si apre, iniziano nella cartella impostata da `terminal.cwd` nel `config.yaml` del profilo. Il file è `~/.hermes/config.yaml` per il profilo predefinito e `~/.hermes/profiles/<name>/config.yaml` per gli altri. Impostalo su un percorso completo esistente, ad esempio `cwd: /Users/you/hermes`, poi riavvia il gateway.

Con `cwd: .` o senza impostazione, il profilo predefinito inizia nella tua cartella home e gli altri profili nella propria cartella del profilo. Le chat che hai già mantengono la loro cartella.

La scheda File riapre l’ultima cartella che hai visto in questo browser. Quando la cartella predefinita cambia, riparte invece dalla nuova cartella predefinita.

## Che cosa fa sul tuo host

- Funziona nel tuo browser. Non è un plugin di Hermes: in Hermes non viene installato nulla, l’agente non riceve strumenti, hook né middleware, e nulla viene eseguito nel processo di Hermes.
- Comunica solo con l’indirizzo da cui viene caricato, tramite le route REST e il socket del gateway stesso, con il tuo accesso. Non carica nulla da altri siti e non invia telemetria.
- Legge e scrive file sull’host Hermes solo quando usi la scheda File o alleghi un file, tramite le route dei file del gateway, che decidono che cosa è raggiungibile.
- Conserva alcune impostazioni nella memoria locale di questo browser (tema, ultima chat e scheda, modalità Focus, cartella della scheda File, notifiche). L’accesso resta gestito da Hermes.
- Non chiede mai la tua password di amministratore. Quando l’agente ne ha bisogno per un comando, Talaria mostra il comando e ti permette di saltare la richiesta; se vuoi, esegui tu il comando. Per permettere all’agente di usare `sudo` da solo, dai invece la password a Hermes: aggiungi `SUDO_PASSWORD` al file `.env` nella tua home di Hermes (`~/.hermes/.env`) e riavvia il gateway. Hermes la userà senza chiedere, e non passerà mai dal browser.
- Le notifiche del browser restano disattivate finché non le attivi.

## Compilare dal codice sorgente

Ti serve Node.js 20 o versioni successive. Il codice sorgente è in `web/`; `site/`, nella radice del repository, è ciò che il reverse proxy serve.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` è inclusa nei commit, quindi ogni modifica comprende una build. `app.js` contiene tutto: React, tutte le lingue, il foglio di stile, KaTeX con i suoi font, highlight.js e le licenze dei pacchetti inclusi mostrate in Impostazioni → Informazioni.

## Stato

Talaria per il web segue l’app Android: ne riprende le stesse funzionalità e le stesse regole per comunicare con Hermes, descritte nelle [note sulle funzionalità](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nelle [note sull’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) del repository Android.

## Ringraziamenti

Talaria è ispirato a [hermes-conduit](https://github.com/kaishi00/hermes-conduit), il client iOS di kaishi00, ed è scritto da zero sull’API nativa di Hermes. Prende il nome dai calzari alati di Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) è opera di Nous Research. Le icone sono [Phosphor Icons](https://phosphoricons.com).

## Licenza

[MIT](../LICENSE), come [hermes-conduit](https://github.com/kaishi00/hermes-conduit). I pacchetti di terze parti inclusi mantengono le proprie licenze, elencate in Impostazioni → Informazioni → Licenze open source.
