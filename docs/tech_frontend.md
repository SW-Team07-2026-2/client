# Frontend — Architecture, Native Bridge & Feature Pipelines Technical Analysis

본 문서는 `frontend` 워크스페이스의 실행 코드, 빌드 설정 및 네이티브 Android 브리지 코드만을 분석하여 작성한 기술 명세이다.

---

## 1. 개요 및 시스템 경계

`frontend`는 단일 SvelteKit 코드베이스로 **반응형 웹(PC / Mobile)**과 **Capacitor 기반 Android 하이브리드 앱(`kr.co.indig.app`, 커스텀 스킴 `indig://`)**을 동시에 제공하는 클라이언트 애플리케이션이다.

- **이중 API 백엔드 경계 (`src/lib/config/api.ts`, `src/lib/auth/auth.svelte.ts`)**:
  - **Core Gateway API (`BASE_API_URL`)**: 인증/OAuth2, 회원/약관/배송지/알림, 카탈로그 검색/팔로우, 장바구니/주문/결제, 공연 대기열/예매/QR, 행동 메트릭 수집(`/api/members/me/metrics`).
  - **AI Server (`AI_API_URL`)**: `/api/recommender/*` 및 `/api/chatbot/*` 요청은 `APP_MODE === 'dev_ai'`일 때 `http://localhost:8000`으로, 그 외 모드에서는 `BASE_API_URL`로 라우팅된다.
- **외부 클라이언트 SDK 경계**: Toss Payments SDK v2(`https://js.tosspayments.com/v2/standard`), Daum/Kakao Postcode v2(`https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js`), Google Analytics 4(`gtag.js`, `G-2Q1YXF43W5`, 운영 도메인 한정).

---

## 2. 사용 기술 스택 및 빌드·CI/CD 파이프라인

### 2.1 핵심 의존성 및 도구 (`package.json`, `.npmrc`)

패키지 매니저는 `pnpm`(`engine-strict=true`, CI 기준 `pnpm 12` / `Node 24`)이며 `#lib` 및 `#lib/*` 서브패스 임포트를 `./src/lib/*`로 매핑한다.

| 영역 | 패키지 | 버전 (`package.json`) | 용도 |
|---|---|---|---|
| UI / 메타프레임워크 | `svelte`, `@sveltejs/kit`, `@sveltejs/adapter-auto` | `^5.57.1`, `^3.0.0`, `^8.0.0` | Svelte 5 Runes 컴포넌트 및 SvelteKit 3 라우팅 |
| 번들러 / 스타일 | `vite`, `@sveltejs/vite-plugin-svelte`, `tailwindcss`, `@tailwindcss/vite` | `^8.3.0`, `^7.2.0`, `^4.3.0`, `^4.3.0` | 빌드 파이프라인 및 Tailwind CSS v4 |
| 하이브리드 네이티브 | `@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`, `@capacitor/local-notifications` | `9.0.0-rc.1`, `9.0.1-dev-*`, `^9.0.0`, `^8.3.1` | Android WebView 호스팅, 백버튼, 햅틱, 로컬 알림 |
| 시각 효과 / 유틸 | `qrcode`, `border-beam`, `distortion-waves`, `react`, `react-dom` | `^1.5.4`, `^1.4.1`, `^0.1.0`, `^19.3.1` | 티켓 QR 캔버스 렌더링, React 19 브리지 셰이더/보더 효과 |
| 정적 검사 / 포매터 | `typescript`, `svelte-check`, `eslint`, `prettier` | `^6.0.3`, `^4.6.0`, `^10.4.1`, `^3.8.3` | 타입 검사(`strict: true`), Flat ESLint, Prettier |

### 2.2 빌드, 렌더링 및 Service Worker 설정

- **SvelteKit 3 통합 설정 (`vite.config.ts`, `src/env.ts`)**: 별도의 `svelte.config.*` 파일 없이 `vite.config.ts`에서 `sveltekit({ compilerOptions: { runes }, adapter: adapter() })`로 직접 구성한다. `node_modules`를 제외한 모든 프로젝트 파일에 `runes: true`를 강제하며, `src/env.ts`의 `defineEnvVars`로 `MODE`와 `PUBLIC_API_URL`을 정적 공개 환경 변수로 선언한다.
- **렌더링 모드**: `src/hooks.*` 및 라우트별 `ssr`/`csr`/`prerender` 내보내기가 없어 기본 SvelteKit 하이브리드 SSR + 클라이언트 하이드레이션으로 동작한다. 유일한 `+page.ts`인 `src/routes/test/+page.ts`는 `APP_MODE === 'prod'`일 때 `error(404, 'Not Found')`를 던진다.
- **Service Worker (`src/service-worker/index.ts`)**:
  - 캐시 이름 `indig-assets-${version}`에 `immutable` 청크와 `.mp3`를 제외한 `assets`(HTTP Range/206 스트리밍 보호를 위해 `static/audio/bgm.mp3` 제외)를 프리캐시한다.
  - 비-`GET`, `range` 헤더 포함 요청, 교차 출처, `/api/*`, `/oauth2/*`, 그리고 프리캐시 집합에 없는 HTML 문서 요청은 우회하며, 정적 에셋만 Cache-First로 응답한다.
  - `static/` 및 `src/app.html`에 Web App Manifest(`manifest.json` / `manifest.webmanifest`)는 존재하지 않는다.

### 2.3 Android Gradle 및 CI/CD (`.github/workflows/android-release.yml`)

- **Gradle 스펙 (`android/variables.gradle`, `android/build.gradle`, `android/app/build.gradle`)**:
  - Gradle `9.8.2`, AGP `9.4.1`, Java 21, `minSdkVersion = 26`, `compileSdkVersion = 37`, `targetSdkVersion = 37`
  - `applicationId = "kr.co.indig.app"`, `versionCode = 19`, `versionName = "1.9"`
  - 백그라운드 워커 라이브러리 `androidx.work:work-runtime:2.10.0` 포함
- **릴리스 워크플로 (`main` 푸시 / 수동 실행)**:
  - `pnpm install --frozen-lockfile` -> `pnpm exec cap sync android` -> Temurin JDK 21 설정 후 `ANDROID_KEYSTORE_BASE64` 시크릿이 있으면 `indigFixed` 서명 키스토어를 복원한다.
  - `./android/gradlew -p android assembleDebug`를 실행해 생성된 `app-debug.apk`를 커밋 메시지 기반 파일명으로 복사하고 GitHub Release(`apk-<run_number>-<sha>`, `--latest`)를 생성한다.

---

## 3. 하이브리드 모바일(Capacitor Android) 아키텍처

```mermaid
flowchart TD
    subgraph AndroidNative["Android Native Shell (kr.co.indig.app)"]
        MA["MainActivity.java (BridgeActivity)"]
        WV["Remote WebView (https://indig.co.kr)"]
        APW["AlertPollWorker.java (WorkManager 15m)"]
        AFL["AppFileLogger.java (Download/indig_log.txt)"]
        CM["CookieManager & SharedPreferences"]
        MA -->|"configureWebView / Intent / Back"| WV
        MA -->|"Schedule Periodic & Followup"| APW
        APW <-->|"Read / Refresh Cookies & XSRF"| CM
        WV <-->|"Sync Cookies on onPause"| CM
        MA -->|"Uncaught & Console Errors"| AFL
    end
    subgraph WebRuntime["SvelteKit Web Runtime"]
        TSBridge["isNativeApp / useNativeBackButton / haptic / appAlertPoller"]
        Gate["openInAppBanner (Mobile Browser Only)"]
    end
    WV <-->|"Capacitor Bridge + Query (?readAlertId)"| TSBridge
    APW -->|"GET /api/members/notifications & POST /api/auth/refresh"| Backend["api.indig.co.kr"]
```

### 3.1 원격 WebView 구성 및 매니페스트 (`capacitor.config.ts`, `AndroidManifest.xml`)

- **원격 호스팅 모델**: `capacitor.config.ts`가 `server.url: 'https://indig.co.kr'`, `cleartext: false`, `errorPath: 'index.html'`(`capacitor-web/index.html` 다크 오프라인 폴백 화면)을 가리킨다. `captureInput: false`(한글 IME 조합 보존), `webContentsDebuggingEnabled: false`, `allowNavigation`에 `indig.co.kr`, 카카오/다음 로그인·우편번호, 토스페이먼츠/카드사 등 13개 호스트 패턴을 허용한다.
- **매니페스트 및 딥링크**:
  - `MainActivity`는 `launchMode="singleTask"`, `screenOrientation="portrait"`이며, 커스텀 스킴 `indig://`와 `android:autoVerify="true"` 기반 App Links(`https://indig.co.kr`, `https://www.indig.co.kr`) 인텐트 필터를 선언한다.
  - 권한: `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `VIBRATE` 선언 및 `SCHEDULE_EXACT_ALARM`은 `tools:node="remove"`로 제거.
  - `<queries>`: 카카오/토스/페이코/네이버/카드사/통신사 인증 등 18개 URL 스킴과 21개 패키지 가시성을 선언한다.

### 3.2 네이티브 Java 계층 및 TS 분기

- **`MainActivity.java`**:
  - `EdgeToEdge` 활성화, 배경 `#070709`, `OVER_SCROLL_NEVER`(웹 Pull-to-Refresh 충돌 방지), 다중 창/줌 비활성화, 제3자 쿠키(`setAcceptThirdPartyCookies`) 허용.
  - 커스텀 `BridgeWebViewClient`: `http://`, `https://`, `javascript:`, `about:` URL은 `interceptNavigation`에서 `false`를 반환해 PG 결제 리다이렉트가 외부 브라우저로 이탈하지 않도록 WebView 내부에 유지한다. `indig://` 수신 시 `indig://` 단독 호출은 `null`을 반환해 현재 결제 화면을 보존하고, `indig://open?to=/path` 등은 `https://indig.co.kr/...`로 변환한다. `intent://`는 앱 실행 실패 시 `browser_fallback_url` 또는 Play Store로 폴백한다.
  - `onResume`에서 API 33+ 알림 권한을 1회 요청하고 `about:blank` 상태 복구를 수행하며, `onPause`에서 쿠키 플러시 및 백그라운드 기준선 스냅샷을 저장한다. `onStop` 시 15분 뒤 단발성 `OneTimeWorkRequest`(`indig_alert_followup_poll`)를 예약한다.
- **`AlertPollWorker.java`**: `CookieManager` 또는 `SharedPreferences("indig_alert_prefs")`에 백업된 쿠키로 `GET https://api.indig.co.kr/api/members/notifications?size=10`을 호출한다. `401` 수신 시 `GET /api/auth/me`에서 XSRF 토큰을 확보한 뒤 `POST /api/auth/refresh`로 세션을 갱신하고 `Set-Cookie`를 양쪽 저장소에 재기록한다. 신규 알림 최대 3건을 `indig_alerts` 채널로 발행하며 탭 시 `?readAlertId=<id>`가 포함된 URL로 `MainActivity`를 연다.
- **`AppFileLogger.java`**: 단일 스레드 `Executor`로 `Download/indig_log.txt`(API 29+ MediaStore, 2MB 로테이션)에 크래시 스택과 WebView HTTP/JS 콘솔 오류를 기록하며 `token|xsrf|xsrfToken|code|paymentKey|access_token|refresh_token` 쿼리 파라미터를 마스킹한다.
- **TypeScript 네이티브 분기**:
  - `isNativeApp.svelte.ts`: `Capacitor.isNativePlatform()` 기반 반응형 상태.
  - `useNativeBackButton.svelte.ts`: Android 하드웨어 뒤로가기 시 얕은 히스토리 오버레이(`alertDialogOpen`, `qrDialogOpen`, `postcodeModalOpen`, `mobileFilterOpen`, `mobileOverlay`, `botOpen`)를 우선 닫고, `/`, `/welcome`, `/artist`에서는 `App.exitApp()`을 호출한다.
  - `haptic.ts`: `@capacitor/haptics` 동적 임포트(웹은 `navigator.vibrate` 폴백).
  - `openInApp.svelte.ts`: 일반 Android 모바일 브라우저에만 배너를 노출해 `intent://open?to=...`로 앱 실행을 시도한다.
  - `appAlertPoller.svelte.ts`: 60초 주기로 웹에서는 `alertBadge.refresh()`만 수행하고, 네이티브 앱에서는 `@capacitor/local-notifications` 스케줄링 및 `?readAlertId=` 소비를 처리한다.

---

## 4. 라우팅 및 4계층 UI/레이아웃 아키텍처

```mermaid
flowchart TD
    RootLayout["src/routes/+layout.svelte (Splash, Dialog/Toast/QR Viewports, Analytics, Poller, Native Back)"]
    PublicRoutes["Public Routes: /, /welcome, /terms, /test"]
    UserLayout["src/routes/(user)/+layout.svelte (Auth Guard, URL Query Sync, Pull-to-Refresh)"]
    Shell["1_app_shell/AppShell.svelte (PcHeader | MbShellStage 3-Pane, ChatBot, AiGhostCursor, Overlay)"]
    Main["2_main_section/MainSection.svelte (Keep-Alive Orchestrator, H/V Slide, Swipe)"]
    Content["3_content_section/ContentSection.svelte (PcContentSection | MbContentSection, Filters, Detail Frames)"]
    Category["4_category/* (4-1_artist, 4-2_concert, 4-3_album, 4-4_merch, 4-5_mypage)"]
    Dedicated["dedicated/* (PayFlowStage, BookingPage Overlay, AlertPage, PaymentResultPage)"]

    RootLayout --> PublicRoutes
    RootLayout --> UserLayout
    UserLayout --> Shell
    Shell --> Main
    Main --> Content
    Main --> Dedicated
    Content --> Category
```

### 4.1 전체 라우트 인벤토리 및 렌더링 호이스팅 패턴 (`src/routes/**`)

- **공개 라우트**: `/` (`FirstDisplay`), `/welcome` (`?step=artists|terms`), `/terms` (`?code=`), `/test` (프로덕션 404), `+error.svelte` (404 시 토스트 알림 후 `/`로 `replaceState` 리다이렉트).
- **보호 그룹 `(user)`**:
  - 카탈로그 목록/상세: `/artist`, `/artist/[id]`, `/concert`, `/concert/[id]`, `/album`, `/album/[id]`, `/goods`, `/goods/[id]`
  - 마이페이지: `/mypage`, `/mypage/account`, `/mypage/collection`, `/mypage/order`, `/mypage/ticket`, `/mypage/address`
  - 커머스/예매/알림: `/alert`, `/cart`, `/checkout`, `/booking/seat/[id]`, `/booking/pay/[id]`, `/payments/success`, `/payments/fail`
- **호이스팅 구조**: `/payments/success`와 `/payments/fail`만 `MainSection`의 기본 `{@render children()}` 슬롯을 통해 `<PaymentResultPage>`를 렌더링하며, 그 외 `(user)` 하위 `+page.svelte` 파일들은 `<svelte:head><title>` 메타데이터 정의 역할만 담당하고 실제 UI는 `(user)/+layout.svelte` -> `AppShell` -> `MainSection`의 Keep-Alive 슬롯(`ContentSection`, `PayFlowStage`, `AlertPage`) 및 `AppShell` `overlay`(`BookingPage`)에서 마운트 상태를 유지한다.

### 4.2 계층별 역할 및 디바이스 분기 규약

- **폴더 구조 규약**: 각 레이어/도메인은 `logic/`(Svelte 5 Runes 상태 클래스 `.svelte.ts` 및 순수 TS 헬퍼), `design/`(표현 컴포넌트, 필요 시 `pc/`/`mobile/` 분리), `part/`(국소 서브 위젯)로 분리된다.
- **디바이스 분기 (`src/lib/common/logic/isMobile.svelte.ts`)**: 뷰포트 너비가 아닌 하드웨어/포인터 특성(`navigator.userAgentData`, UA 정규식, iPadOS 터치 판별, `(pointer: coarse) && (hover: none)`)으로 PC와 모바일을 구분한다.
- **`1_app_shell`**:
  - PC: 고정 글래스 `PcHeader`, `FdBgmPlayer`, `FdProfileButton` 드롭다운, 우측 하단 플로팅 모핑 `ChatBot`.
  - Mobile (`MbShellStage.svelte`): 좌(`ChatBot`)-중(`MbHeader` + 본문 + `MbNavScrubController` 드래그 스크러빙이 포함된 `MbNavigationBar`)-우(`AlertPanel`) 3개 패널을 WAAPI 트랙으로 구성하며, `[data-shell-anchor]` 위치를 측정해 단 두 개의 공유 액터(`Bot`, `BellIcon`)를 트랙과 동기화 이동시킨다.
- **`2_main_section`**: `artist`, `concert`, `album`, `goods` 4개 카탈로그 탭을 부팅 직후 즉시 Keep-Alive 마운트하고 `mypage`는 유휴 시(`idlePremount.ts`) 선마운트한다. 비활성 탭은 `display: none` + `inert` 처리되며, 탭 간 수평 슬라이드(`keepAliveSlide.ts`), 독립 라우트(`/cart`, `/checkout`, `/payments/*`) 간 수직 커튼 전환, 섹션/상세별 스크롤 메모리(`scrollMemory.svelte.ts`), 모바일 수평 스와이프(`mobileSwipe.ts`)를 제어한다.
- **`3_content_section`**: `ContentSectionController`가 탭별 검색어·공유 `feedMode`·`localStorage` 영속 필터를 관리하고, `DetailStageController`가 `closed -> expanding -> open -> closing -> closed` 상태 머신과 GPU 슬라이드(`detailTransition.ts`), 상세->상세 이탈 스냅샷 복제, PC 인-디테일 뒤로가기 스택(최대 20개)을 제어한다.
- **Shallow History & View Transitions**: `App.PageState` 6개 키(`botOpen`, `mobileOverlay`, `postcodeModalOpen`, `mobileFilterOpen`, `alertDialogOpen`, `qrDialogOpen`)로 브라우저/안드로이드 뒤로가기가 모달만 닫도록 제어하며, `document.startViewTransition`은 `/` 및 `/welcome` 경계 전환(`view-transition-name: indig-logo`)에만 선택적으로 사용한다.

---

## 5. 인증, 네트워킹 및 전역 상태 관리 파이프라인

### 5.1 인증 및 API 래퍼 (`src/lib/auth/auth.svelte.ts`, `src/lib/config/api.ts`)

- **`AuthStore` (`auth`)**:
  - 쿠키 기반 세션(`credentials: 'include'`)과 메모리 전용 `xsrfToken`(URL 쿼리 `?xsrfToken=`/`?xsrf=`, 응답 헤더 `X-XSRF-TOKEN`, 응답 JSON 바디, `document.cookie`에서 캡처)을 유지하며 `localStorage['indig_user']`에 사용자 스냅샷을 저장한다.
  - **`checkAuth(allowRefresh=true, force=false)`**: `checkAuthPromise` 싱글플라이트 및 15초(`AUTH_VERIFIED_TTL_MS`) 검증 캐시 TTL을 적용해 `GET /api/auth/me`를 호출한다. 401 응답 시 세션 힌트가 있으면 싱글플라이트 `refresh()`(`POST /api/auth/refresh`)를 1회 실행하며, 503 장애 시 기존 검증 세션을 유지한다.
  - **`api<T>(path, init)`**: `/api/recommender*` 및 `/api/chatbot*` 경로는 `aiApiBaseUrl`로, 나머지는 `apiBaseUrl`로 라우팅한다. 변이 메서드(`POST/PUT/PATCH/DELETE`)에 `X-XSRF-TOKEN`을 자동 주입하고, 401 시 `refresh()` 후 1회 재시도, 403 `CSRF_*` 에러 시 `checkAuth(false, true)`로 토큰 재동기화 후 1회 재시도한다. 표준 응답 `{ isSuccess, code, message, result }`를 자동 언래핑한다.
- **라우트 가드**:
  - `/`: `auth.checkAuth()`와 `GET /api/auth/signup` 결과에 따라 `/artist` 또는 `/welcome`으로 분기하고, 비로그인 확정 시에만 WebGL2 `FirstBackground.svelte`를 동적 임포트한다.
  - `/welcome`: `sessionStorage['indig_signup_flow'] === '1'` 및 유효한 가입 세션 검증, 미선택 시 `?step=terms` 접근 차단.
  - `(user)/*`: `!auth.isVerified` 동안 렌더를 차단하고 검증 실패 시 `/`로 `replaceState` 리다이렉트한다.

### 5.2 전역 상태 스토어 및 행동 메트릭 파이프라인

- **주요 Svelte 5 Runes 싱글턴 스토어**: `auth`(인증), `catalogFeed`(피드 모드·검색어·디바운스·아티스트 스냅샷), `cartState`(옵션 ID별 장바구니 수량 맵), `bgm`(오디오 재생 상태), `alertBadge`(미읽음 알림 수), `detailOverlay`(상세 스테이지 상태 머신), `toast`(최대 4개 스택), `alertDialog`(FIFO 확인/경고 모달), `qrDialog`(입장 QR 모달), `isMobile`, `isNativeApp`.
- **행동 메트릭 및 분석 (`src/lib/common/logic/analytics.ts`, `useAnalytics.svelte.ts`)**:
  - 운영 호스트(`indig.co.kr`, `www.indig.co.kr`)에서만 활성화된다.
  - GA4(`G-2Q1YXF43W5`, 광고 개인화 비활성화, 이메일/장문 숫자 마스킹)와 함께, 클라이언트 생성 UUIDv7 `metricId`를 포함한 행동 이벤트(`DETAIL_VIEW`, `DWELL`, `PREVIEW_PLAY`, `SEARCH_CLICK`, `RECOMMEND_CLICK`, `SHARE`, `EXTERNAL_LINK_CLICK`)를 버퍼링(최대 200건)한다.
  - 20건 도달, 10초 주기, 또는 `visibilitychange(hidden)`/`pagehide` 시 최대 50건 배치로 `POST /api/members/me/metrics`(`keepalive: true`)에 플러시한다.

---

## 6. 도메인별 핵심 파이프라인

### 6.1 진입·스플래시·온보딩 (`dedicated/loading`, `dedicated/first`, `dedicated/welcome`)

- **스플래시 (`LoadingSplashController`)**: `/payments/*`, `/terms`, `/booking/*` 경로이거나 `window.__indigRootSplashDone` 이후에는 생략한다. `drawing`(SVG 스트로크/필 약 2480ms + 500ms + `window.load` 최대 1500ms) -> `MainSection`이 등록된 경우 4개 카테고리(`artist|concert|album|goods`)가 모두 `markCategoryInitialRendered`를 호출할 때까지 대기(최대 4000ms) -> `docking`(목표 로고 좌표로 800ms 모핑 이동) -> `fading`(180ms) 순으로 진행한다.
- **온보딩 (`/welcome`)**: 초기 아티스트 목록은 `GET /api/recommender/popular/artists`, 검색 시 `GET /api/catalog/artists?q=...`를 사용한다. 아티스트 선택 시 `GET /api/recommender/onboarding/similar?artistId=...&size=3&exclude=...`를 1회 호출해 유사 아티스트를 카드 직후 위치에 삽입하고 FLIP 애니메이션(`artistFlip.ts`)을 적용한다. 가입 완료 시 `POST /api/auth/signup` 호출 후 최소 1300ms `WelcomeFinishingOverlay`를 표시하고 `/artist`로 이동한다.

### 6.2 카탈로그·검색·프리페치·상세 (`common/catalog`, `4_category/_shared`)

- **엔드포인트 라우팅 (`resolveCatalogEndpoint`)**:
  - `feedMode === 'follow'` -> `/api/catalog/following/{artists|albums|goods}` 또는 `/api/concerts/following`
  - 검색어 없음 + `recommend` -> `/api/recommender/{tab}` (비로그인 시 `popular`)
  - 검색어 없음 + `popular` -> `/api/recommender/popular/{tab}`
  - 공연 날짜 범위 지정 -> `GET /api/concerts` (기본 `saleStatus=ON_SALE,SCHEDULED`)
  - 그 외 (`all` 또는 검색어 있음) -> `/api/catalog/search/*` 또는 `/api/concerts/search`
- **캐시 및 피드 컨트롤러**:
  - `catalogPageCache`는 사용자 스코프 키 기반 200개 LRU RAM 캐시(Fresh `60`초 / Stale `300`초 SWR, `degraded: true` 미캐싱)와 `inFlightCatalogPages` 단일 요청 중복 제거를 제공한다.
  - `CatalogFeedController`는 `$state.raw` 배열과 `requestToken` 경합 방어를 사용하며 `idle -> exiting-content(160ms) -> skeleton(min 180ms) -> exiting-skeleton(130ms) -> content` 5단계 전환을 제어한다(RAM 캐시 히트 또는 스플래시 중에는 스켈레톤 생략).
  - 다음 페이지(420ms 유휴 + 이미지 최대 8장 프리워밍) 및 형제 카테고리 3종(900ms 지연 후 500ms 간격 순차)을 유휴 프리페치한다.
- **상세 프리페치 및 앰비언트 글로우**:
  - `detailPrefetch.ts`는 호버 즉시, 터치 시 45ms 지연 후 `6px` 이상 스크롤 이동이 없을 때만 `apiPrefetchCache`(150 LRU, 60s/300s SWR)로 상세 API를 선조회하고 이미지를 디코딩(`decodedImageLru`, 128개)한다.
  - `imageColor.ts` / `detailTheme.ts` / `DetailAmbientGlow.svelte`는 24x24/32x32 오프스크린 캔버스에서 알파 가중 평균 RGB를 추출(`requestIdleCallback`당 2건 제한, CORS 실패 URL 캐싱)해 채도를 보정한 뒤 CSS `radial-gradient` 2개 오브로 렌더링한다(GPU `filter: blur()` 미사용).
  - 유사 추천 레일(`relatedItems.ts`)은 `/api/recommender/similar/{targetType}/{itemId}` 결과를 3분간 60-entry LRU에 캐싱한다.

### 6.3 AI 챗봇 및 클라이언트 UI 자동화 (`1_app_shell/part/chat_bot`)

- **스트리밍 및 장애 복구 (`chatStream.ts`, `chatBot.svelte.ts`)**:
  - `POST /api/chatbot/chat`은 JSON 바디 전송이 필요해 `EventSource` 대신 `fetch` + `ReadableStreamDefaultReader`로 SSE 라인을 파싱한다. `text_delta`는 rAF 페이서(`stepReveal`, 프레임당 1~3자 또는 백로그 14%)로 점진 출력한다.
  - 게이트웨이 파일 업로드(`POST /api/chatbot/chat/upload`)는 클라이언트에서 `GATEWAY_MAX_UPLOAD_BYTES = 1 MiB`를 선검사한다.
  - 네트워크/인증 장애 시 `[1000, 1000, 3000, 5000, 10000, 60000]`ms 백오프 재연결 및 `'sleepy'` 상태를 표시한다.
- **원격 UI 드라이버 (`aiUiDriver.svelte.ts`, `AiGhostCursor.svelte`)**:
  - `action === 'start_bgm' | 'stop_bgm'`은 즉시 `bgm.play()`/`bgm.pause()`로 연결된다.
  - `action === 'ui_sequence'`는 스프링(`k=210, c=24`) 가상 커서 `AiGhostCursor`와 입력 차단 오버레이(중단 버튼 / `Escape` 취소 가능)를 띄우고 `click`, `type`, `highlight`, `set_filter` 스텝을 실행한다. `[data-ai-target]` 및 동적 셀렉터(`card:`, `chip:`, `option:`) 탐색, 비활성 버튼 900ms 대기, 네이티브 input setter 타이핑, 캘린더/가격 슬라이더 조작을 지원한다.
  - `await_result=true` 시 실행 결과(`action_result`: `completed|aborted|failed`, `attempt` 1..3)를 `POST /api/chatbot/chat`으로 회신하여 봇 요약 또는 자동 재시도를 이어간다.

### 6.4 커머스·공연 예매·결제·마이페이지 (`dedicated/pay`, `dedicated/booking`, `4-5_mypage`)

- **장바구니/주문결제 (`PayFlowStage.svelte`, `CartPageController`, `CheckoutPageController`)**:
  - `PayFlowStage`는 `MainSection` 내 Keep-Alive로 유지되어 `/cart` <-> `/checkout` 간 수평 전환 시 요약 영역을 공유한다. 장바구니 선택 내역은 `sessionStorage['indig_pay_checkout_draft_v1']`에 저장된다.
  - 주문 생성(`POST /api/catalog/orders`) 후 반환된 `pgOrderId`와 금액으로 `TossPayments` 위젯 `requestPayment`를 호출하며, 모바일 네이티브 앱에서는 `card: { appScheme: 'indig://' }`를 전달한다. Daum Postcode v2는 다크 테마 모달과 스크롤바 폭 클리핑을 적용해 내장한다.
  - `cleanupTossPaymentOverlays()`는 라우트 이탈 및 BFCache `pageshow` 시 `document.body`에 남은 토스 오버레이 DOM을 정리한다.
- **공연 예매 및 좌석 캔버스 (`BookingPage.svelte`, `BookingPageController`, `SeatCanvasEngine`)**:
  - `/booking/seat/[id]`, `/booking/pay/[id]` 진입 시 `preloadBooking.ts`로 동적 로드되어 `AppShell`의 `overlay` 슬롯에 렌더링된다.
  - 단계: `loading` -> `queue`(`POST /api/concerts/{id}/queue`, 서버 `pollAfterMs` 최소 1000ms 기반 `queue/status` 폴링, `ADMITTED` 시 `X-Entry-Token` 획득) -> `seats`(`GET /api/concerts/{id}/seats`, `SeatCanvasEngine` HTML5 2D 캔버스 `Path2D`/`DOMMatrix` 회전 섹션 히트테스팅, `340ms` 카메라 줌·패닝·핀치줌, 좌석 선택 시 토스 SDK 백그라운드 프리로드, `POST /api/concerts/{id}/bookings` 홀드 생성 및 420초 카운트다운) -> `payment`.
  - 이탈 보호: `beforeNavigate`가 뒤로가기 이탈을 가로채 사용자 확인 후 pending 홀드 취소(`POST .../cancel`) 및 대기열 퇴장(`DELETE .../queue`)을 수행한다.
- **결제 승인 처리 (`PaymentResultController`)**: `/payments/success`에서 굿즈는 `POST /api/payments/confirm`, 티켓은 `POST /api/concerts/bookings/{id}/confirm`을 호출한다. `503`/`PG_PROCESSING`/`PAYMENT_PENDING` 시 재승인 요청 없이 3초 간격 최대 2분간 상태 조회 폴링을 수행하며, 티켓 카드 거절 등으로 `PENDING` 상태가 유지된 경우 `?resumeBookingId=` 재결제 경로를 제공한다.
- **마이페이지 및 입장 QR (`4-5_mypage`, `qrDialog.svelte.ts`)**:
  - 주문/예매/컬렉션/배송지(최대 10개, 로컬 순서 변경 지원)/계정(닉네임, 마케팅 동의, 탈퇴) 5개 파트로 구성된다.
  - `QrDialog`는 `GET /api/concerts/bookings/{id}/entry-qr`의 `serverTime`으로 클라이언트 시계 오차(`serverOffsetMs`)를 보정하고, `qrcode` 라이브러리로 `<canvas>`에 렌더링한 뒤 만료 10초 전(2초~20초 클램프) 자동 토큰 갱신을 수행한다(백그라운드 탭 전환 시 일시정지).

### 6.5 알림 및 글로벌 BGM (`dedicated/alert`, `bgmManager.svelte.ts`)

- **알림**: PC는 `/alert` Keep-Alive 페이지, 모바일은 `MbShellStage` 우측 패널을 사용하며 커서 페이지네이션과 단건/전체 읽음 처리를 동기화한다.
- **BGM (`BgmManager`)**: `/audio/bgm.mp3`(5MB+) 초기 다운로드 경합을 피하기 위해 `requestIdleCallback`(1400ms 타임아웃) 이후 재생을 시작한다. 자동재생 정책 차단 시 `.bgm-player-wrap`을 제외한 첫 사용자 제스처(캡처 단계 리스너)에서 복구하며, `audio.loop` + `ended` + `timeupdate(duration - 0.08s)` 삼중 루프 가드를 둔다.

---

## 7. 커스텀 비주얼·인터랙션 시스템

- **Fluid 2D Canvas 시스템 (`src/lib/common/design/fluid/`, `src/lib/common/type/fluid.ts`)**:
  - `FdDiv`, `FdButton`, `FdCheckButton`, `FdImage`, `FdInput`, `FdLine`, `FdSegmentedControl`, `FdSwitch`, `FdTitle`, `FdBgmPlayer` 10종 컴포넌트가 `FluidSetting` 및 다중 고조파 파형 함수 `computeFluidWave`를 기반으로 최대 360개 정점의 유기적 캔버스를 그린다.
  - 전역 싱글턴 `fluidCoordinator.ts`가 단일 `IntersectionObserver`(`rootMargin: 100px`)로 비활성 Keep-Alive 캔버스를 자동 일시정지하고, 단일 rAF 포인터 디스패처에서 `[data-fd-barrier]` 오클루전(예: 플로팅 `ChatBot` 뒤 요소의 포인터 팽창 차단)과 단일 DPR `matchMedia` 감시를 통합 관리한다.
- **React 19 브리지 (`src/lib/common/design/rainbow/`)**: `BorderBeam.svelte`(챗봇 열림 시 지연 로드, 별도 형제 React 루트 마운트로 Svelte 포커스/DOM 보존)와 `DistortionWave.svelte`(`captureWithBorders`)가 `react`/`react-dom` 19를 동적 브리지한다.
- **물리 기반 모션 및 유틸**:
  - `SmoothTab.svelte`: 감쇠 스프링(`SPRING_K = 420`, `SPRING_C = 38`, 프레임당 4서브스텝), `clip-path: inset(...)` 활성 필, 0.35 러버밴드 오버스크롤, `ResizeObserver` 높이 보간.
  - `HorizontalItemRail.svelte` (`horizontalRailMotion.ts`), `pullToRefresh.ts`(저항계수 `0.48`, `64px` 트리거 + 햅틱), `letterLimitMotion.ts`(최대 48자 낙하 물리), `scrollReveal.ts`(옵저버 풀링).
  - `markdown.ts`: 외부 의존성 없는 GFM + LaTeX 수식 HTML 렌더러(HTML 이스케이프 + 256 LRU 캐시).
  - `layout.css`: Tailwind v4 `@import 'tailwindcss'` + 고정 다크 토큰(`--bg: #070709`, `--glass-bg: #070709c4`, `--glass-filter: blur(14px) saturate(180%)`). 런타임 테마 스위처는 없다.

---

## 8. 설정 파라미터, 스토리지 키 및 구현상 특이사항

### 8.1 환경 변수 및 브라우저 스토리지 키

- **환경 변수 (`src/env.ts`, `src/lib/config/api.ts`, `pay.ts`)**: `MODE` (`'prod' | 'dev' | 'dev_ai'`), `PUBLIC_API_URL`, `VITE_TOSS_CLIENT_KEY`
- **주요 `localStorage` / `sessionStorage` 키**:
  - `localStorage['indig_user']`: 캐시된 사용자 스냅샷 JSON (로그아웃 시 레거시 `indig_xsrf`, `indig_token` 키 함께 삭제)
  - `localStorage['indig_bgm_enabled']`: `'1' | '0'` BGM 재생 설정
  - `localStorage['indig:catalog-filters:v1']`, `localStorage['indig:catalog-follow-sort:v1']`: 카테고리 필터 및 팔로우 정렬 상태
  - `localStorage['indig_app_last_seen_alert_id']`: 네이티브 포그라운드 알림 폴러 하이워터마크
  - `sessionStorage['indig_signup_flow']`, `sessionStorage['signup_agreements']`: 카카오 가입 온보딩 상태
  - `sessionStorage['indig_pay_checkout_draft_v1']`, `sessionStorage['indig_ticket_booking_payment_draft_v1']`: 주문/예매 결제 임시 상태
  - `sessionStorage['indig:open-in-app-dismissed:v1']`: 안드로이드 브라우저 앱 유도 배너 닫힘 상태

### 8.2 구현상 특이사항 및 제약

1. **Digital Asset Links 플레이스홀더 (`static/.well-known/assetlinks.json`)**: Android App Links 자동 검증 파일의 `sha256_cert_fingerprints` 배열이 실제 키스토어 지문 대신 `"REPLACE_WITH_YOUR_FIXED_KEYSTORE_SHA256_FINGERPRINT"` 문자열로 남아 있다.
2. **Prettier CSS 경로 불일치 (`prettier.config.js`)**: `tailwindStylesheet` 옵션이 `./src/routes/layout.css`로 지정되어 있으나 실제 전역 스타일시트 위치는 `src/lib/config/layout.css`이다.
3. **CI APK 빌드 타입 (`.github/workflows/android-release.yml`)**: 배포 워크플로가 `assembleRelease` 대신 `./android/gradlew -p android assembleDebug`로 디버그 변형 APK를 빌드하여 GitHub Release로 발행한다(단 `indigFixed` 서명 시크릿이 설정되면 `debug` 빌드에도 동일 키스토어가 적용된다).
4. **파일 업로드 크기 제한 차이**: AI 서버(`/api/chatbot/chat/upload`)는 `20 MiB`까지 허용하나, 프론트엔드 `chatStream.ts`는 게이트웨이 제한(`GATEWAY_MAX_UPLOAD_BYTES`)으로 `1 MiB`(`1024 * 1024`바이트)에서 업로드를 선차단한다.
5. **`indig_user` 저장소 내 `xsrfToken` 직렬화**: `AuthStore`는 `xsrfToken`을 전용 스토리지 키에 저장하지 않고 메모리에 유지하지만, `User` 인터페이스에 `xsrfToken` 필드가 포함되어 있어 `applyAuthMe`가 서버 응답 객체를 그대로 저장할 경우 `localStorage['indig_user']` JSON 내부에 포함될 수 있다.
6. **PWA 매니페스트 부재**: Service Worker(`src/service-worker/index.ts`)는 구현되어 있으나, 웹 매니페스트(`manifest.webmanifest`)는 존재하지 않는다.
