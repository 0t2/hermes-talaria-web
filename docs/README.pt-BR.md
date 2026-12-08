<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria para a web

**Seu Hermes Agent, em uma aba do painel**

Um plugin para o painel que vem com o [Hermes Agent](https://github.com/NousResearch/hermes-agent). Ele adiciona uma aba Talaria ao lado do chat integrado.<br>
Sem servidor extra: ele roda dentro do painel que você já usa.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;<b>Português</b>&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[Instalação](#instalação) · [Registro de alterações](../CHANGELOG.md) · [Talaria para Android](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**Resumindo**

- Os chats, bots, chats em grupo, arquivos, agendamentos e quadros do app [Talaria](https://github.com/0t2/hermes-talaria-android) para Android, no seu navegador.
- É um plugin do painel: usa o login do painel e se comunica só com o seu próprio Hermes.
- Ele não adiciona ferramentas nem hooks ao agente.

> [!NOTE]
> O Talaria é um cliente não oficial. Ele não é feito, endossado nem mantido pela Nous Research.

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

## Recursos

### Chat

- As respostas chegam em tempo real, com Markdown, raciocínio e chamadas de ferramentas. Interrompa uma resposta ou envie uma mensagem enquanto outra está em andamento: coloque-a na fila ou oriente o agente.
- Aprove chamadas de ferramentas (uma vez, neste chat, sempre, ou negue), responda às perguntas do agente e informe uma chave quando ele pedir. O Talaria nunca pede sua senha de administrador: quando o agente quer uma, ele mostra o comando para que você mesmo o execute em um terminal, ou pule o pedido.
- Blocos de código com realce de sintaxe, fórmulas (KaTeX) e arquivos indicados pelo agente, visualizados na própria resposta. Diagramas Mermaid aparecem como código-fonte.
- Imagens e arquivos nos dois sentidos, arrastados ou colados. Comandos de barra, reações, ramificações a partir de qualquer resposta, uso e compactação do contexto.
- Escolha o modelo, o nível de raciocínio e a velocidade de cada chat.
- A lista de chats mostra quais estão respondendo, aguardando você ou não lidos. Os chats podem ser pesquisados, fixados, renomeados e arquivados, e são agrupados por projeto.
- Inicie um chat em um projeto ou em qualquer pasta do host do Hermes.

### Bots e grupos

- Cada perfil do Hermes é um bot com seus próprios chats, modelo e recursos.
- Chats em grupo: salas de dois a seis bots que o próprio Hermes gerencia. Fale com todos ou com um só usando `@name`.
- Modo foco: um bot ou uma sala por vez, com todo o resto a um clique de distância.

### Seu host do Hermes

- Navegue, visualize, edite, envie e baixe arquivos do computador que executa o Hermes.
- Tarefas agendadas: crie, edite, pause e execute. Os relatórios delas se acumulam em uma caixa de entrada que você lê como e-mail.
- Quadros Kanban: tarefas, responsáveis, comentários e os executores que trabalham nelas.
- Habilidades, o hub de habilidades, ferramentas, servidores MCP, provedores e modelos de cada perfil, além de novos bots.
- O estado do gateway, o uso nos últimos dias e os plugins do painel.

### No navegador

- Temas claro e escuro com contraste WCAG AA, ou igual ao sistema.
- Notificações do navegador quando uma resposta termina, algo precisa da sua resposta ou uma tarefa agendada entrega seu relatório enquanto a aba está em segundo plano. Quando o painel é servido pelo gateway do Hermes, a aba Agendamentos e o título da aba do navegador também contam os relatórios não lidos; um painel iniciado com `hermes dashboard` não mantém essa contagem.
- Atalhos de teclado: ⌘K (Ctrl+K) para pesquisar chats, ⇧⌘O (Ctrl+Shift+O) para um novo chat.
- Um layout para celulares e também para telas largas.
- Em dez idiomas, os mesmos do app para Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Ele segue os idiomas do navegador ou o que você escolher nas Configurações.

## Instalação

Você precisa do Hermes 0.23.4 ou mais recente e de um painel (`hermes dashboard`) em que consiga entrar.

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

Depois, recarregue a página do painel. O Talaria aparece na barra lateral depois de Chat; não é preciso reiniciar o painel. O Hermes avisa que o plugin não é do catálogo dele, faz uma verificação e o instala. O Hermes o mantém como um checkout do Git, então `hermes plugins check-updates` e a página Plugins do painel conseguem saber quando sai uma nova versão. Para atualizar, execute `hermes plugins update talaria` e recarregue a página.

### Instalar copiando os arquivos

Quando o host do Hermes não consegue acessar o GitHub, copie uma build:

1. Copie o plugin para a pasta `plugins/talaria/` da pasta base do Hermes, mantendo a pasta `dashboard/` como está. A pasta base do Hermes é `~/.hermes`, ou `$HERMES_HOME` quando ela estiver definida (`/opt/data` na imagem Docker). A partir de um clone deste repositório:

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. Ative-o: no painel, abra Plugins e clique em Enable em talaria, ou execute `hermes plugins enable talaria`.
3. Recarregue a página do painel. O Talaria aparece na barra lateral depois de Chat. Não é preciso reiniciar o painel.

Para atualizar, repita o passo 1. Ele substitui `dashboard/dist/` por inteiro: `dist/index.js` é um pequeno carregador que importa o app de `dist/app/` e os textos do seu idioma de `dist/app/locales/`, e os nomes dos chunks mudam a cada build, então os antigos deixados lá se acumulam.

### Onde os novos chats começam

Os novos chats, e a aba Arquivos quando é aberta, começam na pasta definida por `terminal.cwd` no `config.yaml` do perfil. Esse arquivo é `~/.hermes/config.yaml` para o perfil padrão e `~/.hermes/profiles/<name>/config.yaml` para os outros. Defina-o como um caminho completo que exista, como `cwd: /Users/you/hermes`, e reinicie o painel.

A pasta a partir da qual você inicia `hermes dashboard` não define isso, porque o painel lê a configuração diretamente. Com `cwd: .` ou sem configuração, o perfil padrão começa na sua pasta pessoal e os outros perfis começam na pasta do próprio perfil. Os chats que você já tem mantêm a pasta deles.

A aba Arquivos reabre a última pasta que você viu neste navegador. Quando a pasta padrão muda, ela começa pela nova pasta padrão.

## O que ele faz no seu host

- Ele roda no seu navegador, dentro da página do painel. `__init__.py` não registra nada: o agente não ganha ferramentas, hooks nem middleware, e nada roda no processo do Hermes.
- Ele se comunica só com o painel de onde foi carregado, pelas rotas REST e pelo socket do gateway do próprio painel, conectado como você. Não carrega nada de outros sites e não envia telemetria.
- Ele lê e grava arquivos no host do Hermes só quando você usa a aba Arquivos ou anexa um arquivo, pelas rotas de arquivos do painel, que decidem o que pode ser acessado.
- Ele guarda algumas configurações no armazenamento local deste navegador (tema, o último chat e a última aba, o modo foco, a pasta da aba Arquivos, as notificações). O login fica com o painel.
- Ele nunca pede sua senha de administrador. Quando o agente precisa de uma para um comando, o Talaria mostra o comando e deixa você pular o pedido; você mesmo executa o comando, se quiser. Para deixar o agente usar `sudo` por conta própria, dê a senha ao Hermes: adicione `SUDO_PASSWORD` ao `.env` na pasta base do Hermes (`~/.hermes/.env`) e reinicie o painel. O Hermes passa a usá-la sem perguntar, e ela nunca passa pelo navegador.
- As notificações do navegador ficam desativadas até você ativá-las.

`hermes plugins validate` passa, e a verificação de segurança dele considera o plugin seguro.

## Compilar a partir do código-fonte

Você precisa do Node.js 20 ou mais recente. O código-fonte fica em `web/`; a raiz do repositório é o plugin tal como o Hermes o instala.

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` é versionado, então uma build faz parte de toda mudança. A build também grava `dashboard/dist/licenses.json`, as licenças dos pacotes incluídos que Configurações → Sobre mostra. O `package.json` fica em `web/` e não na raiz, para que o Hermes não ofereça instalar pacotes do Node ao instalar o plugin.

## Status

O Talaria para a web acompanha o app para Android: ele traz os mesmos recursos e as mesmas regras de comunicação com o Hermes, descritos nas [notas sobre recursos](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nas [notas sobre a API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) do repositório do Android.

## Agradecimentos

O Talaria é inspirado no [hermes-conduit](https://github.com/kaishi00/hermes-conduit), o cliente para iOS de kaishi00, e foi escrito do zero sobre a API nativa do Hermes. Seu nome vem das sandálias aladas de Hermes. O [Hermes Agent](https://github.com/NousResearch/hermes-agent) é da Nous Research. Os ícones são do [Phosphor Icons](https://phosphoricons.com).

## Licença

[MIT](../LICENSE), assim como o [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Os pacotes de terceiros incluídos mantêm suas próprias licenças, listadas em Configurações → Sobre → Licenças de código aberto, na aba.
