<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria para la web

**Tu Hermes Agent, en una pestaña del panel**

Un complemento para el panel que incluye [Hermes Agent](https://github.com/NousResearch/hermes-agent). Añade una pestaña Talaria junto al chat integrado.<br>
Sin servidor adicional: se ejecuta dentro del panel que ya tienes.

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
- Es un complemento del panel: usa el inicio de sesión del panel y solo se comunica con tu propio Hermes.
- No añade herramientas ni hooks al agente.

> [!NOTE]
> Talaria es un cliente no oficial. Nous Research no lo ha creado, ni lo respalda ni ofrece soporte para él.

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

## Funciones

### Chat

- Las respuestas llegan en tiempo real, con Markdown, razonamiento y llamadas a herramientas. Detén una respuesta o envía un mensaje mientras otra está en curso: déjalo en cola o da indicaciones al agente.
- Aprueba llamadas a herramientas (una vez, en este chat, siempre, o deniégalas), responde a las preguntas del agente y dale una clave cuando te la pida. Talaria nunca te pide tu contraseña de administrador: cuando el agente la necesita, muestra el comando para que lo ejecutes tú mismo en una terminal, o lo omitas.
- Bloques de código con resaltado de sintaxis, fórmulas (KaTeX) y los archivos que señala el agente, con vista previa en la respuesta. Los diagramas Mermaid se muestran como código fuente.
- Imágenes y archivos en ambos sentidos, arrastrados o pegados. Comandos con barra, reacciones, ramas desde cualquier respuesta, uso y compresión del contexto.
- Elige el modelo, el nivel de razonamiento y la velocidad de cada chat.
- La lista de chats muestra cuáles están respondiendo, esperándote o sin leer. Puedes buscar, fijar, renombrar y archivar los chats, que se agrupan por proyecto.
- Inicia un chat en un proyecto o en cualquier carpeta del host de Hermes.

### Bots y grupos

- Cada perfil de Hermes es un bot con sus propios chats, modelo y capacidades.
- Chats grupales: salas de dos a seis bots que gestiona el propio Hermes. Habla con todos a la vez o con uno solo mediante `@name`.
- Modo enfoque: un bot o una sala cada vez, con todo lo demás a un clic.

### Tu host de Hermes

- Explora, previsualiza, edita, sube y descarga archivos del equipo donde se ejecuta Hermes.
- Tareas programadas: créalas, edítalas, páusalas y ejecútalas. Sus informes se reúnen en una bandeja de entrada que puedes leer como el correo.
- Tableros Kanban: tareas, personas asignadas, comentarios y los ejecutores que trabajan en ellas.
- Habilidades, el centro de habilidades, herramientas, servidores MCP, proveedores y modelos de cada perfil, y bots nuevos.
- El estado de la pasarela, el uso de los últimos días y los complementos del panel.

### En el navegador

- Temas claro y oscuro con contraste WCAG AA, o según el sistema.
- Notificaciones del navegador cuando termina una respuesta, algo necesita tu respuesta o una tarea programada entrega su informe mientras la pestaña está en segundo plano. Cuando el panel lo sirve el gateway de Hermes, la pestaña Programación y el título de la pestaña del navegador cuentan además los informes sin leer; un panel iniciado con `hermes dashboard` no lleva esa cuenta.
- Atajos de teclado: ⌘K (Ctrl+K) para buscar chats, ⇧⌘O (Ctrl+Shift+O) para un chat nuevo.
- Un diseño para teléfonos y también para pantallas anchas.
- En diez idiomas, los mismos que la app Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Sigue los idiomas del navegador o el que elijas en Ajustes.

## Instalación

Necesitas Hermes 0.23.4 o posterior y un panel (`hermes dashboard`) en el que puedas iniciar sesión.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Después recarga la página del panel. Talaria aparece en la barra lateral después de Chat; no hace falta reiniciar el panel. Hermes avisa de que el complemento no procede de su catálogo, lo analiza y lo instala. Hermes lo guarda como un checkout de Git, así que `hermes plugins check-updates` y la página Plugins del panel pueden saber cuándo hay una versión nueva. Para actualizar, ejecuta `hermes plugins update talaria` y recarga la página.

### Instalar copiando los archivos

Si el host de Hermes no puede acceder a GitHub, copia una compilación:

1. Copia el complemento en la carpeta `plugins/talaria/` de tu directorio de Hermes, conservando la carpeta `dashboard/` tal cual. El directorio de Hermes es `~/.hermes`, o `$HERMES_HOME` si está definido (`/opt/data` en la imagen de Docker). Desde un clon de este repositorio:

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Actívalo: en el panel, abre Plugins y pulsa Enable en talaria, o ejecuta `hermes plugins enable talaria`.
3. Recarga la página del panel. Talaria aparece en la barra lateral después de Chat. No hace falta reiniciar el panel.

Para actualizar, repite el paso 1. Reemplaza `dashboard/dist/` por completo: `dist/index.js` es un pequeño cargador que importa la app desde `dist/app/` y los textos de tu idioma desde `dist/app/locales/`, y los nombres de los fragmentos cambian con cada compilación, así que los antiguos que queden ahí se acumulan.

### Dónde empiezan los chats nuevos

Los chats nuevos, y la pestaña Archivos al abrirse, empiezan en la carpeta que indica `terminal.cwd` en el `config.yaml` del perfil. Ese archivo es `~/.hermes/config.yaml` para el perfil predeterminado y `~/.hermes/profiles/<name>/config.yaml` para los demás. Ponle una ruta completa que exista, como `cwd: /Users/you/hermes`, y reinicia el panel.

La carpeta desde la que inicias `hermes dashboard` no influye, porque el panel lee el ajuste directamente. Con `cwd: .` o sin ajuste, el perfil predeterminado empieza en tu carpeta personal y los demás perfiles en su propia carpeta de perfil. Los chats que ya tienes conservan su carpeta.

La pestaña Archivos vuelve a abrir la última carpeta que viste en este navegador. Si cambia la carpeta predeterminada, empieza desde la nueva.

## Qué hace en tu host

- Se ejecuta en tu navegador, dentro de la página del panel. `__init__.py` no registra nada: el agente no recibe herramientas, hooks ni middleware, y nada se ejecuta en el proceso de Hermes.
- Solo se comunica con el panel desde el que se carga, a través de las rutas REST y el socket de la pasarela del propio panel, con tu sesión. No carga nada de otros sitios y no envía telemetría.
- Lee y escribe archivos en el host de Hermes solo cuando usas la pestaña Archivos o adjuntas un archivo, a través de las rutas de archivos del panel, que deciden a qué se puede acceder.
- Guarda unos pocos ajustes en el almacenamiento local de este navegador (tema, el último chat y la última pestaña, el modo enfoque, la carpeta de la pestaña Archivos, las notificaciones). El inicio de sesión queda en manos del panel.
- Nunca te pide tu contraseña de administrador. Cuando el agente la necesita para un comando, Talaria muestra el comando y te deja omitir la solicitud; si quieres ejecutarlo, lo haces tú mismo. Para que el agente use `sudo` por su cuenta, dale la contraseña a Hermes: añade `SUDO_PASSWORD` al `.env` de tu directorio de Hermes (`~/.hermes/.env`) y reinicia el panel. Así Hermes la usa sin preguntar, y nunca pasa por el navegador.
- Las notificaciones del navegador están desactivadas hasta que las actives.

`hermes plugins validate` se supera, y su análisis de seguridad considera seguro el complemento.

## Compilar desde el código fuente

Necesitas Node.js 20 o posterior. El código fuente está en `web/`; la raíz del repositorio es el complemento tal como lo instala Hermes.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` está en el repositorio, así que cada cambio incluye una compilación. La compilación también escribe `dashboard/dist/licenses.json`, las licencias de los paquetes incluidos que muestra Ajustes → Acerca de. `package.json` está en `web/` y no en la raíz, para que Hermes no ofrezca instalar paquetes de Node al instalar el complemento.

## Estado

Talaria para la web sigue a la app Android: adapta las mismas funciones y las mismas reglas para comunicarse con Hermes, que se describen en las [notas sobre las funciones](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) y las [notas sobre la API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) del repositorio de Android.

## Agradecimientos

Talaria se inspira en [hermes-conduit](https://github.com/kaishi00/hermes-conduit), el cliente para iOS de kaishi00, y está escrito desde cero sobre la API nativa de Hermes. Debe su nombre a las sandalias aladas de Hermes. [Hermes Agent](https://github.com/NousResearch/hermes-agent) es obra de Nous Research. Los iconos son de [Phosphor Icons](https://phosphoricons.com).

## Licencia

[MIT](../LICENSE), igual que [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Los paquetes de terceros incluidos conservan sus propias licencias, que se enumeran en Ajustes → Acerca de → Licencias de código abierto dentro de la pestaña.
