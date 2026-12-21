<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria ウェブ版

**あなたの Hermes Agent を、ブラウザのタブで**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 向けのウェブアプリです。Hermes のゲートウェイと同じアドレスで配信します。<br>
いくつかの静的ファイルだけで、専用のサーバーはありません。すでに動かしているゲートウェイと通信します。

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;<b>日本語</b>&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;한국어&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[インストール](#インストール) · [変更履歴](../CHANGELOG.md) · [Talaria Android 版](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**概要**

- [Talaria](https://github.com/0t2/hermes-talaria-android) Android アプリのチャット、ボット、グループチャット、ファイル、定期タスク、ボードを、ブラウザで。
- Hermes のゲートウェイの隣に置く静的ページです。Hermes 自身のログインをそのまま使い、通信先はあなた自身の Hermes だけです。
- Hermes のプラグインではありません。Hermes には何もインストールされず、エージェントにツールやフックが追加されることもありません。

> [!NOTE]
> Talaria は非公式のクライアントです。Nous Research が開発、推奨、サポートしているものではありません。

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

## 機能

### チャット

- 返信は Markdown、思考過程、ツール呼び出しとともにストリーミング表示されます。返信を止めることも、返信中にメッセージを送ることもできます。送り方は、後で送信と追加の指示から選べます。
- ツール呼び出しを承認（今回のみ、このチャットで、常に許可、または拒否）し、エージェントからの質問に答え、求められたときはキーを渡せます。
- チャットで `/env MY_API_KEY` と入力すると、現在のプロファイルの `.env` フォームが開きます。値はマスクされた欄にのみ入力するか、プライベート受信箱から選びます。
- 受信箱の右上にある「非公開」を選びます。Mac の [Talaria CLI](https://github.com/0t2/talaria-cli#install) とオフラインでペアリングすると、暗号化されたテキストやファイルをチャットを介さずに受け取れます。
- シンタックスハイライト付きのコードブロック、数式（KaTeX）、エージェントが示したファイルを返信内でプレビュー。Mermaid 図は返信が完了すると図として描画されます。
- 画像とファイルの双方向のやり取り（ドロップまたは貼り付け）。スラッシュコマンド、リアクション、任意の返信からの分岐、使用量の確認とコンテキストの圧縮。
- マイクでメッセージを音声入力し、返信を読み上げられます。音声認識と音声合成は Hermes 自身のものを使います。ボットのプロバイダーが逐次送れる場合は、話しているそばから文字が出ます。
- チャットごとにモデル、思考レベル、速度を選べます。
- チャット一覧には、返信中、対応待ち、未読のチャットが表示されます。チャットは検索でき、固定、名前の変更、アーカイブ、プロジェクトごとのグループ分けができます。
- プロジェクト、または Hermes ホスト上の任意のフォルダでチャットを始められます。

### ボットとグループ

- Hermes のプロファイルはそれぞれがひとつのボット。チャット、モデル、機能をボットごとに持ちます。
- グループチャット：Hermes 自身が運営する、2〜6 体のボットが参加するルーム。全員に話しかけることも、`@名前` でひとりを指名することもできます。
- フォーカスモード：一度にひとつのボットまたはルームだけを表示し、ほかの機能にはワンクリックで移動できます。

### Hermes ホスト

- Hermes が動いているコンピューター上のファイルを閲覧、プレビュー、編集、アップロード、ダウンロード。音声と動画はページ内で再生され、PDF はブラウザ自身のビューアで開きます。ファイルタブでもチャットでも同じです。
- そのコンピューターのターミナル。ファイルタブから、表示中のフォルダで開きます。`top`、`vim`、`less` のような全画面のプログラムも動きます。閉じるとシェルは終了します。
- 定期タスク：作成、編集、一時停止、実行。レポートは受信箱に集まり、メールのように読めます。
- カンバンボード：タスク、担当者、コメント、作業中のワーカー。
- ボットの画面（Hermes がボットのために動かすデスクトップ）：見る、起動・停止する、操作権を取得する。
- プロファイルごとのスキル、スキルハブ、ツール、MCP サーバー、プロバイダ、モデル、そして新しいボットの作成。
- ゲートウェイの状態、最近数日間の使用量、Hermes にインストールされているプラグイン。

### ブラウザ

- WCAG AA のコントラストを満たすライトテーマとダークテーマ。システムの設定に合わせることもできます。
- タブがバックグラウンドにあるとき、返信が終わったり、回答が必要になったり、定期ジョブの結果が届いたりすると、ブラウザ通知でお知らせします。受信箱には各ボットの回答待ちのリクエスト、未読のチャット、レポートが集まります。ボット別に絞り込んだり、該当するチャットとレポートをまとめて既読にしたりできます。
- キーボードショートカット：⌘K（Ctrl+K）でチャットを検索、⇧⌘O（Ctrl+Shift+O）で新しいチャット。
- ワイドスクリーンだけでなく、スマートフォン向けのレイアウトにも対応。
- Android アプリと同じ 10 言語に対応：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch、Italiano。ブラウザの言語に従うほか、設定で選ぶこともできます。

## インストール

**TL;DR**：このリポジトリをクローンし、ブラウザで開くアドレスを Hermes に伝え、ゲートウェイの手前に置いたリバースプロキシで `site/` を `/talaria/` 以下に配信します。または、[下のプロンプト](#自分の-hermes-に設定させる)を自分の Hermes に渡してください。環境を調べて、3 つの方法のうちどれが合うかを提案します。

| | TL;DR | 向いている場合 |
|---|---|---|
| **独自ドメイン** | 証明書を設定した nginx または Caddy。[手順 3](#3-リバースプロキシを設定する) のとおりです。 | このホストで HTTPS 対応のプロキシをすでに動かしている場合や、VPN なしで Hermes に接続したい場合。 |
| **[Tailscale](#例tailscale-serve-の後ろに置いた-caddy)** | Caddy をループバックで待ち受けさせ、`tailscale serve` の 1 行で HTTPS にします。証明書の管理もポートの開放も不要です。 | Hermes ホストが tailnet にあり、自分のデバイスからしか開かない場合。 |
| **1 台のコンピューター** | `http://talaria.localhost:8080` のような名前を使い、HTTPS は使いません。 | Hermes が動いているコンピューターで試したい場合。 |

Talaria は `site/` フォルダです。中身は `index.html`、`app.js`、プライベート受信箱を開いたときだけ読み込む `inbox/`、初めて数式を表示するときに読み込む `math/`、返信に図があるときだけブラウザが読み込む `mermaid/`、そしてターミナルを開いたときだけ読み込む `terminal/` です。リバースプロキシがこのフォルダを `/talaria/` 以下で配信し、それ以外のリクエストは WebSocket も含めてすべて Hermes のゲートウェイに渡します。ブラウザからは Talaria と Hermes が同じアドレスに見えるので、Hermes のログインが両方に有効になります。

必要なもの：

- Talaria は Hermes 0.23.6 と 1.0.0 に対応しており、両方のバージョンでテストしています。`hermes config set webapp.enabled true` でゲートウェイの Webapp を有効にしてください。「停止」は返信を終わらせ、キュー内のメッセージはそのまま次に送信されます（ゲートウェイのキュー、またはキューのないサーバーではページから）。
- Hermes のログインプロバイダ。Talaria 自体にログイン機能はなく、Hermes のログインページに移動します。Hermes のドキュメントの [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode) を参照してください。
- Hermes ホスト上、またはその隣で自分で動かすリバースプロキシ（nginx や Caddy など）。

> [!IMPORTANT]
> Talaria は `hermes plugins install` ではインストールできなくなり、`hermes dashboard` で起動したダッシュボードでも動作しなくなりました。以前のバージョンをインストールしている場合は、`hermes plugins remove talaria` で削除してください。

### 1. ファイルを取得する

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

以下の例では、クローンが `/srv/hermes-talaria-web` にあるものとします。`site/` はコミット済みなので、ビルドは不要です。

### 2. Hermes に公開アドレスを伝える

ブラウザで開くアドレスを設定し、ゲートウェイを再起動します。

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

ゲートウェイは引き続き `127.0.0.1:9120`（`webapp.host` と `webapp.port`）で待ち受けます。`webapp.public_url` を設定するとログインが有効になり、ログイン後の戻り先が Hermes に伝わります。

このアドレスに `localhost` や `127.0.0.1` は使えません。これらを指定すると Hermes はブラウザからのログインを無効のままにするため、Talaria からログインできません。1 台のコンピューターですべてを試すときは、`http://talaria.localhost:8080` のような名前を使ってください。ブラウザはこの名前を同じコンピューターに解決します。

<a name="hermes-connection"></a>

### 3. リバースプロキシを設定する

**nginx**

圧縮すると、初回アクセス時と更新後にダウンロードする JavaScript の容量を減らせます。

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

ほかのプロキシでも同じです。`/talaria/` はサブフォルダを含む静的ファイルのフォルダで、それ以外はすべて WebSocket のアップグレードを許可したうえでゲートウェイに渡します。`.js` ファイルは `text/javascript` などの JavaScript の `Content-Type` で配信してください。nginx の標準の `mime.types` と Caddy はそうなっています。ほかの型だと、ブラウザはモジュールスクリプトを実行しません。ゲートウェイのポートはほかのマシンに公開せず、プロキシだけが接続できるようにしてください。

**Hermes を Docker で動かしている場合。** コンテナ内の `127.0.0.1` で待ち受けているゲートウェイには、別のコンテナから接続できません。プロキシを Hermes コンテナのネットワーク内で動かし（`--network container:<name>`、Compose では `network_mode: "container:<name>"`）、プロキシのポートは Hermes コンテナ側で公開してください。

### 4. 開く

`https://hermes.example.com/talaria/` を開きます。初回は Hermes のログインページに移動し、ログイン後に戻ってきます。Hermes の Webapp は引き続き `https://hermes.example.com/` にあり、Talaria の左下にあるボットの切り替えメニューからリンクで移動できます。

更新するには、クローンで `git pull` を実行し、ページを再読み込みしてください。

### うまく動かないとき

| 症状 | 確認すること |
|---|---|
| `/talaria/` が真っ白になるか 404 を返す | 手順 1 と 3。静的ファイルのある `site/` 全体を `/talaria/` で配信し、`app.js` のコンテンツタイプを JavaScript にしてください。 |
| ログイン画面が出ない、または何度も戻ってくる | 手順 2。ログインプロバイダを確認し、ブラウザで開くアドレスから `/talaria/` を除いたものを、ポート番号も含めて `webapp.public_url` に設定します。変更後はゲートウェイを再起動してください。 |
| 「Hermes に接続できません」と表示される、または旧版でチャット一覧に 404 が出る | [手順 3](#hermes-connection)。`webapp.enabled` が true で、プロキシが `/api/` をゲートウェイに転送していることを確認します。同じアドレスで `/api/health` を確認してから「**再試行**」を押してください。 |
| チャット一覧は表示されるが、返信がリアルタイムで届かない | [手順 3](#hermes-connection)。プロキシが `/api/ws` で WebSocket へのアップグレードを許可しているか確認します。 |

解決しない場合は「**設定 → 一般 → このアプリについて**」から[不具合報告フォーム](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml)を開くと、Talaria のバージョンが自動で入力されます。

### 例：tailscale serve の後ろに置いた Caddy

**TL;DR**：Caddy はループバックで待ち受けて `/talaria/` の振り分けを行い、`tailscale serve` が tailnet 内で HTTPS を提供します。コマンド 4 つと小さなファイル 1 つです。

Talaria を実際に使っている構成です。Hermes を Mac に直接インストールし、Caddy は Homebrew で入れ、ブラウザは同じ tailnet の別のデバイスにあります。`<machine>.<tailnet>.ts.net` はそのマシンの tailnet 名（`tailscale status` で確認できます）に、`8446` は `tailscale serve status` にまだ出ていない任意の HTTPS ポートに、`9130` は空いている任意のローカルポートに置き換えてください。

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Caddyfile（Homebrew では `/opt/homebrew/etc/Caddyfile`、多くの Linux システムでは `/etc/caddy/Caddyfile`）：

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

あとは tailnet 内の任意のデバイスで `https://<machine>.<tailnet>.ts.net:8446/talaria/` を開きます。`tailscale serve` は（`tailscale funnel` と違って）tailnet の外には公開せず、証明書は Tailscale が用意します。Caddy はループバックでしか待ち受けないので、ここでは Caddy 自身の証明書は不要です。

元に戻すには、`tailscale serve --https=8446 off` を実行し、Caddyfile からこのブロックを削除します。

### 自分の Hermes に設定させる

**TL;DR**：これを自分の Hermes とのチャットに貼り付けてください。環境を確認し、3 つの方法のうち合うものを勧め、何かを変更する前にあなたの返事を待ちます。プロンプトは英語ですが、どの言語でチャットしていても使えます。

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

### 新しいチャットの開始フォルダ

新しいチャットと、開いたときの「ファイル」タブは、プロファイルの `config.yaml` にある `terminal.cwd` で設定したフォルダから始まります。このファイルは、デフォルトのプロファイルでは `~/.hermes/config.yaml`、それ以外のプロファイルでは `~/.hermes/profiles/<name>/config.yaml` です。`cwd: /Users/you/hermes` のように存在するフルパスを設定し、ゲートウェイを再起動してください。

`cwd: .` の場合や設定がない場合、デフォルトのプロファイルはホームフォルダから、ほかのプロファイルはそれぞれのプロファイルフォルダから始まります。既存のチャットは元のフォルダのままです。

「ファイル」タブは、このブラウザで最後に表示したフォルダを再び開きます。デフォルトのフォルダが変わった場合は、新しいデフォルトから始まります。

## ホスト上で行うこと

- ブラウザ内で動作します。Hermes のプラグインではありません。Hermes には何もインストールされず、エージェントにツール、フック、ミドルウェアが追加されることはなく、Hermes のプロセス内では何も実行されません。
- 通信先は読み込み元のアドレスだけです。ゲートウェイ自身の REST ルートとソケットを使い、あなたとしてログインした状態で通信します。ほかのサイトから何かを読み込むことはなく、テレメトリも送信しません。例外は、自分で指定したフォントだけです。設定で「Google Fonts からフォントを読み込む」をオンにしている間（初期状態はオフ）、ページを開くたびにブラウザがそのフォントのスタイルシートとフォントファイルを Google からダウンロードします。
- 添付ファイル、プレビュー、ファイルタブ、プライベート受信箱のファイルアクセスは Hermes が管理します。ブラウザはペアリングキーを IndexedDB に保存し、受信箱の内容を端末上で復号します。
- Hermes ホストでシェルを開くのは、「ファイル」タブでターミナルを開いたときだけです。Webapp 自身のターミナル用ソケットを通します。シェルは Hermes を動かしているユーザーとして、その権限で動きます。ターミナルを閉じるとシェルは終了します。ウィンドウのなくなったシェル（再読み込みや接続切れ）は 15 分後に Hermes が終了します。
- いくつかの設定（テーマ、文字サイズ、フォント、最後に開いたチャットとタブ、フォーカスモード、「ファイル」タブのフォルダ、通知）をこのブラウザのローカルストレージに保存します。ログイン状態は Hermes が管理します。
- エージェントのコマンドに `sudo` が必要なときは、Talaria がそのコマンドを表示してホストのパスワードを尋ねます。リクエストをスキップすることもできます。パスワードは Hermes サーバーにだけ送られ、再起動するまで保持されます。Talaria は保存しません。確認なしで `sudo` を使わせるには、Hermes ホームの `.env`（`~/.hermes/.env`）に `SUDO_PASSWORD` を追加し、ゲートウェイを再起動してください。
- ブラウザ通知は、オンにするまでオフのままです。
- マイクを開くのは音声入力の間だけです。マイクのボタンを押し、ブラウザで許可したあとに限ります。録音は文字に起こすために Hermes へ送られ、ブラウザには残りません。

## ソースからビルド

Node.js 20 以降が必要です。ソースは `web/` にあり、リポジトリのルートにある `site/` がリバースプロキシの配信する内容です。

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` はコミット対象なので、変更のたびにビルドが必要です。`app.js` にはアプリ本体が入っています。React、全言語の文言、スタイルシート、highlight.js、そして「設定 → このアプリについて」に表示されるライセンス（Mermaid のものを含む）です。Mermaid は数 MB あり、ほとんどの返信には図がないため、図の種類ごとに分割した ES モジュールとして `mermaid/` に別にビルドし、返信に図があるときだけ `app.js` が読み込みます。Hermes ホストのターミナルを描く xterm.js も同じように、スタイルシートとともに `terminal/` にビルドし、ターミナルを開いたときだけ読み込みます。返信に初めて数式が出てきたときに、KaTeX と埋め込みフォントを `math/math.js` からまとめて読み込みます。

## 開発状況

Talaria ウェブ版は Android アプリに追従しています。同じ機能と、Hermes との通信に関する同じルールを移植しており、その内容は Android リポジトリの[機能メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)と [API メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)に記載されています。

## 謝辞

Talaria は kaishi00 による iOS クライアント [hermes-conduit](https://github.com/kaishi00/hermes-conduit) に着想を得ています。ただし別個のプロジェクトで、Hermes のネイティブ API をもとにゼロから作りました。hermes-conduit とコードは共有しておらず、Conduit のプラグインやプロトコルとの互換性もありません。名前は Hermes の翼のついたサンダルに由来します。[Hermes Agent](https://github.com/NousResearch/hermes-agent) は Nous Research によるものです。アイコンは [Phosphor Icons](https://phosphoricons.com) を使用しています。

## ライセンス

[hermes-conduit](https://github.com/kaishi00/hermes-conduit) と同じく [MIT](../LICENSE) ライセンスです。同梱しているサードパーティのパッケージはそれぞれのライセンスに従います。一覧は「設定 → このアプリについて → オープンソース ライセンス」で確認できます。
