<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria para a web

**Seu Hermes Agent, em uma aba do navegador**

Um app web para o [Hermes Agent](https://github.com/NousResearch/hermes-agent), servido no mesmo endereço do seu gateway do Hermes.<br>
Dois arquivos estáticos e nenhum servidor próprio: ele se comunica com o gateway que você já executa.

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
- É uma página estática ao lado do gateway do Hermes: usa o login do próprio Hermes e se comunica só com o seu próprio Hermes.
- Ele não é um plugin do Hermes. Nada é instalado no Hermes, e o agente não ganha ferramentas nem hooks.

> [!NOTE]
> O Talaria é um cliente não oficial. Ele não é feito, endossado nem mantido pela Nous Research.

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
- O estado do gateway, o uso nos últimos dias e os plugins instalados no Hermes.

### No navegador

- Temas claro e escuro com contraste WCAG AA, ou igual ao sistema.
- Notificações do navegador quando uma resposta termina, algo precisa da sua resposta ou uma tarefa agendada entrega seu relatório enquanto a aba está em segundo plano. A aba Agendamentos e o título da aba do navegador contam os relatórios não lidos.
- Atalhos de teclado: ⌘K (Ctrl+K) para pesquisar chats, ⇧⌘O (Ctrl+Shift+O) para um novo chat.
- Um layout para celulares e também para telas largas.
- Em dez idiomas, os mesmos do app para Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Ele segue os idiomas do navegador ou o que você escolher nas Configurações.

## Instalação

O Talaria são dois arquivos, `site/index.html` e `site/app.js`. Um proxy reverso os serve em `/talaria/` e repassa todas as outras requisições, WebSocket inclusive, ao gateway do Hermes. Assim o navegador vê o Talaria e o Hermes em um só endereço, e o login do Hermes vale para os dois.

Você precisa de:

- Hermes 0.23.6 ou mais recente, com o gateway servindo o Webapp: `hermes config set webapp.enabled true`.
- Um provedor de login para o Hermes. O Talaria não tem login próprio e manda você para a página de login do Hermes. Veja [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) na documentação do Hermes.
- Um proxy reverso que você mesmo mantém, no host do Hermes ou ao lado dele, como nginx ou Caddy.

> [!IMPORTANT]
> O Talaria não é mais instalado com `hermes plugins install` e não roda mais em um painel iniciado com `hermes dashboard`. Se você instalou uma versão anterior, remova-a com `hermes plugins remove talaria`.

### 1. Obtenha os arquivos

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

Os exemplos abaixo consideram que o clone está em `/srv/hermes-talaria-web`. `site/` é versionado, então não há nada para compilar.

### 2. Informe ao Hermes o endereço público dele

Defina o endereço que o seu navegador vai abrir e reinicie o gateway:

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

O gateway continua escutando em `127.0.0.1:9120` (`webapp.host` e `webapp.port`). `webapp.public_url` ativa o login e diz ao Hermes para onde voltar depois dele.

O endereço não pode ser `localhost` nem `127.0.0.1`: com um deles o Hermes deixa o login pelo navegador desativado, e o Talaria não consegue fazer login. Para testar tudo em um só computador, use um nome como `http://talaria.localhost:8080`, que os navegadores resolvem para o próprio computador.

### 3. Configure o proxy reverso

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

Qualquer outro proxy funciona do mesmo jeito: `/talaria/` é uma pasta de arquivos estáticos, e todo o resto vai para o gateway com os upgrades de WebSocket permitidos. Mantenha a porta do gateway fechada para outras máquinas; só o proxy deve alcançá-la.

**Hermes no Docker.** Um gateway que escuta em `127.0.0.1` dentro do contêiner não pode ser alcançado a partir de outro contêiner. Execute o proxy na rede do contêiner do Hermes (`--network container:<name>`, ou `network_mode: "container:<name>"` no Compose) e publique a porta do proxy no contêiner do Hermes.

### 4. Abra

Acesse `https://hermes.example.com/talaria/`. Na primeira visita, você é levado à página de login do Hermes e trazido de volta. O Webapp do Hermes continua em `https://hermes.example.com/`; o seletor de bots, no canto inferior esquerdo do Talaria, tem um link para ele.

Para atualizar, execute `git pull` no clone e recarregue a página.

### Onde os novos chats começam

Os novos chats, e a aba Arquivos quando é aberta, começam na pasta definida por `terminal.cwd` no `config.yaml` do perfil. Esse arquivo é `~/.hermes/config.yaml` para o perfil padrão e `~/.hermes/profiles/<name>/config.yaml` para os outros. Defina-o como um caminho completo que exista, como `cwd: /Users/you/hermes`, e reinicie o gateway.

Com `cwd: .` ou sem configuração, o perfil padrão começa na sua pasta pessoal e os outros perfis começam na pasta do próprio perfil. Os chats que você já tem mantêm a pasta deles.

A aba Arquivos reabre a última pasta que você viu neste navegador. Quando a pasta padrão muda, ela começa pela nova pasta padrão.

## O que ele faz no seu host

- Ele roda no seu navegador. Não é um plugin do Hermes: nada é instalado no Hermes, o agente não ganha ferramentas, hooks nem middleware, e nada roda no processo do Hermes.
- Ele se comunica só com o endereço de onde foi carregado, pelas rotas REST e pelo socket do próprio gateway, conectado como você. Não carrega nada de outros sites e não envia telemetria.
- Ele lê e grava arquivos no host do Hermes só quando você usa a aba Arquivos ou anexa um arquivo, pelas rotas de arquivos do gateway, que decidem o que pode ser acessado.
- Ele guarda algumas configurações no armazenamento local deste navegador (tema, o último chat e a última aba, o modo foco, a pasta da aba Arquivos, as notificações). O login fica com o Hermes.
- Ele nunca pede sua senha de administrador. Quando o agente precisa de uma para um comando, o Talaria mostra o comando e deixa você pular o pedido; você mesmo executa o comando, se quiser. Para deixar o agente usar `sudo` por conta própria, dê a senha ao Hermes: adicione `SUDO_PASSWORD` ao `.env` na pasta base do Hermes (`~/.hermes/.env`) e reinicie o gateway. O Hermes passa a usá-la sem perguntar, e ela nunca passa pelo navegador.
- As notificações do navegador ficam desativadas até você ativá-las.

## Compilar a partir do código-fonte

Você precisa do Node.js 20 ou mais recente. O código-fonte fica em `web/`; `site/`, na raiz do repositório, é o que o proxy reverso serve.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` é versionado, então uma build faz parte de toda mudança. `app.js` contém tudo: React, todos os idiomas, a folha de estilos, o KaTeX com suas fontes, o highlight.js e as licenças dos pacotes incluídos que Configurações → Sobre mostra.

## Status

O Talaria para a web acompanha o app para Android: ele traz os mesmos recursos e as mesmas regras de comunicação com o Hermes, descritos nas [notas sobre recursos](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nas [notas sobre a API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) do repositório do Android.

## Agradecimentos

O Talaria é inspirado no [hermes-conduit](https://github.com/kaishi00/hermes-conduit), o cliente para iOS de kaishi00, e foi escrito do zero sobre a API nativa do Hermes. Seu nome vem das sandálias aladas de Hermes. O [Hermes Agent](https://github.com/NousResearch/hermes-agent) é da Nous Research. Os ícones são do [Phosphor Icons](https://phosphoricons.com).

## Licença

[MIT](../LICENSE), assim como o [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Os pacotes de terceiros incluídos mantêm suas próprias licenças, listadas em Configurações → Sobre → Licenças de código aberto.
