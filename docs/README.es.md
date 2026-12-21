<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria para la web

**Tu Hermes Agent, en una pestaña del navegador**

Una aplicación web para [Hermes Agent](https://github.com/NousResearch/hermes-agent), servida en la misma dirección que tu pasarela de Hermes.<br>
Unos pocos archivos estáticos y ningún servidor propio: se comunica con la pasarela que ya tienes en marcha.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;<b>Español</b>&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[Instalación](#instalación) · [Registro de cambios](../CHANGELOG.md) · [Talaria para Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**En resumen**

- Los chats, bots, chats grupales, archivos, tareas programadas y tableros de la app Android de [Talaria](https://github.com/0t2/hermes-talaria-android), en tu navegador.
- Es una página estática junto a la pasarela de Hermes: usa el inicio de sesión del propio Hermes y solo se comunica con tu propio Hermes.
- No es un complemento de Hermes. No se instala nada en Hermes, y el agente no recibe herramientas ni hooks.

> [!NOTE]
> Talaria es un cliente no oficial. Nous Research no lo ha creado, ni lo respalda ni ofrece soporte para él.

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

## Funciones

### Chat

- Las respuestas llegan en tiempo real, con Markdown, razonamiento y llamadas a herramientas. Detén una respuesta o envía un mensaje mientras otra está en curso: déjalo en cola o da indicaciones al agente.
- Aprueba llamadas a herramientas (una vez, en este chat, siempre, o deniégalas), responde a las preguntas del agente y dale una clave cuando te la pida.
- Escribe `/env MY_API_KEY` en el chat para abrir el formulario de `.env` del perfil. Introduce el valor solo en el campo enmascarado o selecciónalo en la bandeja privada.
- En Bandeja de entrada, selecciona Privado arriba a la derecha. Vincula el dispositivo sin conexión con [Talaria CLI](https://github.com/0t2/talaria-cli#install) en tu Mac para recibir texto y archivos cifrados fuera del chat.
- Bloques de código con resaltado de sintaxis, fórmulas (KaTeX) y los archivos que señala el agente, con vista previa en la respuesta. Los diagramas Mermaid se dibujan cuando la respuesta está completa.
- Imágenes y archivos en ambos sentidos, arrastrados o pegados. Comandos con barra, reacciones, ramas desde cualquier respuesta, uso y compresión del contexto.
- Dicta un mensaje con el micrófono y haz que se lea en voz alta una respuesta, con el reconocimiento y la síntesis de voz del propio Hermes. Si el proveedor del bot puede transmitirlas, las palabras aparecen mientras hablas.
- Elige el modelo, el nivel de razonamiento y la velocidad de cada chat.
- La lista de chats muestra cuáles están respondiendo, esperándote o sin leer. Puedes buscar, fijar, renombrar y archivar los chats, que se agrupan por proyecto.
- Inicia un chat en un proyecto o en cualquier carpeta del host de Hermes.

### Bots y grupos

- Cada perfil de Hermes es un bot con sus propios chats, modelo y capacidades.
- Chats grupales: salas de dos a seis bots que gestiona el propio Hermes. Habla con todos a la vez o con uno solo mediante `@name`.
- Modo enfoque: un bot o una sala cada vez, con todo lo demás a un clic.

### Tu host de Hermes

- Explora, previsualiza, edita, sube y descarga archivos del equipo donde se ejecuta Hermes. El audio y el vídeo se reproducen en la página y los PDF se abren en el visor del propio navegador, en la pestaña Archivos y en los chats.
- Un terminal en ese equipo, que se abre desde la pestaña Archivos en la carpeta que muestra. Los programas a pantalla completa como `top`, `vim` y `less` funcionan en él. Al cerrarlo, la shell termina.
- Tareas programadas: créalas, edítalas, páusalas y ejecútalas. Sus informes se reúnen en una bandeja de entrada que puedes leer como el correo.
- Tableros Kanban: tareas, personas asignadas, comentarios y los ejecutores que trabajan en ellas.
- La pantalla de un bot, cuando Hermes ejecuta un escritorio para él: obsérvala, iníciala o detenla y toma el control.
- Habilidades, el centro de habilidades, herramientas, servidores MCP, proveedores y modelos de cada perfil, y bots nuevos.
- El estado de la pasarela, el uso de los últimos días y los complementos instalados en Hermes.

### En el navegador

- Temas claro y oscuro con contraste WCAG AA, o según el sistema.
- Notificaciones del navegador cuando termina una respuesta, algo necesita tu respuesta o una tarea programada entrega su informe mientras la pestaña está en segundo plano. La bandeja de entrada reúne solicitudes, chats sin leer e informes de todos los bots. Puedes filtrar por bot o marcar como leídos todos los chats e informes que coincidan con el filtro.
- Atajos de teclado: ⌘K (Ctrl+K) para buscar chats, ⇧⌘O (Ctrl+Shift+O) para un chat nuevo.
- Un diseño para teléfonos y también para pantallas anchas.
- En diez idiomas, los mismos que la app Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Sigue los idiomas del navegador o el que elijas en Ajustes.

## Instalación

**TL;DR:** clona este repositorio, indica a Hermes la dirección que abrirá tu navegador y deja que un proxy inverso sirva `site/` bajo `/talaria/` delante de la pasarela. O dale [el prompt de más abajo](#deja-que-tu-hermes-lo-configure) a tu Hermes: examina tu instalación y sugiere cuál de las tres formas te conviene.

| | TL;DR | Elígela cuando |
|---|---|---|
| **Un dominio propio** | nginx o Caddy con un certificado, como en el [paso 3](#3-configura-el-proxy-inverso). | Ya tienes en este host un proxy con HTTPS, o quieres llegar a Hermes sin VPN. |
| **[Tailscale](#ejemplo-caddy-detrás-de-tailscale-serve)** | Caddy en loopback y una línea de `tailscale serve` para el HTTPS. Sin certificado que gestionar ni puerto que abrir. | El host de Hermes está en una tailnet y solo lo abres desde tus propios dispositivos. |
| **Un solo equipo** | Un nombre como `http://talaria.localhost:8080`, sin HTTPS. | Quieres probarlo en el equipo donde se ejecuta Hermes. |

Talaria es la carpeta `site/`: `index.html`, `app.js`, `inbox/` (se descarga al abrir la bandeja privada), `math/` (se descarga con la primera fórmula), `mermaid/`, de la que el navegador solo descarga algo cuando una respuesta tiene un diagrama, y `terminal/`, que solo descarga cuando abres un terminal. Un proxy inverso sirve la carpeta bajo `/talaria/` y pasa todas las demás peticiones, WebSocket incluido, a la pasarela de Hermes. Así el navegador ve Talaria y Hermes en una misma dirección, y el inicio de sesión de Hermes vale para ambos.

Necesitas:

- Talaria es compatible con Hermes 0.23.6 y 1.0.0 y se prueba con ambas versiones. Activa la Webapp de la pasarela con `hermes config set webapp.enabled true`. «Detener» termina la respuesta; los mensajes en cola se envían a continuación, desde la cola de la pasarela o, en servidores sin ella, desde la página.
- Un proveedor de inicio de sesión para Hermes. Talaria no tiene inicio de sesión propio y te envía a la página de inicio de sesión de Hermes. Consulta [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) en la documentación de Hermes.
- Un proxy inverso que gestiones tú, en el host de Hermes o junto a él, como nginx o Caddy.

> [!IMPORTANT]
> Talaria ya no se instala con `hermes plugins install`, y ya no funciona en un panel iniciado con `hermes dashboard`. Si instalaste una versión anterior, elimínala con `hermes plugins remove talaria`.

### 1. Consigue los archivos

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

Los ejemplos siguientes dan por hecho que el clon está en `/srv/hermes-talaria-web`. `site/` está en el repositorio, así que no hay nada que compilar.

### 2. Indica a Hermes su dirección pública

Define la dirección que abrirá tu navegador y reinicia la pasarela:

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

La pasarela sigue escuchando en `127.0.0.1:9120` (`webapp.host` y `webapp.port`). `webapp.public_url` activa el inicio de sesión e indica a Hermes adónde volver después.

La dirección no puede ser `localhost` ni `127.0.0.1`: con cualquiera de ellas Hermes deja desactivado el inicio de sesión desde el navegador, y Talaria no puede iniciar sesión. Para probarlo todo en un solo equipo, usa un nombre como `http://talaria.localhost:8080`, que los navegadores resuelven al propio equipo.

<a name="hermes-connection"></a>

### 3. Configura el proxy inverso

**nginx**

La compresión reduce el tamaño de la descarga de JavaScript en la primera visita y después de las actualizaciones.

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

Cualquier otro proxy funciona igual: `/talaria/` es una carpeta de archivos estáticos, con sus subcarpetas, y todo lo demás va a la pasarela con las actualizaciones a WebSocket permitidas. Sirve los archivos `.js` con un `Content-Type` de JavaScript, como `text/javascript`, igual que el `mime.types` habitual de nginx y Caddy: los navegadores no ejecutan un script de módulo de otro tipo. Mantén el puerto de la pasarela cerrado a otros equipos; solo el proxy debe poder llegar a él.

**Hermes en Docker.** A una pasarela que escucha en `127.0.0.1` dentro de su contenedor no se puede llegar desde otro contenedor. Ejecuta el proxy en la red del contenedor de Hermes (`--network container:<name>`, o `network_mode: "container:<name>"` en Compose) y publica el puerto del proxy en el contenedor de Hermes.

### 4. Ábrelo

Ve a `https://hermes.example.com/talaria/`. La primera visita te lleva a la página de inicio de sesión de Hermes y te trae de vuelta. La Webapp de Hermes sigue en `https://hermes.example.com/`; el selector de bots, abajo a la izquierda en Talaria, enlaza con ella.

Para actualizar, ejecuta `git pull` en el clon y recarga la página.

### Si no funciona

| Síntoma | Qué revisar |
|---|---|
| `/talaria/` aparece en blanco o devuelve un 404 | Pasos 1 y 3. Sirve toda la carpeta `site/` en `/talaria/` y usa un tipo de contenido JavaScript para `app.js`. |
| El inicio de sesión nunca aparece o vuelve a empezar una y otra vez | Paso 2. Comprueba el proveedor de inicio de sesión y configura `webapp.public_url` con la dirección del navegador, incluido el puerto y sin `/talaria/`. Reinicia la pasarela tras cualquier cambio. |
| «Sin conexión a Hermes» o un 404 en la lista de chats en versiones anteriores | [Paso 3](#hermes-connection). Comprueba que `webapp.enabled` esté en true y que el proxy reenvíe `/api/` a la pasarela. Revisa `/api/health` en la misma dirección y pulsa **Reintentar**. |
| La lista de chats se carga, pero las respuestas no aparecen en tiempo real | [Paso 3](#hermes-connection). Comprueba que el proxy permita la actualización a WebSocket en `/api/ws`. |

¿Sigue fallando? Desde **Ajustes → General → Acerca de** puedes abrir un [informe de error](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) con la versión de Talaria ya rellenada.

### Ejemplo: Caddy detrás de tailscale serve

**TL;DR:** Caddy escucha en loopback y hace el reparto de `/talaria/`; `tailscale serve` le da HTTPS dentro de tu tailnet. Cuatro comandos y un archivo pequeño.

Esta es una configuración con la que se usa Talaria: Hermes instalado directamente en un Mac, Caddy desde Homebrew y el navegador en otro dispositivo de la misma tailnet. Sustituye `<machine>.<tailnet>.ts.net` por el nombre del equipo en la tailnet (lo muestra `tailscale status`), `8446` por cualquier puerto HTTPS que `tailscale serve status` no liste todavía, y `9130` por cualquier puerto local libre.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

El Caddyfile (`/opt/homebrew/etc/Caddyfile` con Homebrew, `/etc/caddy/Caddyfile` en la mayoría de los sistemas Linux):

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

Después abre `https://<machine>.<tailnet>.ts.net:8446/talaria/` en cualquier dispositivo de la tailnet. `tailscale serve` (a diferencia de `tailscale funnel`) no sale de la tailnet, y Tailscale proporciona el certificado. Caddy no necesita uno propio aquí, porque solo escucha en loopback.

Para deshacerlo: `tailscale serve --https=8446 off`, y quita el bloque del Caddyfile.

### Deja que tu Hermes lo configure

**TL;DR:** pega esto en un chat con tu Hermes. Revisa tu instalación, recomienda una de las tres formas según tu entorno y espera tu respuesta antes de cambiar nada. El prompt está en inglés y funciona sea cual sea el idioma en el que chatees.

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

### Dónde empiezan los chats nuevos

Los chats nuevos, y la pestaña Archivos al abrirse, empiezan en la carpeta que indica `terminal.cwd` en el `config.yaml` del perfil. Ese archivo es `~/.hermes/config.yaml` para el perfil predeterminado y `~/.hermes/profiles/<name>/config.yaml` para los demás. Ponle una ruta completa que exista, como `cwd: /Users/you/hermes`, y reinicia la pasarela.

Con `cwd: .` o sin ajuste, el perfil predeterminado empieza en tu carpeta personal y los demás perfiles en su propia carpeta de perfil. Los chats que ya tienes conservan su carpeta.

La pestaña Archivos vuelve a abrir la última carpeta que viste en este navegador. Si cambia la carpeta predeterminada, empieza desde la nueva.

## Qué hace en tu host

- Se ejecuta en tu navegador. No es un complemento de Hermes: no se instala nada en Hermes, el agente no recibe herramientas, hooks ni middleware, y nada se ejecuta en el proceso de Hermes.
- Solo se comunica con la dirección desde la que se carga, a través de las rutas REST y el socket de la propia pasarela, con tu sesión. No carga nada de otros sitios y no envía telemetría. La única excepción es una fuente que pidas tú: mientras «Cargar una fuente de Google Fonts» esté activado en Ajustes (viene desactivado), el navegador descarga de Google la hoja de estilos y los archivos de esa fuente cada vez que se abre la página.
- Hermes controla el acceso a los archivos adjuntos, las vistas previas, la pestaña Archivos y la bandeja privada. El navegador guarda la clave de vinculación en IndexedDB y descifra los mensajes en el dispositivo.
- Abre una shell en el host de Hermes solo cuando abres un terminal en la pestaña Archivos, a través del propio socket de terminal de la Webapp. La shell se ejecuta como el usuario con el que se ejecuta Hermes, con sus permisos. Al cerrar el terminal, la shell termina; una shell que se queda sin ventana (al recargar o perder la conexión) la termina Hermes a los 15 minutos.
- Guarda unos pocos ajustes en el almacenamiento local de este navegador (tema, tamaño del texto, fuente, el último chat y la última pestaña, el modo enfoque, la carpeta de la pestaña Archivos, las notificaciones). El inicio de sesión queda en manos de Hermes.
- Cuando un comando del agente necesita `sudo`, Talaria muestra el comando y te pide la contraseña del equipo, o te deja omitir la solicitud. La contraseña va solo a tu servidor Hermes, que la guarda hasta reiniciarse; Talaria no la guarda. Para que el agente use `sudo` sin preguntar, añade `SUDO_PASSWORD` al `.env` de tu directorio de Hermes (`~/.hermes/.env`) y reinicia la pasarela.
- Las notificaciones del navegador están desactivadas hasta que las actives.
- Solo abre el micrófono mientras dictas, después de que pulses el botón del micrófono y lo permitas en el navegador. La grabación va a Hermes para pasarla a texto y no se guarda en el navegador.

## Compilar desde el código fuente

Necesitas Node.js 20 o posterior. El código fuente está en `web/`; `site/`, en la raíz del repositorio, es lo que sirve el proxy inverso.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` está en el repositorio, así que cada cambio incluye una compilación. `app.js` contiene la aplicación: React, todos los idiomas, la hoja de estilos, highlight.js y las licencias que muestra Ajustes → Acerca de, las de Mermaid incluidas. Mermaid se compila aparte en `mermaid/`, como módulos ES divididos por tipo de diagrama, porque ocupa varios megabytes y la mayoría de las respuestas no tienen diagramas; `app.js` lo carga solo cuando una respuesta tiene uno. xterm.js, que dibuja el terminal en el host de Hermes, se compila igual en `terminal/`, con su hoja de estilos, y solo se carga cuando se abre un terminal. Cuando una respuesta contiene una fórmula por primera vez, el navegador carga KaTeX y sus fuentes integradas desde `math/math.js`.

## Estado

Talaria para la web sigue a la app Android: adapta las mismas funciones y las mismas reglas para comunicarse con Hermes, que se describen en las [notas sobre las funciones](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) y las [notas sobre la API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) del repositorio de Android.

## Agradecimientos

Talaria se inspira en [hermes-conduit](https://github.com/kaishi00/hermes-conduit), el cliente para iOS de kaishi00. Es un proyecto independiente, escrito desde cero sobre la API nativa de Hermes: no comparte código con hermes-conduit ni es compatible con el complemento de Conduit o su protocolo. Debe su nombre a las sandalias aladas de Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) es obra de Nous Research. Los iconos son de [Phosphor Icons](https://phosphoricons.com).

## Licencia

[MIT](../LICENSE), igual que [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Los paquetes de terceros incluidos conservan sus propias licencias, que se enumeran en Ajustes → Acerca de → Licencias de código abierto.
