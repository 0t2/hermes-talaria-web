<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria ウェブ版

**あなたの Hermes Agent を、ブラウザのタブで**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) 向けのウェブアプリです。Hermes のゲートウェイと同じアドレスで配信します。<br>
静的ファイルが 2 つあるだけで、専用のサーバーはありません。すでに動かしているゲートウェイと通信します。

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
  <img src="images/screenshots/group.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## 機能

### チャット

- 返信は Markdown、思考過程、ツール呼び出しとともにストリーミング表示されます。返信を止めることも、返信中にメッセージを送ることもできます。送り方は、後で送信と追加の指示から選べます。
- ツール呼び出しを承認（今回のみ、このチャットで、常に許可、または拒否）し、エージェントからの質問に答え、求められたときはキーを渡せます。Talaria が管理者パスワードを尋ねることはありません。エージェントがパスワードを求めたときは、そのコマンドを表示するので、ご自身でターミナルで実行するか、スキップしてください。
- シンタックスハイライト付きのコードブロック、数式（KaTeX）、エージェントが示したファイルを返信内でプレビュー。Mermaid 図はソースのまま表示されます。
- 画像とファイルの双方向のやり取り（ドロップまたは貼り付け）。スラッシュコマンド、リアクション、任意の返信からの分岐、使用量の確認とコンテキストの圧縮。
- チャットごとにモデル、思考レベル、速度を選べます。
- チャット一覧には、返信中、対応待ち、未読のチャットが表示されます。チャットは検索でき、固定、名前の変更、アーカイブ、プロジェクトごとのグループ分けができます。
- プロジェクト、または Hermes ホスト上の任意のフォルダでチャットを始められます。

### ボットとグループ

- Hermes のプロファイルはそれぞれがひとつのボット。チャット、モデル、機能をボットごとに持ちます。
- グループチャット：Hermes 自身が運営する、2〜6 体のボットが参加するルーム。全員に話しかけることも、`@名前` でひとりを指名することもできます。
- フォーカスモード：一度にひとつのボットまたはルームだけを表示し、ほかの機能にはワンクリックで移動できます。

### Hermes ホスト

- Hermes が動いているコンピューター上のファイルを閲覧、プレビュー、編集、アップロード、ダウンロード。
- 定期タスク：作成、編集、一時停止、実行。レポートは受信箱に集まり、メールのように読めます。
- カンバンボード：タスク、担当者、コメント、作業中のワーカー。
- プロファイルごとのスキル、スキルハブ、ツール、MCP サーバー、プロバイダ、モデル、そして新しいボットの作成。
- ゲートウェイの状態、最近数日間の使用量、Hermes にインストールされているプラグイン。

### ブラウザ

- WCAG AA のコントラストを満たすライトテーマとダークテーマ。システムの設定に合わせることもできます。
- タブがバックグラウンドにあるとき、返信が終わったり、回答が必要になったり、定期ジョブの結果が届いたりすると、ブラウザ通知でお知らせします。「ジョブ」タブとブラウザのタブのタイトルには、未読の結果の件数が表示されます。
- キーボードショートカット：⌘K（Ctrl+K）でチャットを検索、⇧⌘O（Ctrl+Shift+O）で新しいチャット。
- ワイドスクリーンだけでなく、スマートフォン向けのレイアウトにも対応。
- Android アプリと同じ 10 言語に対応：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch、Italiano。ブラウザの言語に従うほか、設定で選ぶこともできます。

## インストール

Talaria は `site/index.html` と `site/app.js` の 2 つのファイルです。リバースプロキシがこれらを `/talaria/` 以下で配信し、それ以外のリクエストは WebSocket も含めてすべて Hermes のゲートウェイに渡します。ブラウザからは Talaria と Hermes が同じアドレスに見えるので、Hermes のログインが両方に有効になります。

必要なもの：

- Hermes 0.23.6 以降。ゲートウェイが Webapp を提供するようにしておきます：`hermes config set webapp.enabled true`。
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

### 3. リバースプロキシを設定する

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

ほかのプロキシでも同じです。`/talaria/` は静的ファイルのフォルダで、それ以外はすべて WebSocket のアップグレードを許可したうえでゲートウェイに渡します。ゲートウェイのポートはほかのマシンに公開せず、プロキシだけが接続できるようにしてください。

**Hermes を Docker で動かしている場合。** コンテナ内の `127.0.0.1` で待ち受けているゲートウェイには、別のコンテナから接続できません。プロキシを Hermes コンテナのネットワーク内で動かし（`--network container:<name>`、Compose では `network_mode: "container:<name>"`）、プロキシのポートは Hermes コンテナ側で公開してください。

### 4. 開く

`https://hermes.example.com/talaria/` を開きます。初回は Hermes のログインページに移動し、ログイン後に戻ってきます。Hermes の Webapp は引き続き `https://hermes.example.com/` にあり、Talaria の左下にあるボットの切り替えメニューからリンクで移動できます。

更新するには、クローンで `git pull` を実行し、ページを再読み込みしてください。

### 新しいチャットの開始フォルダ

新しいチャットと、開いたときの「ファイル」タブは、プロファイルの `config.yaml` にある `terminal.cwd` で設定したフォルダから始まります。このファイルは、デフォルトのプロファイルでは `~/.hermes/config.yaml`、それ以外のプロファイルでは `~/.hermes/profiles/<name>/config.yaml` です。`cwd: /Users/you/hermes` のように存在するフルパスを設定し、ゲートウェイを再起動してください。

`cwd: .` の場合や設定がない場合、デフォルトのプロファイルはホームフォルダから、ほかのプロファイルはそれぞれのプロファイルフォルダから始まります。既存のチャットは元のフォルダのままです。

「ファイル」タブは、このブラウザで最後に表示したフォルダを再び開きます。デフォルトのフォルダが変わった場合は、新しいデフォルトから始まります。

## ホスト上で行うこと

- ブラウザ内で動作します。Hermes のプラグインではありません。Hermes には何もインストールされず、エージェントにツール、フック、ミドルウェアが追加されることはなく、Hermes のプロセス内では何も実行されません。
- 通信先は読み込み元のアドレスだけです。ゲートウェイ自身の REST ルートとソケットを使い、あなたとしてログインした状態で通信します。ほかのサイトから何かを読み込むことはなく、テレメトリも送信しません。
- Hermes ホスト上のファイルを読み書きするのは、「ファイル」タブを使うときかファイルを添付するときだけです。その際はゲートウェイのファイルルートを通し、アクセスできる範囲はそのルートが決めます。
- いくつかの設定（テーマ、最後に開いたチャットとタブ、フォーカスモード、「ファイル」タブのフォルダ、通知）をこのブラウザのローカルストレージに保存します。ログイン状態は Hermes が管理します。
- 管理者パスワードを尋ねることはありません。エージェントがコマンドの実行にパスワードを必要とするときは、Talaria がそのコマンドを表示し、リクエストをスキップできるようにします。実行したい場合はご自身で実行してください。エージェントが自分で `sudo` を使えるようにするには、代わりにパスワードを Hermes に渡します。Hermes ホームの `.env`（`~/.hermes/.env`）に `SUDO_PASSWORD` を追加し、ゲートウェイを再起動してください。以降 Hermes は確認なしでそれを使い、パスワードがブラウザを経由することはありません。
- ブラウザ通知は、オンにするまでオフのままです。

## ソースからビルド

Node.js 20 以降が必要です。ソースは `web/` にあり、リポジトリのルートにある `site/` がリバースプロキシの配信する内容です。

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/` はコミット対象なので、変更のたびにビルドが必要です。`app.js` にすべてが入っています。React、全言語の文言、スタイルシート、KaTeX とそのフォント、highlight.js、そして「設定 → このアプリについて」に表示される同梱パッケージのライセンスです。

## 開発状況

Talaria ウェブ版は Android アプリに追従しています。同じ機能と、Hermes との通信に関する同じルールを移植しており、その内容は Android リポジトリの[機能メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)と [API メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)に記載されています。

## 謝辞

Talaria は kaishi00 による iOS クライアント [hermes-conduit](https://github.com/kaishi00/hermes-conduit) に着想を得て、Hermes のネイティブ API に沿ってゼロから実装したものです。名前は Hermes の翼のついたサンダルに由来します。[Hermes Agent](https://github.com/NousResearch/hermes-agent) は Nous Research によるものです。アイコンは [Phosphor Icons](https://phosphoricons.com) を使用しています。

## ライセンス

[hermes-conduit](https://github.com/kaishi00/hermes-conduit) と同じく [MIT](../LICENSE) ライセンスです。同梱しているサードパーティのパッケージはそれぞれのライセンスに従います。一覧は「設定 → このアプリについて → オープンソース ライセンス」で確認できます。
