<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria para a web

**Seu Hermes Agent, em uma aba do navegador**

Um app web para o [Hermes Agent](https://github.com/NousResearch/hermes-agent), servido no mesmo endereço do seu gateway do Hermes.<br>
Poucos arquivos estáticos e nenhum servidor próprio: ele se comunica com o gateway que você já executa.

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
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## Recursos

### Chat

- As respostas chegam em tempo real, com Markdown, raciocínio e chamadas de ferramentas. Interrompa uma resposta ou envie uma mensagem enquanto outra está em andamento: coloque-a na fila ou oriente o agente.
- Aprove chamadas de ferramentas (uma vez, neste chat, sempre, ou negue), responda às perguntas do agente e informe uma chave quando ele pedir.
- Digite `/env MY_API_KEY` no chat para abrir o formulário do `.env` do perfil. Insira o valor apenas no campo mascarado ou selecione-o na caixa de entrada privada.
- Na Caixa de entrada, selecione Privado no canto superior direito. Faça o pareamento offline com o [Talaria CLI](https://github.com/0t2/talaria-cli#install) no Mac para receber textos e arquivos criptografados fora do chat.
- Blocos de código com realce de sintaxe, fórmulas (KaTeX) e arquivos indicados pelo agente, visualizados na própria resposta. Diagramas Mermaid são desenhados quando a resposta termina.
- Imagens e arquivos nos dois sentidos, arrastados ou colados. Comandos de barra, reações, ramificações a partir de qualquer resposta, uso e compactação do contexto.
- Dite uma mensagem pelo microfone e ouça uma resposta lida em voz alta, com o reconhecimento e a síntese de voz do próprio Hermes. Se o provedor do bot transmite em tempo real, as palavras aparecem enquanto você fala.
- Escolha o modelo, o nível de raciocínio e a velocidade de cada chat.
- A lista de chats mostra quais estão respondendo, aguardando você ou não lidos. Os chats podem ser pesquisados, fixados, renomeados e arquivados, e são agrupados por projeto.
- Inicie um chat em um projeto ou em qualquer pasta do host do Hermes.

### Bots e grupos

- Cada perfil do Hermes é um bot com seus próprios chats, modelo e recursos.
- Chats em grupo: salas de dois a seis bots que o próprio Hermes gerencia. Fale com todos ou com um só usando `@name`.
- Modo foco: um bot ou uma sala por vez, com todo o resto a um clique de distância.

### Seu host do Hermes

- Navegue, visualize, edite, envie e baixe arquivos do computador que executa o Hermes. Áudio e vídeo tocam na própria página e PDFs abrem no visualizador do navegador, na aba Arquivos e nos chats.
- Um terminal nesse computador, aberto pela aba Arquivos na pasta que ela mostra. Programas de tela cheia como `top`, `vim` e `less` funcionam nele. Fechá-lo encerra o shell.
- Tarefas agendadas: crie, edite, pause e execute. Os relatórios delas se acumulam em uma caixa de entrada que você lê como e-mail.
- Quadros Kanban: tarefas, responsáveis, comentários e os executores que trabalham nelas.
- A tela de um bot, quando o Hermes roda uma área de trabalho para ele: acompanhe, inicie ou pare e assuma o controle.
- Habilidades, o hub de habilidades, ferramentas, servidores MCP, provedores e modelos de cada perfil, além de novos bots.
- O estado do gateway, o uso nos últimos dias e os plugins instalados no Hermes.

### No navegador

- Temas claro e escuro com contraste WCAG AA, ou igual ao sistema.
- Notificações do navegador quando uma resposta termina, algo precisa da sua resposta ou uma tarefa agendada entrega seu relatório enquanto a aba está em segundo plano. A caixa de entrada reúne solicitações, conversas não lidas e relatórios de todos os bots. Filtre por bot ou marque todas as conversas e relatórios correspondentes como lidos.
- Atalhos de teclado: ⌘K (Ctrl+K) para pesquisar chats, ⇧⌘O (Ctrl+Shift+O) para um novo chat.
- Um layout para celulares e também para telas largas.
- Em dez idiomas, os mesmos do app para Android: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch e Italiano. Ele segue os idiomas do navegador ou o que você escolher nas Configurações.

## Instalação

**TL;DR:** clone este repositório, informe ao Hermes o endereço que o seu navegador vai abrir e deixe um proxy reverso servir `site/` em `/talaria/` na frente do gateway. Ou entregue [o prompt abaixo](#deixe-o-seu-hermes-configurar) ao seu Hermes: ele examina a sua instalação e sugere qual das três formas serve para você.

| | TL;DR | Escolha quando |
|---|---|---|
| **Um domínio próprio** | nginx ou Caddy com um certificado, como no [passo 3](#3-configure-o-proxy-reverso). | Você já roda um proxy com HTTPS neste host, ou quer acessar o Hermes sem VPN. |
| **[Tailscale](#exemplo-caddy-atrás-do-tailscale-serve)** | Caddy em loopback e uma linha de `tailscale serve` para o HTTPS. Nenhum certificado para gerenciar, nenhuma porta aberta. | O host do Hermes está em uma tailnet e você só o abre a partir dos seus próprios dispositivos. |
| **Um só computador** | Um nome como `http://talaria.localhost:8080`, sem HTTPS. | Você quer testar no computador em que o Hermes roda. |

O Talaria é a pasta `site/`: `index.html`, `app.js`, `inbox/` (baixada ao abrir a caixa de entrada privada), `math/` (baixada na primeira fórmula), `mermaid/`, de onde o navegador só baixa algo quando uma resposta tem um diagrama, e `terminal/`, baixada só quando você abre um terminal. Um proxy reverso serve a pasta em `/talaria/` e repassa todas as outras requisições, WebSocket inclusive, ao gateway do Hermes. Assim o navegador vê o Talaria e o Hermes em um só endereço, e o login do Hermes vale para os dois.

Você precisa de:

- O Talaria é compatível com o Hermes 0.23.6 e 1.0.0 e é testado nas duas versões. Ative o Webapp do gateway com `hermes config set webapp.enabled true`. “Parar” encerra a resposta; as mensagens na fila são enviadas em seguida, da fila do gateway ou, nos servidores sem fila, da página.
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

<a name="hermes-connection"></a>

### 3. Configure o proxy reverso

**nginx**

A compressão reduz o tamanho do download de JavaScript na primeira visita e após as atualizações.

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

Qualquer outro proxy funciona do mesmo jeito: `/talaria/` é uma pasta de arquivos estáticos, subpastas incluídas, e todo o resto vai para o gateway com os upgrades de WebSocket permitidos. Sirva os arquivos `.js` com um `Content-Type` de JavaScript, como `text/javascript`, como fazem o `mime.types` padrão do nginx e o Caddy: os navegadores não executam um script de módulo de outro tipo. Mantenha a porta do gateway fechada para outras máquinas; só o proxy deve alcançá-la.

**Hermes no Docker.** Um gateway que escuta em `127.0.0.1` dentro do contêiner não pode ser alcançado a partir de outro contêiner. Execute o proxy na rede do contêiner do Hermes (`--network container:<name>`, ou `network_mode: "container:<name>"` no Compose) e publique a porta do proxy no contêiner do Hermes.

### 4. Abra

Acesse `https://hermes.example.com/talaria/`. Na primeira visita, você é levado à página de login do Hermes e trazido de volta. O Webapp do Hermes continua em `https://hermes.example.com/`; o seletor de bots, no canto inferior esquerdo do Talaria, tem um link para ele.

Para atualizar, execute `git pull` no clone e recarregue a página.

### Se não funcionar

| Sintoma | O que verificar |
|---|---|
| `/talaria/` mostra uma página em branco ou retorna o erro 404 | Etapas 1 e 3. Sirva a pasta `site/` inteira em `/talaria/` e use um tipo de conteúdo JavaScript para `app.js`. |
| A tela de login nunca aparece ou volta a aparecer várias vezes | Etapa 2. Verifique o provedor de login e defina `webapp.public_url` como o endereço aberto no navegador, incluindo a porta, sem `/talaria/`. Reinicie o gateway após qualquer alteração. |
| “Sem conexão com o Hermes” ou erro 404 na lista de conversas nas versões anteriores | [Etapa 3](#hermes-connection). Verifique se `webapp.enabled` está definido como true e se o proxy encaminha `/api/` para o gateway. Confira `/api/health` no mesmo endereço e clique em **Tentar novamente**. |
| A lista de conversas carrega, mas as respostas não aparecem em tempo real | [Etapa 3](#hermes-connection). Verifique se o proxy permite a atualização para WebSocket em `/api/ws`. |

O problema continua? Em **Configurações → Geral → Sobre**, abra o [formulário de relato de problemas](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml) com a versão do Talaria já preenchida.

### Exemplo: Caddy atrás do tailscale serve

**TL;DR:** o Caddy escuta em loopback e faz a divisão de `/talaria/`; o `tailscale serve` dá a ele HTTPS dentro da sua tailnet. Quatro comandos e um arquivo pequeno.

Esta é uma configuração com a qual o Talaria é usado: Hermes instalado diretamente em um Mac, Caddy pelo Homebrew e o navegador em outro dispositivo da mesma tailnet. Troque `<machine>.<tailnet>.ts.net` pelo nome da máquina na tailnet (o `tailscale status` mostra), `8446` por qualquer porta HTTPS que o `tailscale serve status` ainda não liste, e `9130` por qualquer porta local livre.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

O Caddyfile (`/opt/homebrew/etc/Caddyfile` com o Homebrew, `/etc/caddy/Caddyfile` na maioria dos sistemas Linux):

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

Depois abra `https://<machine>.<tailnet>.ts.net:8446/talaria/` em qualquer dispositivo da tailnet. O `tailscale serve` (ao contrário do `tailscale funnel`) fica dentro da tailnet, e o Tailscale fornece o certificado. O Caddy não precisa de um próprio aqui, porque só escuta em loopback.

Para desfazer: `tailscale serve --https=8446 off`, e remova o bloco do Caddyfile.

### Deixe o seu Hermes configurar

**TL;DR:** cole isto em um chat com o seu Hermes. Ele verifica a sua instalação, recomenda uma das três formas para o seu ambiente e espera a sua resposta antes de alterar qualquer coisa. O prompt está em inglês e funciona em qualquer idioma em que você converse.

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

### Onde os novos chats começam

Os novos chats, e a aba Arquivos quando é aberta, começam na pasta definida por `terminal.cwd` no `config.yaml` do perfil. Esse arquivo é `~/.hermes/config.yaml` para o perfil padrão e `~/.hermes/profiles/<name>/config.yaml` para os outros. Defina-o como um caminho completo que exista, como `cwd: /Users/you/hermes`, e reinicie o gateway.

Com `cwd: .` ou sem configuração, o perfil padrão começa na sua pasta pessoal e os outros perfis começam na pasta do próprio perfil. Os chats que você já tem mantêm a pasta deles.

A aba Arquivos reabre a última pasta que você viu neste navegador. Quando a pasta padrão muda, ela começa pela nova pasta padrão.

## O que ele faz no seu host

- Ele roda no seu navegador. Não é um plugin do Hermes: nada é instalado no Hermes, o agente não ganha ferramentas, hooks nem middleware, e nada roda no processo do Hermes.
- Ele se comunica só com o endereço de onde foi carregado, pelas rotas REST e pelo socket do próprio gateway, conectado como você. Não carrega nada de outros sites e não envia telemetria. A única exceção é uma fonte que você mesmo pede: enquanto “Carregar uma fonte do Google Fonts” estiver ativado nas Configurações (vem desativado), o navegador baixa do Google a folha de estilos e os arquivos dessa fonte cada vez que a página é aberta.
- O Hermes controla o acesso a arquivos nos anexos, nas prévias, na aba Arquivos e na caixa de entrada privada. O navegador salva a chave de pareamento no IndexedDB e descriptografa os itens no dispositivo.
- Ele abre um shell no host do Hermes só quando você abre um terminal na aba Arquivos, pelo próprio socket de terminal do Webapp. O shell roda como o usuário que executa o Hermes, com as permissões dele. Fechar o terminal encerra o shell; um shell que fica sem janela (ao recarregar, ao perder a conexão) é encerrado pelo Hermes depois de 15 minutos.
- Ele guarda algumas configurações no armazenamento local deste navegador (tema, tamanho do texto, fonte, o último chat e a última aba, o modo foco, a pasta da aba Arquivos, as notificações). O login fica com o Hermes.
- Quando um comando do agente precisa de `sudo`, o Talaria mostra o comando e pede a senha do host, ou deixa você pular o pedido. A senha vai só para o seu servidor Hermes, que a guarda até reiniciar; o Talaria não a guarda. Para deixar o agente usar `sudo` sem perguntar, adicione `SUDO_PASSWORD` ao `.env` na pasta base do Hermes (`~/.hermes/.env`) e reinicie o gateway.
- As notificações do navegador ficam desativadas até você ativá-las.
- Ele só abre o microfone enquanto você dita, depois que você aperta o botão do microfone e permite no navegador. A gravação vai para o Hermes ser transcrita e não fica guardada no navegador.

## Compilar a partir do código-fonte

Você precisa do Node.js 20 ou mais recente. O código-fonte fica em `web/`; `site/`, na raiz do repositório, é o que o proxy reverso serve.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` é versionado, então uma build faz parte de toda mudança. `app.js` contém o app: React, todos os idiomas, a folha de estilos, o highlight.js e as licenças que Configurações → Sobre mostra, inclusive as do Mermaid. O Mermaid é compilado à parte em `mermaid/`, como módulos ES divididos por tipo de diagrama, porque tem vários megabytes e a maioria das respostas não tem diagramas; `app.js` só o carrega quando uma resposta tem um. O xterm.js, que desenha o terminal no host do Hermes, é compilado do mesmo jeito em `terminal/`, com sua folha de estilos, e só é carregado quando um terminal é aberto. Quando uma resposta contém uma fórmula pela primeira vez, o navegador carrega o KaTeX e as fontes incorporadas de `math/math.js`.

## Status

O Talaria para a web acompanha o app para Android: ele traz os mesmos recursos e as mesmas regras de comunicação com o Hermes, descritos nas [notas sobre recursos](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features) e nas [notas sobre a API](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api) do repositório do Android.

## Agradecimentos

O Talaria se inspira no [hermes-conduit](https://github.com/kaishi00/hermes-conduit), o cliente para iOS de kaishi00. É um projeto independente, escrito do zero sobre a API nativa do Hermes: não compartilha código com o hermes-conduit nem é compatível com o plugin do Conduit ou com o protocolo dele. Seu nome vem das sandálias aladas de Hermes. O [Hermes Agent](https://github.com/NousResearch/hermes-agent) é da Nous Research. Os ícones são do [Phosphor Icons](https://phosphoricons.com).

## Licença

[MIT](../LICENSE), assim como o [hermes-conduit](https://github.com/kaishi00/hermes-conduit). Os pacotes de terceiros incluídos mantêm suas próprias licenças, listadas em Configurações → Sobre → Licenças de código aberto.
