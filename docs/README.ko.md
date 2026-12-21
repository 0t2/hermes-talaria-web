<div align="center">

<img src="images/icon.svg" width="72" height="72" alt="">

# Talaria 웹 버전

**브라우저 탭 속의 나의 Hermes Agent**

[Hermes Agent](https://github.com/NousResearch/hermes-agent)를 위한 웹 앱으로, Hermes 게이트웨이와 같은 주소에서 제공됩니다.<br>
정적 파일 몇 개가 전부이고 자체 서버는 없습니다. 이미 실행 중인 게이트웨이와 통신합니다.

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
  <img src="images/screenshots/group-dark.png" width="49%" alt="A group chat with three bots">
  <img src="images/screenshots/boards.png" width="49%" alt="A Kanban board">
</p>
<p align="center">
  <img src="images/screenshots/spending.png" width="49%" alt="A reply with a formula and a tool call">
  <img src="images/screenshots/dark.png" width="49%" alt="A chat in the dark theme">
</p>

## 기능

### 채팅

- 답변이 Markdown, 생각 과정, 도구 호출과 함께 실시간으로 스트리밍됩니다. 답변을 중지할 수도 있고, 답변이 진행 중일 때 메시지를 보낼 수도 있습니다. 대기열에 넣기와 추가 지시 중에서 고르세요.
- 도구 호출을 승인하고(이번만, 이 채팅에서, 항상 허용 또는 거부), 에이전트의 질문에 답하고, 요청이 오면 키를 전달할 수 있습니다.
- 채팅에 `/env MY_API_KEY`를 입력하면 현재 프로필의 `.env` 양식이 열립니다. 값은 마스킹된 입력란에만 입력하거나 개인 수신함에서 선택하세요.
- 수신함 오른쪽 위에서 비공개를 선택하세요. Mac에서 [Talaria CLI](https://github.com/0t2/talaria-cli#install)로 오프라인 페어링하면 채팅을 거치지 않고 암호화된 텍스트와 파일을 받을 수 있습니다.
- 구문 강조가 적용된 코드 블록, 수식(KaTeX), 에이전트가 가리킨 파일을 답변 안에서 미리 볼 수 있습니다. Mermaid 다이어그램은 답변이 끝나면 그림으로 그려집니다.
- 끌어다 놓거나 붙여 넣어 사진과 파일 주고받기, 슬래시 명령, 반응, 원하는 답변에서 분기, 사용량 확인과 컨텍스트 압축.
- 마이크로 메시지를 음성 입력하고 답변을 소리 내어 읽게 할 수 있습니다. 음성 인식과 음성 합성은 Hermes 자체의 것을 씁니다. 봇의 제공자가 실시간으로 보낼 수 있으면 말하는 동안 글자가 나타납니다.
- 채팅마다 모델, 추론 수준, 속도를 고를 수 있습니다.
- 채팅 목록에서 답변 중인 채팅, 내 응답을 기다리는 채팅, 읽지 않은 채팅을 한눈에 볼 수 있습니다. 채팅은 검색할 수 있고, 고정, 이름 변경, 보관이 가능하며 프로젝트별로 묶입니다.
- 프로젝트나 Hermes 호스트의 아무 폴더에서 채팅을 시작할 수 있습니다.

### 봇과 그룹

- Hermes 프로필 하나하나가 각자의 채팅, 모델, 기능을 가진 봇입니다.
- 그룹 채팅: Hermes가 직접 운영하는, 봇 2~6개가 함께하는 방입니다. 모두에게 말하거나 `@name`으로 한 봇만 부를 수 있습니다.
- 집중 모드: 한 번에 봇 하나나 방 하나만 보여 주고, 나머지는 클릭 한 번으로 열 수 있습니다.

### 나의 Hermes 호스트

- Hermes가 실행 중인 컴퓨터의 파일을 탐색, 미리 보기, 편집, 업로드, 다운로드할 수 있습니다. 파일 탭과 채팅에서 오디오와 동영상은 페이지 안에서 재생되고, PDF는 브라우저 자체 뷰어로 열립니다.
- 그 컴퓨터의 터미널. 파일 탭에서 보고 있는 폴더로 엽니다. `top`, `vim`, `less` 같은 전체 화면 프로그램도 동작합니다. 닫으면 셸이 끝납니다.
- 예약 작업: 만들기, 편집, 일시 중지, 실행. 실행 보고서는 메일처럼 읽을 수 있는 수신함에 모입니다.
- 칸반 보드: 작업, 담당자, 댓글, 작업을 맡은 워커.
- 봇 화면(Hermes가 봇을 위해 실행하는 데스크톱): 보기, 시작과 중지, 제어권 가져오기.
- 프로필별 스킬, 스킬 허브, 도구, MCP 서버, 제공업체, 모델, 그리고 새 봇 만들기.
- 게이트웨이 상태, 최근 며칠간의 사용량, Hermes에 설치된 플러그인.

### 브라우저에서

- WCAG AA 명암비 기준을 충족하는 라이트 테마와 다크 테마, 또는 시스템 설정에 맞춤.
- 탭이 백그라운드에 있을 때 답변이 끝나거나, 응답이 필요한 일이 생기거나, 예약 작업의 결과가 도착하면 브라우저 알림을 보냅니다. 수신함에서 모든 봇의 요청, 읽지 않은 채팅과 보고서를 확인하세요. 봇별로 필터링하거나 필터에 맞는 채팅과 보고서를 모두 읽음으로 표시할 수 있습니다.
- 키보드 단축키: ⌘K(Ctrl+K)로 채팅 검색, ⇧⌘O(Ctrl+Shift+O)로 새 채팅.
- 넓은 화면은 물론 휴대폰에 맞춘 레이아웃.
- Android 앱과 같은 10개 언어를 지원합니다: English, 繁體中文, 简体中文, 日本語, 한국어, Español, Português, Français, Deutsch, Italiano. 브라우저의 언어 설정을 따르거나, 설정에서 고른 언어를 사용합니다.

## 설치

**TL;DR**: 이 저장소를 클론하고, 브라우저에서 열 주소를 Hermes에 알려 준 다음, 게이트웨이 앞의 리버스 프록시가 `site/`를 `/talaria/` 아래에서 제공하게 하면 됩니다. 아니면 [아래 프롬프트](#hermes에게-설정-맡기기)를 사용 중인 Hermes에 건네세요. 환경을 살펴보고 세 가지 방법 중 어느 것이 맞는지 제안합니다.

| | TL;DR | 이럴 때 선택하세요 |
|---|---|---|
| **내 도메인** | 인증서를 갖춘 nginx 또는 Caddy. [3단계](#3-리버스-프록시-설정하기)를 따르세요. | 이 호스트에서 이미 HTTPS 프록시를 운영하고 있거나, VPN 없이 Hermes에 접속하고 싶을 때. |
| **[Tailscale](#예시-tailscale-serve-뒤의-caddy)** | 루프백에서 수신하는 Caddy와, HTTPS를 위한 `tailscale serve` 한 줄. 관리할 인증서도, 열어야 할 포트도 없습니다. | Hermes 호스트가 tailnet에 있고 내 기기에서만 열 때. |
| **컴퓨터 한 대** | `http://talaria.localhost:8080` 같은 이름을 쓰고 HTTPS는 쓰지 않습니다. | Hermes가 실행 중인 컴퓨터에서 시험해 보고 싶을 때. |

Talaria는 `site/` 폴더입니다. `index.html`, `app.js`, 개인 수신함을 열 때만 내려받는 `inbox/`, 수식이 처음 나올 때 내려받는 `math/`, 답변에 다이어그램이 있을 때만 브라우저가 내려받는 `mermaid/`, 그리고 터미널을 열 때만 내려받는 `terminal/`이 들어 있습니다. 리버스 프록시가 이 폴더를 `/talaria/` 아래에서 제공하고, WebSocket을 포함한 나머지 요청은 모두 Hermes 게이트웨이로 넘깁니다. 그러면 브라우저에는 Talaria와 Hermes가 한 주소로 보이므로 Hermes의 로그인이 둘 다에 적용됩니다.

필요한 것:

- Talaria는 Hermes 0.23.6과 1.0.0을 지원하며 두 버전에서 모두 테스트합니다. `hermes config set webapp.enabled true`로 게이트웨이의 Webapp을 활성화하세요. ‘중지’는 응답을 끝내고, 대기 중인 메시지는 이어서 전송됩니다(게이트웨이 대기열에서, 대기열이 없는 서버에서는 페이지에서).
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

<a name="hermes-connection"></a>

### 3. 리버스 프록시 설정하기

**nginx**

압축을 사용하면 첫 방문과 업데이트 후에 다운로드하는 JavaScript의 크기가 줄어듭니다.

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

다른 프록시도 같은 방식으로 설정하면 됩니다. `/talaria/`는 하위 폴더를 포함한 정적 파일 폴더이고, 나머지는 모두 WebSocket 업그레이드를 허용한 채 게이트웨이로 보냅니다. `.js` 파일은 `text/javascript` 같은 JavaScript `Content-Type`으로 제공하세요. nginx의 기본 `mime.types`와 Caddy는 그렇게 합니다. 다른 형식이면 브라우저가 모듈 스크립트를 실행하지 않습니다. 게이트웨이의 포트는 다른 컴퓨터에 열어 두지 마세요. 프록시만 접근할 수 있어야 합니다.

**Hermes를 Docker에서 실행하는 경우.** 컨테이너 안에서 `127.0.0.1`로 수신하는 게이트웨이에는 다른 컨테이너에서 접근할 수 없습니다. 프록시를 Hermes 컨테이너의 네트워크에서 실행하고(`--network container:<name>`, Compose에서는 `network_mode: "container:<name>"`), 프록시의 포트는 Hermes 컨테이너에서 게시하세요.

### 4. 열기

`https://hermes.example.com/talaria/`로 이동하세요. 처음 방문하면 Hermes의 로그인 페이지로 이동했다가 다시 돌아옵니다. Hermes Webapp은 그대로 `https://hermes.example.com/`에 있으며, Talaria 왼쪽 아래의 봇 전환 메뉴에 그곳으로 가는 링크가 있습니다.

업데이트하려면 클론에서 `git pull`을 실행하고 페이지를 새로고침하세요.

### 작동하지 않을 때

| 증상 | 확인할 사항 |
|---|---|
| `/talaria/`에 빈 화면이나 404 오류가 표시됨 | 1단계와 3단계. `/talaria/`에서 `site/` 폴더 전체를 제공하고 `app.js`의 콘텐츠 유형을 JavaScript로 설정하세요. |
| 로그인 화면이 나타나지 않거나 계속 반복됨 | 2단계. 로그인 제공자를 확인하고 브라우저에서 여는 주소에서 `/talaria/`를 빼고 포트 번호를 포함해 `webapp.public_url`에 설정하세요. 변경 후 게이트웨이를 다시 시작하세요. |
| “Hermes에 연결할 수 없습니다” 메시지가 나오거나 이전 버전에서 채팅 목록에 404가 표시됨 | [3단계](#hermes-connection). `webapp.enabled`가 true이고 프록시가 `/api/`를 게이트웨이로 전달하는지 확인하세요. 같은 주소에서 `/api/health`를 확인한 다음 **다시 시도**를 누르세요. |
| 채팅 목록은 보이지만 응답이 실시간으로 표시되지 않음 | [3단계](#hermes-connection). 프록시가 `/api/ws`에서 WebSocket 업그레이드를 허용하는지 확인하세요. |

문제가 계속되면 **설정 → 일반 → 정보**에서 [버그 신고 양식](https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml)을 여세요. Talaria 버전이 자동으로 입력됩니다.

### 예시: tailscale serve 뒤의 Caddy

**TL;DR**: Caddy는 루프백에서 수신하며 `/talaria/`를 나눠 처리하고, `tailscale serve`가 tailnet 안에서 HTTPS를 제공합니다. 명령 네 개와 작은 파일 하나면 됩니다.

Talaria를 실제로 쓰고 있는 구성입니다. Hermes는 Mac에 직접 설치하고, Caddy는 Homebrew로 설치하며, 브라우저는 같은 tailnet의 다른 기기에 있습니다. `<machine>.<tailnet>.ts.net`은 그 컴퓨터의 tailnet 이름(`tailscale status`에 표시됩니다)으로, `8446`은 `tailscale serve status`에 아직 없는 HTTPS 포트로, `9130`은 비어 있는 로컬 포트로 바꾸세요.

```sh
hermes config set webapp.enabled true
hermes config set webapp.public_url https://<machine>.<tailnet>.ts.net:8446
hermes gateway restart
```

Caddyfile(Homebrew에서는 `/opt/homebrew/etc/Caddyfile`, 대부분의 Linux 시스템에서는 `/etc/caddy/Caddyfile`):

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

그런 다음 tailnet의 아무 기기에서 `https://<machine>.<tailnet>.ts.net:8446/talaria/`를 여세요. `tailscale serve`는 (`tailscale funnel`과 달리) tailnet 안에만 머물며, 인증서는 Tailscale이 제공합니다. Caddy는 루프백에서만 수신하므로 여기서는 자체 인증서가 필요 없습니다.

되돌리려면 `tailscale serve --https=8446 off`를 실행하고 Caddyfile에서 이 블록을 지우세요.

### Hermes에게 설정 맡기기

**TL;DR**: 사용 중인 Hermes와의 채팅에 이것을 붙여 넣으세요. 환경을 확인하고, 세 가지 방법 중 맞는 것을 추천한 다음, 무엇이든 바꾸기 전에 답을 기다립니다. 프롬프트는 영어로 되어 있지만 어떤 언어로 채팅하든 작동합니다.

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

### 새 채팅이 시작되는 위치

새 채팅과, 처음 열 때의 파일 탭은 프로필의 `config.yaml`에 있는 `terminal.cwd`로 지정한 폴더에서 시작합니다. 기본 프로필은 `~/.hermes/config.yaml`, 다른 프로필은 `~/.hermes/profiles/<name>/config.yaml`입니다. `cwd: /Users/you/hermes`처럼 실제로 존재하는 전체 경로로 설정한 다음 게이트웨이를 재시작하세요.

`cwd: .`이거나 설정이 없으면 기본 프로필은 홈 폴더에서, 다른 프로필은 각자의 프로필 폴더에서 시작합니다. 기존 채팅은 원래 폴더를 그대로 유지합니다.

파일 탭은 이 브라우저에서 마지막으로 본 폴더를 다시 엽니다. 기본 폴더가 바뀌면 새 기본 폴더에서 시작합니다.

## 호스트에서 하는 일

- 브라우저에서 실행됩니다. Hermes 플러그인이 아닙니다. Hermes에 아무것도 설치하지 않고, 에이전트에 도구, 훅, 미들웨어가 추가되지 않으며, Hermes 프로세스 안에서는 아무것도 실행되지 않습니다.
- 자신을 불러온 주소하고만, 게이트웨이 자체의 REST 경로와 소켓을 통해 내 계정으로 통신합니다. 다른 사이트에서 아무것도 불러오지 않으며 원격 측정 데이터도 보내지 않습니다. 단 하나의 예외는 직접 지정한 글꼴입니다. 설정에서 ‘Google Fonts에서 글꼴 불러오기’를 켜 둔 동안(기본값은 꺼짐) 페이지를 열 때마다 브라우저가 그 글꼴의 스타일시트와 글꼴 파일을 Google에서 내려받습니다.
- 첨부 파일, 미리보기, 파일 탭과 개인 수신함의 파일 접근 권한은 Hermes가 관리합니다. 브라우저는 페어링 키를 IndexedDB에 저장하고 기기에서 수신함 내용을 복호화합니다.
- 파일 탭에서 터미널을 열 때만 Webapp 자체의 터미널 소켓을 통해 Hermes 호스트에 셸을 엽니다. 셸은 Hermes를 실행하는 사용자로, 그 사용자의 권한으로 실행됩니다. 터미널을 닫으면 셸이 끝나고, 창 없이 남은 셸(새로 고침, 연결 끊김)은 15분 뒤 Hermes가 끝냅니다.
- 이 브라우저의 로컬 저장소에 몇 가지 설정(테마, 글자 크기, 글꼴, 마지막 채팅과 탭, 집중 모드, 파일 탭의 폴더, 알림)을 보관합니다. 로그인은 Hermes가 관리합니다.
- 에이전트의 명령에 `sudo`가 필요하면 Talaria는 그 명령을 보여 주고 호스트의 비밀번호를 묻습니다. 요청을 건너뛸 수도 있습니다. 비밀번호는 Hermes 서버로만 전송되며 서버가 다시 시작될 때까지 보관됩니다. Talaria는 저장하지 않습니다. 묻지 않고 `sudo`를 사용하게 하려면 Hermes 홈의 `.env`(`~/.hermes/.env`)에 `SUDO_PASSWORD`를 추가하고 게이트웨이를 재시작하세요.
- 브라우저 알림은 직접 켜기 전까지 꺼져 있습니다.
- 마이크는 음성 입력하는 동안에만 엽니다. 마이크 버튼을 누르고 브라우저에서 허용한 뒤에만 그렇습니다. 녹음은 글자로 옮기도록 Hermes로 보내지며 브라우저에 남지 않습니다.

## 소스에서 빌드하기

Node.js 20 이상이 필요합니다. 소스는 `web/`에 있고, 저장소 루트의 `site/`가 리버스 프록시가 제공하는 파일입니다.

```sh
cd web
npm install
npm run build      # writes ../site/
npm test           # unit tests: bundles test/*.test.ts with esbuild and runs node --test
npm run typecheck
```

`site/`는 커밋되므로 모든 변경에는 빌드가 포함됩니다. `app.js`에는 앱이 들어 있습니다. React, 모든 언어, 스타일시트, highlight.js, 그리고 설정 → 정보에 표시되는 라이선스(Mermaid 것 포함)입니다. Mermaid는 몇 MB나 되고 대부분의 답변에는 다이어그램이 없어서, 다이어그램 종류별로 나눈 ES 모듈로 `mermaid/`에 따로 빌드하고, 답변에 다이어그램이 있을 때만 `app.js`가 불러옵니다. Hermes 호스트의 터미널을 그리는 xterm.js도 같은 방식으로 스타일시트와 함께 `terminal/`에 빌드하고, 터미널을 열 때만 불러옵니다. 답변에 수식이 처음 나오면 브라우저가 `math/math.js`에서 KaTeX와 내장 글꼴을 함께 불러옵니다.

## 현재 상태

Talaria 웹 버전은 Android 앱을 따라갑니다. 같은 기능과, Hermes와 통신하는 같은 규칙을 옮겨 오며, 이는 Android 저장소의 [기능 노트](https://github.com/0t2/hermes-talaria-android/tree/main/docs/features)와 [API 노트](https://github.com/0t2/hermes-talaria-android/tree/main/docs/api)에 설명되어 있습니다.

## 감사의 말

Talaria는 kaishi00이 만든 iOS 클라이언트 [hermes-conduit](https://github.com/kaishi00/hermes-conduit)에서 영감을 받았습니다. 다만 별개의 프로젝트로, Hermes 네이티브 API를 바탕으로 처음부터 새로 만들었습니다. hermes-conduit과 코드를 공유하지 않으며, Conduit의 플러그인이나 프로토콜과도 호환되지 않습니다. 이름은 Hermes의 날개 달린 샌들에서 따왔습니다. [Hermes Agent](https://github.com/NousResearch/hermes-agent)는 Nous Research가 만들었습니다. 아이콘은 [Phosphor Icons](https://phosphoricons.com)입니다.

## 라이선스

[hermes-conduit](https://github.com/kaishi00/hermes-conduit)과 마찬가지로 [MIT](../LICENSE) 라이선스입니다. 포함된 서드파티 패키지는 각자의 라이선스를 따르며, 설정 → 정보 → 오픈소스 라이선스에서 확인할 수 있습니다.
