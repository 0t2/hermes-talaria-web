<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria ウェブ版

**あなたの Hermes Agent を、ダッシュボードのタブで**

[Hermes Agent](https://github.com/NousResearch/hermes-agent) に付属するダッシュボード向けのプラグインです。組み込みのチャットの隣に Talaria タブを追加します。<br>
追加のサーバーは不要。すでに動かしているダッシュボードの中で動作します。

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
- ダッシュボードのプラグインなので、ダッシュボードのログインをそのまま使い、通信先はあなた自身の Hermes だけです。
- エージェントにツールやフックを追加することはありません。

> [!NOTE]
> Talaria は非公式のクライアントです。Nous Research が開発、推奨、サポートしているものではありません。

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
- ゲートウェイの状態、最近数日間の使用量、ダッシュボードのプラグイン。

### ブラウザ

- WCAG AA のコントラストを満たすライトテーマとダークテーマ。システムの設定に合わせることもできます。
- タブがバックグラウンドにあるとき、返信が終わったり、回答が必要になったり、定期ジョブの結果が届いたりすると、ブラウザ通知でお知らせします。Hermes のゲートウェイがダッシュボードを提供している場合は、「ジョブ」タブとブラウザのタブのタイトルに未読の結果の件数も表示されます。`hermes dashboard` で起動したダッシュボードでは件数は表示されません。
- キーボードショートカット：⌘K（Ctrl+K）でチャットを検索、⇧⌘O（Ctrl+Shift+O）で新しいチャット。
- ワイドスクリーンだけでなく、スマートフォン向けのレイアウトにも対応。
- Android アプリと同じ 10 言語に対応：English、繁體中文、简体中文、日本語、한국어、Español、Português、Français、Deutsch、Italiano。ブラウザの言語に従うほか、設定で選ぶこともできます。

## インストール

Hermes 0.23.4 以降と、ログインできるダッシュボード（`hermes dashboard`）が必要です。

```sh
hermes plugins install 0t2/hermes-talaria-web --enable
```

その後、ダッシュボードのページを再読み込みすると、サイドバーの Chat の後に Talaria が表示されます。ダッシュボードの再起動は不要です。Hermes はこのプラグインがカタログ外のものであることを伝えたうえで、スキャンしてからインストールします。Hermes はプラグインを Git のチェックアウトとして保持するので、`hermes plugins check-updates` やダッシュボードの Plugins ページで新しいバージョンの公開を確認できます。更新するには `hermes plugins update talaria` を実行し、ページを再読み込みしてください。

### コピーしてインストール

Hermes ホストから GitHub にアクセスできない場合は、代わりにビルド済みのファイルをコピーします。

1. Hermes ホームの `plugins/talaria/` フォルダにプラグインをコピーします。`dashboard/` フォルダの構成はそのまま保ってください。Hermes ホームは `~/.hermes` で、`$HERMES_HOME` が設定されている場合はそちらです（Docker イメージでは `/opt/data`）。このリポジトリのクローンから次を実行します。

   ```sh
   dest="${HERMES_HOME:-$HOME/.hermes}/plugins/talaria"
   mkdir -p "$dest/dashboard"
   cp plugin.yaml __init__.py "$dest/"
   cp dashboard/manifest.json "$dest/dashboard/"
   rm -rf "$dest/dashboard/dist" && cp -R dashboard/dist "$dest/dashboard/"
   ```

2. 有効にします：ダッシュボードで Plugins を開いて talaria の Enable を押すか、`hermes plugins enable talaria` を実行します。
3. ダッシュボードのページを再読み込みすると、サイドバーの Chat の後に Talaria が表示されます。ダッシュボードの再起動は不要です。

更新するには、手順 1 をもう一度実行します。`dashboard/dist/` はまるごと置き換わります。`dist/index.js` は、`dist/app/` からアプリを、`dist/app/locales/` からあなたの言語の文言を読み込む小さなローダーです。チャンクの名前はビルドのたびに変わるため、古いものを残しておくとたまっていきます。

### 新しいチャットの開始フォルダ

新しいチャットと、開いたときの「ファイル」タブは、プロファイルの `config.yaml` にある `terminal.cwd` で設定したフォルダから始まります。このファイルは、デフォルトのプロファイルでは `~/.hermes/config.yaml`、それ以外のプロファイルでは `~/.hermes/profiles/<name>/config.yaml` です。`cwd: /Users/you/hermes` のように存在するフルパスを設定し、ダッシュボードを再起動してください。

ダッシュボードは設定を直接読み込むため、`hermes dashboard` をどのフォルダから起動したかは関係ありません。`cwd: .` の場合や設定がない場合、デフォルトのプロファイルはホームフォルダから、ほかのプロファイルはそれぞれのプロファイルフォルダから始まります。既存のチャットは元のフォルダのままです。

「ファイル」タブは、このブラウザで最後に表示したフォルダを再び開きます。デフォルトのフォルダが変わった場合は、新しいデフォルトから始まります。

## ホスト上で行うこと

- ブラウザ内、ダッシュボードのページの中で動作します。`__init__.py` は何も登録しません。エージェントにツール、フック、ミドルウェアが追加されることはなく、Hermes のプロセス内では何も実行されません。
- 通信先は読み込み元のダッシュボードだけです。ダッシュボード自身の REST ルートとゲートウェイのソケットを使い、あなたとしてログインした状態で通信します。ほかのサイトから何かを読み込むことはなく、テレメトリも送信しません。
- Hermes ホスト上のファイルを読み書きするのは、「ファイル」タブを使うときかファイルを添付するときだけです。その際はダッシュボードのファイルルートを通し、アクセスできる範囲はそのルートが決めます。
- いくつかの設定（テーマ、最後に開いたチャットとタブ、フォーカスモード、「ファイル」タブのフォルダ、通知）をこのブラウザのローカルストレージに保存します。ログイン状態はダッシュボードが管理します。
- 管理者パスワードを尋ねることはありません。エージェントがコマンドの実行にパスワードを必要とするときは、Talaria がそのコマンドを表示し、リクエストをスキップできるようにします。実行したい場合はご自身で実行してください。エージェントが自分で `sudo` を使えるようにするには、代わりにパスワードを Hermes に渡します。Hermes ホームの `.env`（`~/.hermes/.env`）に `SUDO_PASSWORD` を追加し、ダッシュボードを再起動してください。以降 Hermes は確認なしでそれを使い、パスワードがブラウザを経由することはありません。
- ブラウザ通知は、オンにするまでオフのままです。

`hermes plugins validate` に合格し、そのセキュリティスキャンでもプラグインは安全と判定されています。

## ソースからビルド

Node.js 20 以降が必要です。ソースは `web/` にあり、リポジトリのルートは Hermes がインストールするプラグインそのものです。

```sh
cd web
npm install
npm run build      # writes ../dashboard/dist/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`dashboard/dist/` はコミット対象なので、変更のたびにビルドが必要です。ビルドでは `dashboard/dist/licenses.json` も生成されます。これは「設定 → このアプリについて」に表示される、同梱パッケージのライセンス一覧です。`package.json` はルートではなく `web/` に置いているので、Hermes がプラグインをインストールするときに Node パッケージのインストールを提案することはありません。

## 開発状況

Talaria ウェブ版は Android アプリに追従しています。同じ機能と、Hermes との通信に関する同じルールを移植しており、その内容は Android リポジトリの[機能メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)と [API メモ](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)に記載されています。

## 謝辞

Talaria は kaishi00 による iOS クライアント [hermes-conduit](https://github.com/kaishi00/hermes-conduit) に着想を得て、Hermes のネイティブ API に沿ってゼロから実装したものです。名前は Hermes の翼のついたサンダルに由来します。[Hermes Agent](https://github.com/NousResearch/hermes-agent) は Nous Research によるものです。アイコンは [Phosphor Icons](https://phosphoricons.com) を使用しています。

## ライセンス

[hermes-conduit](https://github.com/kaishi00/hermes-conduit) と同じく [MIT](../LICENSE) ライセンスです。同梱しているサードパーティのパッケージはそれぞれのライセンスに従います。一覧はタブ内の「設定 → このアプリについて → オープンソース ライセンス」で確認できます。
