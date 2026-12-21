<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria per il web

**Il tuo Hermes Agent, in una scheda del browser**

Un’app web per [Hermes Agent](https://github.com/NousResearch/hermes-agent), servita allo stesso indirizzo del tuo gateway di Hermes.<br>
Pochi file statici e nessun server proprio: comunica con il gateway che usi già.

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
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Funzionalità

### Chat

- Le risposte arrivano in tempo reale, con Markdown, ragionamento e chiamate agli strumenti. Ferma una risposta o invia un messaggio mentre un’altra è in corso: mettilo in coda o guida l’agente.
- Approva le chiamate agli strumenti (una volta, per la chat, sempre, oppure nega), rispondi alle domande dell’agente e forniscigli una chiave quando la chiede.
- Digita `/env MY_API_KEY` nella chat per aprire il modulo del file `.env` del profilo. Inserisci il valore solo nel campo mascherato o selezionalo dalla posta privata.
- In Posta in arrivo, scegli Privato in alto a destra. Abbina il dispositivo offline con [Talaria CLI](https://github.com/0t2/talaria-cli#install) sul Mac per ricevere testo e file cifrati fuori dalla chat.
- Blocchi di codice con evidenziazione della sintassi, formule (KaTeX) e anteprime nella risposta dei file indicati dall’agente. I diagrammi Mermaid vengono disegnati quando la risposta è completa.
- Immagini e file in entrambe le direzioni, trascinati o incollati. Comandi slash, reazioni, nuove chat a partire da qualsiasi risposta, utilizzo e compressione del contesto.
- Detta un messaggio con il microfono e fatti leggere ad alta voce una risposta, con il riconoscimento e la sintesi vocale di Hermes stesso. Se il fornitore del bot può trasmetterle in diretta, le parole compaiono mentre parli.
- Scegli modello, livello di ragionamento e velocità per ogni chat.
- L’elenco delle chat mostra quali stanno rispondendo, ti aspettano o non sono lette. Le chat si possono cercare, fissare, rinominare e archiviare, e sono raggruppate per progetto.
- Avvia una chat in un progetto o in qualsiasi cartella dell’host Hermes.

### Bot e gruppi

- Ogni profilo Hermes è un bot con le sue chat, il suo modello e le sue funzionalità.
- Chat di gruppo: stanze da due a sei bot gestite direttamente da Hermes. Parla con tutti o con uno solo tramite `@name`.
- Modalità Focus: un bot o una stanza alla volta, con tutto il resto a un clic di distanza.

### Il tuo host Hermes

- Sfoglia, visualizza in anteprima, modifica, carica e scarica i file sul computer che esegue Hermes. Audio e video si riproducono nella pagina e i PDF si aprono nel visualizzatore del browser, nella scheda File e nelle chat.
- Un terminale su quel computer, aperto dalla scheda File nella cartella mostrata. I programmi a schermo intero come `top`, `vim` e `less` funzionano. Chiuderlo termina la shell.
- Attività pianificate: crea, modifica, metti in pausa ed esegui. I loro resoconti si raccolgono in una posta in arrivo da leggere come la posta elettronica.
- Bacheche Kanban: attività, assegnatari, commenti e gli esecutori che ci lavorano.
- Lo schermo di un bot, quando Hermes gli fa girare un desktop: guardalo, avvialo o arrestalo e prendi il controllo.
- Competenze, raccolta di competenze, strumenti, server MCP, fornitori e modelli per ogni profilo, e nuovi bot.
- Lo stato del gateway, l’utilizzo degli ultimi giorni e i plugin installati in Hermes.

### Nel browser

- Temi chiaro e scuro con contrasto conforme a WCAG AA, oppure come il sistema.
- Notifiche del browser quando una risposta termina, qualcosa richiede la tua risposta o un’attività pianificata consegna il suo rapporto mentre la scheda è in background. La posta in arrivo raccoglie richieste, chat non lette e rapporti di tutti i bot. Puoi filtrare per bot o segnare come letti tutti i rapporti e le chat che corrispondono al filtro.
- Scorciatoie da tastiera: ⌘K (Ctrl+K) per cercare nelle chat, ⇧⌘O (Ctrl+Shift+O) per una nuova chat.
- Un layout per i telefoni oltre che per gli schermi larghi.
- In dieci lingue, le stesse dell’app Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Segue le lingue del browser o quella che scegli nelle Impostazioni.

## Installazione

**TL;DR:** clona questo repository, indica a Hermes l’indirizzo che il tuo browser aprirà e lascia che un reverse proxy serva `site/` sotto `/talaria/` davanti al gateway. Oppure dai [il prompt qui sotto](#lascia-che-sia-il-tuo-hermes-a-configurarlo) al tuo Hermes: esamina la tua configurazione e suggerisce quale dei tre modi fa per te.

| | TL;DR | Sceglilo quando |
|---|---|---|
| **Un dominio tuo** | nginx o Caddy con un certificato, come al [passaggio 3](#3-configura-il-reverse-proxy). | Su questo host hai già un proxy con HTTPS, oppure vuoi raggiungere Hermes senza VPN. |
| **[Tailscale](#esempio-caddy-dietro-tailscale-serve)** | Caddy su loopback e una riga di `tailscale serve` per l’HTTPS. Nessun certificato da gestire, nessuna porta aperta. | L’host Hermes è in una tailnet e lo apri solo dai tuoi dispositivi. |
| **Un solo computer** | Un nome come `http://talaria.localhost:8080`, senza HTTPS. | Vuoi provarlo sul computer su cui gira Hermes. |

Talaria è la cartella `site/`: `index.html`, `app.js`, `inbox/` (scaricata quando apri la posta privata), `math/` (scaricata alla prima formula), `mermaid/`, da cui il browser scarica qualcosa solo quando una risposta contiene un diagramma, e `terminal/`, scaricata solo quando apri un terminale. Un reverse proxy serve la cartella sotto `/talaria/` e inoltra ogni altra richiesta, WebSocket compreso, al gateway di Hermes. Il browser vede così Talaria e Hermes a un unico indirizzo, quindi l’accesso di Hermes vale per entrambi.

Ti servono:

- Talaria supporta Hermes 0.23.6 e 1.0.0 ed è testato con entrambe le versioni. Attiva la Webapp del gateway con `hermes config set webapp.enabled true`. «Interrompi» termina la risposta; i messaggi in coda vengono inviati subito dopo, dalla coda del gateway o, sui server che non ne hanno una, dalla pagina.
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

<a name="hermes-connection"></a>

### 3. Configura il reverse proxy

**nginx**

La compressione riduce le dimensioni del download di JavaScript alla prima visita e dopo gli aggiornamenti.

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

Qualsiasi altro proxy funziona allo stesso modo: `/talaria/` è una cartella di file statici, sottocartelle comprese, e tutto il resto va al gateway, con gli upgrade WebSocket consentiti. Servi i file `.js` con un `Content-Type` JavaScript, come `text/javascript`, come fanno il `mime.types` standard di nginx e Caddy: i browser non eseguono uno script modulo di un altro tipo. Tieni la porta del gateway chiusa alle altre macchine: deve raggiungerla solo il proxy.

**Hermes in Docker.** Un gateway in ascolto su `127.0.0.1` dentro il suo container non è raggiungibile da un altro container. Esegui il proxy nella rete del container di Hermes (`--network container:<name>`, oppure `network_mode: "container:<name>"` in Compose) e pubblica la porta del proxy sul container di Hermes.

### 4. Apri Talaria

Vai su `https://hermes.example.com/talaria/`. Alla prima visita vieni mandato alla pagina di accesso di Hermes e poi riportato indietro. La Webapp di Hermes resta su `https://hermes.example.com/`; il selettore dei bot, in basso a sinistra in Talaria, rimanda lì.

Per aggiornarlo, esegui `git pull` nel clone e ricarica la pagina.

### Se non funziona

| Sintomo | Cosa controllare |
|---|---|
| `/talaria/` mostra una pagina vuota o restituisce un errore 404 | Passaggi 1 e 3. Pubblica l’intera cartella `site/` sotto `/talaria/` con un tipo di contenuto JavaScript per `app.js`. |
| La pagina di accesso non appare mai o si ripresenta di continuo | Passaggio 2. Verifica il provider di accesso e imposta `webapp.public_url` sull’indirizzo aperto nel browser, porta inclusa, senza `/talaria/`. Dopo le modifiche riavvia il gateway. |
| «Nessuna connessione a Hermes» o un errore 404 nell’elenco delle chat nelle versioni precedenti | [Passaggio 3](#hermes-connection). Verifica che `webapp.enabled` sia true e che il proxy inoltri `/api/` al gateway. Controlla `/api/health` allo stesso indirizzo, poi seleziona **Riprova**. |
| L’elenco delle chat si carica, ma le risposte non appaiono in tempo reale | [Passaggio 3](#hermes-connection). Verifica che il proxy consenta l’aggiornamento a WebSocket su `/api/ws`. |

Il problema persiste? Da **Impostazioni → Generali → Informazioni** puoi aprire il [modulo di segnalazione](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) con la versione di Talaria già compilata.

### Esempio: Caddy dietro tailscale serve

**TL;DR:** Caddy ascolta su loopback e si occupa di separare `/talaria/`; `tailscale serve` gli dà l’HTTPS all’interno della tua tailnet. Quattro comandi e un piccolo file.

È una configurazione con cui Talaria viene usato: Hermes installato direttamente su un Mac, Caddy da Homebrew e il browser su un altro dispositivo della stessa tailnet. Sostituisci `<machine>.<tailnet>.ts.net` con il nome della macchina nella tailnet (lo mostra `tailscale status`), `8446` con una qualsiasi porta HTTPS che `tailscale serve status` non elenca ancora, e `9130` con una qualsiasi porta locale libera.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Il Caddyfile (`/opt/homebrew/etc/Caddyfile` con Homebrew, `/etc/caddy/Caddyfile` sulla maggior parte dei sistemi Linux):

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

Poi apri `https://<machine>.<tailnet>.ts.net:8446/talaria/` su un qualsiasi dispositivo della tailnet. `tailscale serve` (a differenza di `tailscale funnel`) resta all’interno della tailnet, e il certificato lo fornisce Tailscale. Qui Caddy non ne ha bisogno di uno proprio, perché ascolta solo su loopback.

Per annullare: `tailscale serve --https=8446 off`, e togli il blocco dal Caddyfile.

### Lascia che sia il tuo Hermes a configurarlo

**TL;DR:** incolla questo in una chat con il tuo Hermes. Controlla la tua configurazione, consiglia uno dei tre modi per il tuo ambiente e aspetta la tua risposta prima di modificare qualsiasi cosa. Il prompt è in inglese e funziona in qualunque lingua tu stia chattando.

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

### Dove iniziano le nuove chat

Le nuove chat, e la scheda File quando si apre, iniziano nella cartella impostata da `terminal.cwd` nel `config.yaml` del profilo. Il file è `~/.hermes/config.yaml` per il profilo predefinito e `~/.hermes/profiles/<name>/config.yaml` per gli altri. Impostalo su un percorso completo esistente, ad esempio `cwd: /Users/you/hermes`, poi riavvia il gateway.

Con `cwd: .` o senza impostazione, il profilo predefinito inizia nella tua cartella home e gli altri profili nella propria cartella del profilo. Le chat che hai già mantengono la loro cartella.

La scheda File riapre l’ultima cartella che hai visto in questo browser. Quando la cartella predefinita cambia, riparte invece dalla nuova cartella predefinita.

## Che cosa fa sul tuo host

- Funziona nel tuo browser. Non è un plugin di Hermes: in Hermes non viene installato nulla, l’agente non riceve strumenti, hook né middleware, e nulla viene eseguito nel processo di Hermes.
- Comunica solo con l’indirizzo da cui viene caricato, tramite le route REST e il socket del gateway stesso, con il tuo accesso. Non carica nulla da altri siti e non invia telemetria. L’unica eccezione è un carattere che chiedi tu: finché «Carica un carattere da Google Fonts» è attivo nelle Impostazioni (di norma è disattivato), il browser scarica da Google il foglio di stile e i file di quel carattere a ogni apertura della pagina.
- Hermes controlla l’accesso ai file per gli allegati, le anteprime, la scheda File e la posta privata. Il browser conserva la chiave di abbinamento in IndexedDB e decifra i messaggi sul dispositivo.
- Apre una shell sull’host Hermes solo quando apri un terminale nella scheda File, tramite il socket del terminale della Webapp stessa. La shell gira come l’utente con cui gira Hermes, con i suoi permessi. Chiudere il terminale la termina; una shell rimasta senza finestra (un ricaricamento, una connessione persa) viene terminata da Hermes dopo 15 minuti.
- Conserva alcune impostazioni nella memoria locale di questo browser (tema, dimensione del testo, carattere, ultima chat e scheda, modalità Focus, cartella della scheda File, notifiche). L’accesso resta gestito da Hermes.
- Quando un comando dell’agente richiede `sudo`, Talaria mostra il comando e chiede la password dell’host, oppure ti permette di saltare la richiesta. La password va solo al tuo server Hermes, che la conserva fino al riavvio; Talaria non la memorizza. Per far usare `sudo` all’agente senza chiedere, aggiungi `SUDO_PASSWORD` al file `.env` nella tua home di Hermes (`~/.hermes/.env`) e riavvia il gateway.
- Le notifiche del browser restano disattivate finché non le attivi.
- Apre il microfono solo mentre detti, dopo che hai premuto il pulsante del microfono e l’hai consentito nel browser. La registrazione va a Hermes per essere trascritta e non resta nel browser.

## Compilare dal codice sorgente

Ti serve Node.js 20 o versioni successive. Il codice sorgente è in `web/`; `site/`, nella radice del repository, è ciò che il reverse proxy serve.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` è inclusa nei commit, quindi ogni modifica comprende una build. `app.js` contiene l’app: React, tutte le lingue, il foglio di stile, highlight.js e le licenze mostrate in Impostazioni → Informazioni, comprese quelle di Mermaid. Mermaid viene compilato a parte in `mermaid/`, come moduli ES divisi per tipo di diagramma, perché pesa diversi megabyte e la maggior parte delle risposte non ha diagrammi; `app.js` lo carica solo quando una risposta ne contiene uno. xterm.js, che disegna il terminale sull’host di Hermes, viene compilato allo stesso modo in `terminal/`, con il suo foglio di stile, e caricato solo quando si apre un terminale. Alla prima formula in una risposta, il browser carica KaTeX e i caratteri incorporati da `math/math.js`.

## Stato

Talaria per il web segue l’app Android: ne riprende le stesse funzionalità e le stesse regole per comunicare con Hermes, descritte nelle [note sulle funzionalità](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nelle [note sull’API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) del repository Android.

## Ringraziamenti

Talaria si ispira a [hermes-conduit](https://github.com/kaishi00/hermes-conduit), il client iOS di kaishi00. È un progetto indipendente, scritto da zero sull’API nativa di Hermes: non condivide codice con hermes-conduit e non è compatibile con il plugin di Conduit né con il suo protocollo. Prende il nome dai calzari alati di Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) è opera di Nous Research. Le icone sono [Phosphor Icons](https://phosphoricons.com).

## Licenza

[MIT](../LICENSE), come [hermes-conduit](https://github.com/kaishi00/hermes-conduit). I pacchetti di terze parti inclusi mantengono le proprie licenze, elencate in Impostazioni → Informazioni → Licenze open source.
