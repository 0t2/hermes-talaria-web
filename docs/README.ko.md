<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 웹 버전

**브라우저 탭 속의 나의 Hermes Agent**

[Hermes Agent](https://github.com/NousResearch/hermes-agent)를 위한 웹 앱으로, Hermes 게이트웨이와 같은 주소에서 제공됩니다.<br>
정적 파일 두 개가 전부이고 자체 서버는 없습니다. 이미 실행 중인 게이트웨이와 통신합니다.

<a href="../README.md"><kbd>&nbsp;English&nbsp;</kbd></a>
<a href="README.zh-TW.md"><kbd>&nbsp;繁體中文&nbsp;</kbd></a>
<a href="README.zh-CN.md"><kbd>&nbsp;简体中文&nbsp;</kbd></a>
<a href="README.ja.md"><kbd>&nbsp;日本語&nbsp;</kbd></a>
<a href="README.ko.md"><kbd>&nbsp;<b>한국어</b>&nbsp;</kbd></a>
<a href="README.es.md"><kbd>&nbsp;Español&nbsp;</kbd></a>
<a href="README.pt-BR.md"><kbd>&nbsp;Português&nbsp;</kbd></a>
<a href="README.fr.md"><kbd>&nbsp;Français&nbsp;</kbd></a>
<a href="README.de.md"><kbd>&nbsp;Deutsch&nbsp;</kbd></a>
<a href="README.it.md"><kbd>&nbsp;Italiano&nbsp;</kbd></a>

[설치](#설치) · [변경 내역](../CHANGELOG.md) · [Talaria Android 버전](https://github.com/0t2/hermes-talaria-android)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

</div>

<br>

**한눈에 보기**

- [Talaria](https://github.com/0t2/hermes-talaria-android) Android 앱의 채팅, 봇, 그룹 채팅, 파일, 일정, 보드를 브라우저에서 그대로 사용하세요.
- Hermes 게이트웨이 옆에 놓이는 정적 페이지라 Hermes 자체의 로그인을 그대로 쓰고, 내 Hermes하고만 통신합니다.
- Hermes 플러그인이 아닙니다. Hermes에 아무것도 설치하지 않으며, 에이전트에 도구나 훅을 추가하지 않습니다.

> [!NOTE]
> Talaria는 비공식 클라이언트입니다. Nous Research가 만들거나 보증하거나 지원하는 앱이 아닙니다.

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

## 기능

### 채팅

- 답변이 Markdown, 생각 과정, 도구 호출과 함께 실시간으로 스트리밍됩니다. 답변을 중지할 수도 있고, 답변이 진행 중일 때 메시지를 보낼 수도 있습니다. 대기열에 넣기와 추가 지시 중에서 고르세요.
- 도구 호출을 승인하고(이번만, 이 채팅에서, 항상 허용 또는 거부), 에이전트의 질문에 답하고, 요청이 오면 키를 전달할 수 있습니다. Talaria는 관리자 비밀번호를 묻지 않습니다. 에이전트가 비밀번호를 원하면 해당 명령을 보여 주므로 터미널에서 직접 실행하거나 건너뛸 수 있습니다.
- 구문 강조가 적용된 코드 블록, 수식(KaTeX), 에이전트가 가리킨 파일을 답변 안에서 미리 볼 수 있습니다. Mermaid 다이어그램은 소스로 표시됩니다.
- 끌어다 놓거나 붙여 넣어 사진과 파일 주고받기, 슬래시 명령, 반응, 원하는 답변에서 분기, 사용량 확인과 컨텍스트 압축.
- 채팅마다 모델, 추론 수준, 속도를 고를 수 있습니다.
- 채팅 목록에서 답변 중인 채팅, 내 응답을 기다리는 채팅, 읽지 않은 채팅을 한눈에 볼 수 있습니다. 채팅은 검색할 수 있고, 고정, 이름 변경, 보관이 가능하며 프로젝트별로 묶입니다.
- 프로젝트나 Hermes 호스트의 아무 폴더에서 채팅을 시작할 수 있습니다.

### 봇과 그룹

- Hermes 프로필 하나하나가 각자의 채팅, 모델, 기능을 가진 봇입니다.
- 그룹 채팅: Hermes가 직접 운영하는, 봇 2~6개가 함께하는 방입니다. 모두에게 말하거나 `@name`으로 한 봇만 부를 수 있습니다.
- 집중 모드: 한 번에 봇 하나나 방 하나만 보여 주고, 나머지는 클릭 한 번으로 열 수 있습니다.

### 나의 Hermes 호스트

- Hermes가 실행 중인 컴퓨터의 파일을 탐색, 미리 보기, 편집, 업로드, 다운로드할 수 있습니다.
- 예약 작업: 만들기, 편집, 일시 중지, 실행. 실행 보고서는 메일처럼 읽을 수 있는 수신함에 모입니다.
- 칸반 보드: 작업, 담당자, 댓글, 작업을 맡은 워커.
- 프로필별 스킬, 스킬 허브, 도구, MCP 서버, 제공업체, 모델, 그리고 새 봇 만들기.
- 게이트웨이 상태, 최근 며칠간의 사용량, Hermes에 설치된 플러그인.

### 브라우저에서

- WCAG AA 명암비 기준을 충족하는 라이트 테마와 다크 테마, 또는 시스템 설정에 맞춤.
- 탭이 백그라운드에 있을 때 답변이 끝나거나, 응답이 필요한 일이 생기거나, 예약 작업의 결과가 도착하면 브라우저 알림을 보냅니다. 일정 탭과 브라우저 탭 제목에는 읽지 않은 결과의 수가 표시됩니다.
- 키보드 단축키: ⌘K(Ctrl+K)로 채팅 검색, ⇧⌘O(Ctrl+Shift+O)로 새 채팅.
- 넓은 화면은 물론 휴대폰에 맞춘 레이아웃.
- Android 앱과 같은 10개 언어를 지원합니다: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch, Italiano. 브라우저의 언어 설정을 따르거나, 설정에서 고른 언어를 사용합니다.

## 설치

Talaria는 `site/index.html`과 `site/app.js`, 파일 두 개입니다. 리버스 프록시가 이 파일들을 `/talaria/` 아래에서 제공하고, WebSocket을 포함한 나머지 요청은 모두 Hermes 게이트웨이로 넘깁니다. 그러면 브라우저에는 Talaria와 Hermes가 한 주소로 보이므로 Hermes의 로그인이 둘 다에 적용됩니다.

필요한 것:

- Hermes 0.23.6 이상. 게이트웨이가 Webapp을 제공하도록 켜 두어야 합니다: `hermes config set webapp.enabled true`.
- Hermes용 로그인 제공자. Talaria에는 자체 로그인이 없으며 Hermes의 로그인 페이지로 보냅니다. Hermes 문서의 [Authentication](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#authentication-gated-mode)을 참고하세요.
- Hermes 호스트나 그 옆에서 직접 운영하는 리버스 프록시(예: nginx, Caddy).

> [!IMPORTANT]
> Talaria는 더 이상 `hermes plugins install`로 설치하지 않으며, `hermes dashboard`로 시작한 대시보드에서도 더 이상 실행되지 않습니다. 이전 버전을 설치했다면 `hermes plugins remove talaria`로 제거하세요.

### 1. 파일 받기

```sh
git clone https://github.com/0t2/hermes-talaria-web.git
```

아래 예시는 클론이 `/srv/hermes-talaria-web`에 있다고 가정합니다. `site/`는 커밋되어 있으므로 빌드할 것이 없습니다.

### 2. Hermes에 공개 주소 알려 주기

브라우저에서 열 주소를 설정한 다음 게이트웨이를 재시작하세요.

```sh
hermes config set webapp.public_url https://hermes.example.com
hermes gateway restart
```

게이트웨이는 계속 `127.0.0.1:9120`(`webapp.host`와 `webapp.port`)에서 수신합니다. `webapp.public_url`은 로그인을 켜고, 로그인 후 어디로 돌아올지를 Hermes에 알려 줍니다.

이 주소로 `localhost`나 `127.0.0.1`은 쓸 수 없습니다. 둘 중 하나를 쓰면 Hermes가 브라우저 로그인을 꺼 두기 때문에 Talaria에서 로그인할 수 없습니다. 컴퓨터 한 대에서 전부 시험해 보려면 `http://talaria.localhost:8080` 같은 이름을 쓰세요. 브라우저가 이 이름을 같은 컴퓨터로 연결합니다.

### 3. 리버스 프록시 설정하기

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

다른 프록시도 같은 방식으로 설정하면 됩니다. `/talaria/`는 정적 파일 폴더이고, 나머지는 모두 WebSocket 업그레이드를 허용한 채 게이트웨이로 보냅니다. 게이트웨이의 포트는 다른 컴퓨터에 열어 두지 마세요. 프록시만 접근할 수 있어야 합니다.

**Hermes를 Docker에서 실행하는 경우.** 컨테이너 안에서 `127.0.0.1`로 수신하는 게이트웨이에는 다른 컨테이너에서 접근할 수 없습니다. 프록시를 Hermes 컨테이너의 네트워크에서 실행하고(`--network container:<name>`, Compose에서는 `network_mode: "container:<name>"`), 프록시의 포트는 Hermes 컨테이너에서 게시하세요.

### 4. 열기

`https://hermes.example.com/talaria/`로 이동하세요. 처음 방문하면 Hermes의 로그인 페이지로 이동했다가 다시 돌아옵니다. Hermes Webapp은 그대로 `https://hermes.example.com/`에 있으며, Talaria 왼쪽 아래의 봇 전환 메뉴에 그곳으로 가는 링크가 있습니다.

업데이트하려면 클론에서 `git pull`을 실행하고 페이지를 새로고침하세요.

### 새 채팅이 시작되는 위치

새 채팅과, 처음 열 때의 파일 탭은 프로필의 `config.yaml`에 있는 `terminal.cwd`로 지정한 폴더에서 시작합니다. 기본 프로필은 `~/.hermes/config.yaml`, 다른 프로필은 `~/.hermes/profiles/<name>/config.yaml`입니다. `cwd: /Users/you/hermes`처럼 실제로 존재하는 전체 경로로 설정한 다음 게이트웨이를 재시작하세요.

`cwd: .`이거나 설정이 없으면 기본 프로필은 홈 폴더에서, 다른 프로필은 각자의 프로필 폴더에서 시작합니다. 기존 채팅은 원래 폴더를 그대로 유지합니다.

파일 탭은 이 브라우저에서 마지막으로 본 폴더를 다시 엽니다. 기본 폴더가 바뀌면 새 기본 폴더에서 시작합니다.

## 호스트에서 하는 일

- 브라우저에서 실행됩니다. Hermes 플러그인이 아닙니다. Hermes에 아무것도 설치하지 않고, 에이전트에 도구, 훅, 미들웨어가 추가되지 않으며, Hermes 프로세스 안에서는 아무것도 실행되지 않습니다.
- 자신을 불러온 주소하고만, 게이트웨이 자체의 REST 경로와 소켓을 통해 내 계정으로 통신합니다. 다른 사이트에서 아무것도 불러오지 않으며 원격 측정 데이터도 보내지 않습니다.
- 파일 탭을 사용하거나 파일을 첨부할 때만 Hermes 호스트의 파일을 읽고 씁니다. 이때 게이트웨이의 파일 경로를 거치며, 접근할 수 있는 범위는 게이트웨이가 결정합니다.
- 이 브라우저의 로컬 저장소에 몇 가지 설정(테마, 마지막 채팅과 탭, 집중 모드, 파일 탭의 폴더, 알림)을 보관합니다. 로그인은 Hermes가 관리합니다.
- 관리자 비밀번호를 절대 묻지 않습니다. 에이전트가 명령 실행에 비밀번호가 필요하면 Talaria는 그 명령을 보여 주고 요청을 건너뛸 수 있게 합니다. 실행하고 싶다면 직접 실행하세요. 에이전트가 스스로 `sudo`를 사용하게 하려면 비밀번호를 Hermes에 맡기세요. Hermes 홈의 `.env`(`~/.hermes/.env`)에 `SUDO_PASSWORD`를 추가하고 게이트웨이를 재시작하면 됩니다. 그러면 Hermes가 묻지 않고 이 비밀번호를 사용하며, 비밀번호는 브라우저를 거치지 않습니다.
- 브라우저 알림은 직접 켜기 전까지 꺼져 있습니다.

## 소스에서 빌드하기

Node.js 20 이상이 필요합니다. 소스는 `web/`에 있고, 저장소 루트의 `site/`가 리버스 프록시가 제공하는 파일입니다.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/`는 커밋되므로 모든 변경에는 빌드가 포함됩니다. `app.js` 하나에 모든 것이 들어 있습니다. React, 모든 언어, 스타일시트, KaTeX와 그 글꼴, highlight.js, 그리고 설정 → 정보에 표시되는 포함 패키지들의 라이선스까지입니다.

## 현재 상태

Talaria 웹 버전은 Android 앱을 따라갑니다. 같은 기능과, Hermes와 통신하는 같은 규칙을 옮겨 오며, 이는 Android 저장소의 [기능 노트](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)와 [API 노트](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)에 설명되어 있습니다.

## 감사의 말

Talaria는 kaishi00이 만든 iOS 클라이언트 [hermes-conduit](https://github.com/kaishi00/hermes-conduit)에서 영감을 받아, Hermes 네이티브 API를 기준으로 처음부터 만든 앱입니다. 이름은 Hermes의 날개 달린 샌들에서 따왔습니다. [Hermes Agent](https://github.com/NousResearch/hermes-agent)는 Nous Research가 만들었습니다. 아이콘은 [Phosphor Icons](https://phosphoricons.com)입니다.

## 라이선스

[hermes-conduit](https://github.com/kaishi00/hermes-conduit)과 마찬가지로 [MIT](../LICENSE) 라이선스입니다. 포함된 서드파티 패키지는 각자의 라이선스를 따르며, 설정 → 정보 → 오픈소스 라이선스에서 확인할 수 있습니다.
