# INDIG Frontend 아키텍처 및 심화 기술 문서 (Technical Whitepaper)

> **기술 스택**: SvelteKit 3 · Svelte 5 (Runes) · TypeScript 6 · Tailwind CSS 4 · Vite 8 · Capacitor 9 (Android)  
> **핵심 설계 원칙**
> 1. **`logic/` (`.svelte.ts` / `.ts`)**: API 요청, 세션·인증, `localStorage`·`sessionStorage`·쿠키, 데이터 매핑, 상태 관리 전담
> 2. **`design/` (`.svelte`)**: `logic`에서 전달받은 데이터(props)와 콜백만 받아 **순수 렌더링만 수행** (API·스토리지·전역 스토어 직접 접근 금지)
> 3. **중앙 엔드포인트 & 타입 안전성**: 모든 API 경로를 `src/lib/config/endpoints.ts`로 일원화하고 `svelte-check` 0 errors를 상시 유지

---

## 1. 디렉토리 구조 (`src/`)

```text
src/
 ├── routes/                         # SvelteKit App Router (+layout.svelte View Transition, /welcome, /(user)/**)
 ├── service-worker/                 # 정적·빌드 에셋 프리캐시 워커 (Range 206·/api·/oauth2 제외)
 └── lib/
      ├── auth/                      # 인증·CSRF·API 클라이언트 (auth.svelte.ts)
      ├── config/                    # 환경 변수, 중앙 엔드포인트(endpoints.ts), 애널리틱스·결제 상수, 전역 모션 CSS
      ├── common/                    # 전역 공용 (도메인 매퍼 · 물리/유체 엔진 · 공용 UI · 전역 로직)
      │    ├── catalog/              # 도메인 DTO/매퍼 및 공통 피드 통신 (artists, concerts, albums, goods, catalogFeed)
      │    ├── type/                 # 유체 파동·스프링 물리 모델 · 필터 코드 (fluid.ts, spring.ts, filterOptions.ts)
      │    ├── design/               # 전역 공용 UI (TypewriterTitle, AnimatedCheckbox, Accordion, MarkdownViewer 등)
      │    │    └── fluid/           # Canvas 기반 유체 컴포넌트 (FdButton, FdDiv, FdImage, FdLine, FdBgmPlayer, imageColor)
      │    └── logic/                # 전역 스토어·드라이버 (isMobile, toast, cartState, analytics, bgmManager, scrollReveal)
      │
      ├── dedicated/                 # 특정 라우트·기능 전용 도메인 모듈 (welcome, loading, booking, pay, alert, first)
      │    ├── welcome/              # 회원가입 온보딩 (취향 아티스트 FLIP 삽입 + 인라인 약관 동의 + WelcomeFinishingOverlay)
      │    ├── loading/              # 첫 진입 SVG 드로잉 스플래시 + 헤더 로고 도킹 컨트롤러
      │    └── booking/              # 공연 예매 대기열 + 2D Canvas 좌석맵(SeatCanvasEngine)
      │
      └── layout/                    # 화면 계층 트리 (1 → 2 → 3 → 4)
           ├── 1_app_shell/          # 최상위 레이아웃 (화면 고정 UI)
           │    ├── AppShell.svelte  # 진입점: logic 연결 + PC/MB 조립
           │    ├── logic/           # 네비게이션, 스크롤 가시성, 헤더 veil, 모바일 3-패널 히스토리
           │    ├── part/
           │    │    ├── chat_bot/   # AI 챗봇(딘디) 모듈 (SSE 스트리밍 + aiUiDriver + PC/MB UI)
           │    │    └── notification/ # 실시간 알림 패널 모듈 (NotificationPanel + logic/ + design/)
           │    └── design/
           │         ├── PcHeader.svelte       # PC 상단 고정 헤더 (로고 · 카테고리 네비 · 프로필)
           │         ├── MbShellStage.svelte   # 모바일 3-패널(좌:챗봇 / 중:메인 / 우:알림) 수평 슬라이드 + 공유 아이콘 FLIP
           │         ├── MbHeader.svelte       # 모바일 스크롤 반응 헤더 (로고 · 챗봇 · 알림함)
           │         └── MbNavigationBar.svelte# 모바일 하단 네비게이션 바 (카테고리 · 마이페이지)
           │
           ├── 2_main_section/       # 메인 레이아웃 (카테고리 섹션 간 전환)
           │    ├── MainSection.svelte    # 진입점: Keep-Alive 전환 · 스와이프 스테이지
           │    └── logic/                # 카테고리 전환 슬라이드, 모바일 스와이프, 라우트·스크롤 동기화
           │
           ├── 3_content_section/    # 콘텐츠단 레이아웃 (헤더 · 옵션바 · 필터 · 정렬 영역)
           │    ├── ContentSection.svelte # 진입점: logic 연결 + PC/MB 분기
           │    ├── PcContentSection.svelte    # PC 조합 (헤더 · 옵션바 · 필터 · 정렬 영역)
           │    ├── MbContentSection.svelte    # 모바일 조합 (옵션바 · 제어센터형 필터 · 플로팅바 · 정렬 영역)
           │    ├── logic/                # 검색·필터·피드탭 상태, URL/스토리지 영속화
           │    └── design/               # Pc/Mb ContentHeader · ContentControl · ContentFilter · control/filter 모듈
           │
           └── 4_category/           # 카테고리별 도메인 섹션 (데이터 + 카드 + 상세)
                ├── _shared/         # 공용 피드 컨트롤러, 상세 프리페치, 유사/연관 레일(relatedItems), 장바구니 액션
                ├── 4-1_artist/      # 아티스트 목록/상세 (ArtistSection, ArtistDetailSection, logic/, design/)
                ├── 4-2_concert/     # 공연 목록/상세 (ConcertSection, ConcertDetailSection, logic/, design/)
                ├── 4-3_album/       # 앨범 목록/상세 (AlbumSection, AlbumDetailSection, 3D 슬리브/플립 비주얼)
                ├── 4-4_merch/       # 굿즈 목록/상세 (GoodsSection, GoodsDetailSection, 빠른 장바구니)
                └── 4-5_mypage/      # 마이페이지 (프로필 · 보유 음반 · 주문/예매 내역 · 배송지 · 약관)
```

---

## 2. 계층별 책임 요약

| 계층 | 담당 역할 | PC 구성 | 모바일 구성 |
| :--- | :--- | :--- | :--- |
| **1. `1_app_shell`** | 화면 고정 최상위 프레임 · 전역 오버레이 | `PcHeader`, `PcBotArea` | `MbShellStage`(3-패널), `MbHeader`, `MbNavigationBar` |
| **2. `2_main_section`** | 5개 카테고리 간 Keep-Alive 화면 전환 | Keep-Alive 슬라이드 | Keep-Alive + 제스처 좌우 스와이프 |
| **3. `3_content_section`** | 콘텐츠 헤더 · 검색 · 필터 · 피드 모드 제어 | 헤더 + 옵션바 + 필터 드로어 + 정렬 영역 | 옵션바 + 제어센터형 필터 + 플로팅바 + 정렬 영역 |
| **4. `4_category`** | 도메인 데이터 파이프라인 + 카드 + 상세 뷰 | `logic/`(API·캐시·상태) + `design/`(PC 카드·상세) | `logic/` 공유 + `design/`(MB 카드·상세) |

---

## 3. 카테고리별 섹션 조합

| 구성 요소 | 아티스트 | 공연 | 앨범 | 굿즈 | 마이페이지 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **콘텐츠 헤더 (PC)** | O | O | O | O | O |
| **옵션 바 · 필터 · 플로팅바** | O | O | O | O | X |
| **목록 카드 (`design/`)** | `Pc/MbArtistItem` | `Pc/MbConcertItem` | `Pc/MbAlbumItem` | `Pc/MbGoodsItem` | `MyPageView` |
| **상세 뷰 (`design/`)** | `ArtistDetail` | `ConcertDetail` | `AlbumDetail` | `GoodsDetail` | 하위 탭 뷰 |
| **상세 가로 레일** | 공연·앨범·굿즈·유사 아티스트 | 유사 공연 | 유사 앨범 | 유사 굿즈 | — |

---

## 4. 컴포넌트 분류 규칙

- **`src/lib/common/type/`**: 유체 설정·파동 수학 모델(`fluid.ts`), 감쇠 스프링 물리 루프(`spring.ts`), 필터 코드 사전(`filterOptions.ts`)
- **`src/lib/common/design/`**: 전역 재사용 UI (`TypewriterTitle`, `AnimatedCheckbox`, `Accordion`, `MarkdownViewer`, `SlidingNumber`, `fluid/Fd*` 등)
- **`src/lib/common/logic/`**: 전역 공용 스토어 (`isMobile`, `toast`, `cartState`, `bgmManager`, `analytics` 등) 및 인터랙션 액션 (`scrollReveal`)
- **`src/lib/layout/**/design/`**: 해당 계층/카테고리의 순수 렌더링 컴포넌트 (비즈니스 로직·API 호출 금지)
- **`src/lib/layout/**/part/`**: 해당 계층 한 곳에서만 쓰는 내부 보조 조각 (`AlbumMediaBack`, `AlbumDetailHeroVisual` 등)
- **`src/lib/layout/**/logic/`**: Svelte 5 Runes(`.svelte.ts`) 기반 클래스 컨트롤러 및 순수 `.ts` 모듈

---

## 5. 전체 시스템 데이터 흐름 및 상태 아키텍처

Svelte 5의 **Fine-Grained Reactivity(Runes: `$state`, `$derived`, `$effect`)**를 클래스 기반 컨트롤러 패턴으로 캡슐화하여, 컴포넌트 트리 리렌더링 없이 변경된 시그널에 바인딩된 DOM 노드만 최소 갱신한다.

```mermaid
flowchart LR
    subgraph User["User Interaction / Route"]
        Input["검색 · 필터 · 탭 · 스크롤 · 호버"]
        BotUI["챗봇 프롬프트 / UI 제어 명령"]
    end

    subgraph Logic["Logic Layer (.svelte.ts / .ts)"]
        FeedCtrl["CatalogFeedController\n(요청 토큰 · 페이징 · 전환 스테이징)"]
        CatCtrl["Category / Detail Controllers\n(Artist · Concert · Album · Goods)"]
        Prefetch["detailPrefetch\n(45s TTL 호버/터치 선제 캐시)"]
        Auth["AuthStore\n(HttpOnly AT + XSRF + Single-Flight Refresh)"]
        Analytics["analytics.ts\n(DWELL · CLICK 배치 수집 + PII 마스킹)"]
        Driver["aiUiDriver\n(data-ai-target/card 자동 조작)"]
    end

    subgraph Design["Design Layer (Pure .svelte)"]
        Cards["Pc/Mb Item Cards + Fluid Canvas"]
        Details["Detail Views + Ambient Glow + Rails"]
    end

    subgraph APIs["Backend & AI Server"]
        CatAPI["Backend Catalog / Concert / Member API"]
        RecAPI["AI Recommender API\n(/recommend, /popular, /similar)"]
        ChatAPI["AI Chatbot SSE API\n(/api/chatbot/chat)"]
    end

    Input --> FeedCtrl
    FeedCtrl --> CatCtrl
    CatCtrl --> Auth
    Prefetch --> Auth
    Auth <--> CatAPI
    Auth <--> RecAPI
    BotUI <-->|"SSE Stream"| ChatAPI
    ChatAPI -->|"action(steps)"| Driver
    Driver -->|"DOM / Router"| Cards
    Driver -->|"action_result"| ChatAPI
    CatCtrl -->|"Props / Callbacks"| Cards
    CatCtrl -->|"Props / Callbacks"| Details
    Cards --> Analytics
    Details --> Analytics
    Analytics -->|"Batch POST"| CatAPI
```

---

## 6. 자체 유체(Fluid) Canvas 엔진 · 물리 스프링 · 동적 컬러 파이프라인

INDIG의 브랜드 아이덴티티인 "유기적 음파·유체 UI"를 외부 무거운 WebGL 라이브러리 없이 **2D Canvas + 60fps 물리 루프**로 경량 구현했다.

### 6-1. 비대칭 2D 유체 파동 합성 (`src/lib/common/type/fluid.ts`)

단일 사인파의 기계적인 반복을 피하기 위해, 서로 다른 방향·파장·위상 속도를 갖는 3개의 2D 공간 평면파($w_1, w_2, w_3$)와 2개의 저차 윤곽 고조파($m_2, m_3$), 그리고 포락선($\text{env}$)을 중첩하는 `computeFluidWave` 함수를 사용한다.

$$w_1 = \sin\!\bigl((0.85x + 0.52y)\cdot 0.72k + 1.13s + 2.1\phi\bigr)$$
$$w_2 = \sin\!\bigl((-0.62x + 0.78y)\cdot 1.08k - 0.89s + 3.7\phi\bigr)$$
$$w_3 = \cos\!\bigl((0.28x - 0.96y)\cdot 1.42k + 1.47s + 5.3\phi\bigr)$$
$$m_2 = \sin(2\theta - 0.76s + 1.7\phi), \qquad m_3 = \cos(3\theta + 1.04s + 2.9\phi)$$
$$\text{env} = 0.8 + 0.2\sin(\theta - 0.53s + 4.1\phi)$$
$$W(x, y, \theta, s) = \bigl(0.36w_1 + 0.28w_2 + 0.16w_3 + 0.12m_2 + 0.08m_3\bigr)\cdot \text{env}$$

- **포인터 마그네틱 돌출(Bulge)**: 포인터가 `reach`(기본 40px) 이내에 접근하면 가우시안 폭(`bulgeWidth=22px`)으로 경계면이 최대 `bulge`(8px)만큼 솟아오른다.
- **오버레이 포인터 차단 (`[data-fd-barrier]`)**: 챗봇 패널·모달 등 최상위 레이어 뒤쪽의 유체 요소가 관통 반응하지 않도록 `isPointerBlocked()`로 DOM 계층을 판별한다.
- **배터리·CPU 절전 (`pauseWhenIdle = true`)**: 호버·움직임이 수렴하면 `requestAnimationFrame` 루프를 완전 정지시켜 유휴 CPU 점유율을 0%에 가깝게 유지한다.

### 6-2. 4-Substep 감쇠 조화 진동자 스프링 엔진 (`src/lib/common/type/spring.ts`)

UI 전환·버튼 텐션·모바일 패널 스와이프에 1D 감쇠 조화 진동자(Damped Harmonic Oscillator)를 적용한다.

$$a = -k(x - t) - c\,v, \qquad v_{n+1} = v_n + a\,\Delta t, \qquad x_{n+1} = x_n + v_{n+1}\,\Delta t$$

- **수치 안정성**: 프레임 델타를 $\Delta t_{\max} = \frac{1}{30}\text{s}$로 클램핑하고, 프레임당 **4-Substep**($\Delta t_{\text{sub}} = \Delta t / 4$)으로 적분해 고강성($k=300, c=26$) 스프링에서도 발산 없이 부드럽게 수렴한다.
- **Zero-Allocation 루프**: `createSpringLoop`는 매 프레임 신규 배열/객체를 할당하지 않아 GC 스파이크를 원천 차단한다.
- **접근성 준수**: OS의 `prefers-reduced-motion: reduce`가 활성화된 경우 물리 루프를 생략하고 즉시 목표 상태(`snapAll`)로 스냅한다.

### 6-3. CORS-Safe 이미지 평균색 추출 및 앰비언트 글로우 (`imageColor.ts`)

아티스트 프로필·앨범 커버·공연 포스터에서 대표색을 추출해 유체 물결(`FdImage`/`FdLine`)과 상세 페이지 배경 글로우에 실시간 연동한다.

1. **HSL 채도 증폭 & 화이트 믹싱 (`boostSaturationAndMixWhite`)**: 어두운 다크 테마 배경에서도 물결이 탁해지지 않도록 유채색($S > 0.04$)에 한해 채도를 증폭(`saturationBoost=1.45`)하고 흰색을 혼합(`whiteMix=0.45`)한다. 흑백/무채색 커버($S \le 0.04$)는 인위적인 색조 왜곡을 방지하기 위해 채도 증폭을 건너뛴다.
2. **URL 단위 CORS 장애 격리**: `crossorigin="anonymous"` 로드에 실패한 개별 URL만 `corsBlockedUrls`(최대 240건 FIFO)에 격리하고 무-CORS 폴백으로 재렌더링해, 같은 CDN Origin의 정상 이미지 추출까지 막히는 연쇄 장애를 방지한다.

---

## 7. 카탈로그 피드 · 네트워크 최적화 · Rate Limit 방어

### 7-1. 피드 모드별 동적 엔드포인트 라우팅 (`catalogFeed.ts`)

| 카테고리 | 추천 (`recommend`) | 인기 (`popular`) | 전체 / 검색 (`all` / `q`) | 팔로우 (`follow`) |
| :--- | :--- | :--- | :--- | :--- |
| **아티스트** | `/api/recommender/artists` | `/api/recommender/popular/artists` | `/api/catalog/search/artists` | `/api/catalog/following/artists` |
| **공연** | `/api/recommender/concerts` | `/api/recommender/popular/concerts` | `/api/concerts/search` *(기간 필터 시 `/api/concerts`)* | `/api/concerts/following` |
| **앨범** | `/api/recommender/physical-albums` | `/api/recommender/popular/physical-albums` | **`/api/catalog/search/albums`** *(v3-3 앨범 단위)* | **`/api/catalog/following/albums`** *(v3-3 앨범 단위)* |
| **굿즈** | `/api/recommender/goods` | `/api/recommender/popular/goods` | `/api/catalog/search/goods` | `/api/catalog/following/goods` |

### 7-2. N+1 제거 · 전역 스로틀 큐 · 프리페치 전략

- **앨범 단위 통합 매핑 (`mapAlbumOrPhysicalItem`)**: v3-3 앨범 단위 응답(`AlbumSearchItemDto`)과 AI 추천 응답(`PhysicalItemDto` + 내장 `albumMeta`)을 단일 파이프라인으로 정규화해, 목록 스크롤 시 발생하던 `GET /api/catalog/albums/{id}` **N+1 폭주(429 Rate Limit 유발 원인)를 0건으로 제거**했다.
- **폴백 전용 전역 스로틀 큐 (`albumDetailState.svelte.ts`)**: `albumMeta`가 누락된 예외 항목에 대해서만 전역 단일 큐(`concurrency=2`, 요청 간 `120ms` 페이싱, HTTP `429` 수신 시 `5초` 자동 쿨다운)로 안전하게 보완 조회한다.
- **선제 상세 프리페치 (`detailPrefetch.ts`)**: 카드 마우스 호버(PC) 또는 터치 시작(모바일) 시 상세 API와 대표 이미지 평균색을 `45초 TTL` 캐시에 선제 적재한다. 실제 클릭 시 이미 진행 중이거나 완료된 Promise를 그대로 재사용해 체감 진입 지연을 최소화하며, 실패한 요청은 캐시에서 즉시 제거해 진입 시 재시도를 보장한다.
- **부분 실패 내성 (`CatalogFeedController`)**: 무한 스크롤 `loadMore` 중 네트워크/429 오류가 발생하더라도 이미 화면에 로드된 아이템 목록을 날리지 않고 보존하며, 요청 세대 토큰(`requestToken`)으로 빠른 필터/검색 전환 시 구 응답이 신 응답을 덮어쓰는 Race Condition을 방지한다.
- **디지털 전용 앨범 UX 분기**: 피지컬 판본이 없는 앨범(`physicalAlbums: []`)은 PC 카드 호버 시 앞판 3D 틸트(`rotateX(-50deg)`)를 비활성화하고 상단 유체 물결(`FdLine`, `direction="up"`)만 활성화하며, 상세 페이지 진입 시 `/api/catalog/products/{id}` 대신 `/api/catalog/albums/{albumId}`를 직접 조회한다.

---

## 8. 인증 · 보안 · 세션 복구 아키텍처 (`auth.svelte.ts`)

| 보안 / 신뢰성 항목 | 구현 메커니즘 |
| --- | --- |
| **HttpOnly 쿠키 + 메모리 전용 CSRF** | Access/Refresh 토큰은 브라우저 JS에서 접근 불가한 `HttpOnly` 쿠키(`AT`)로 전송(`credentials: 'include'`)하고, 상태 변경 요청(`POST`/`PUT`/`PATCH`/`DELETE`)에 필요한 `X-XSRF-TOKEN`은 `localStorage`에 저장하지 않고 **메모리(`AuthStore.xsrfToken`)에만 보관**해 XSS 탈취 표면을 최소화한다. |
| **Single-Flight 401 토큰 갱신** | 여러 API가 동시에 `401 Unauthorized`를 수신해도 단일 `refreshPromise`를 공유해 `POST /api/auth/refresh`를 **단 1회만** 호출하고 대기 중인 요청들을 일괄 재시도한다. |
| **부분 장애 우아한 유지 (`stale`)** | 회원 서비스 일시 장애로 `/api/auth/me`가 `stale: true`를 반환해도 세션을 강제 로그아웃하지 않고 로그인 상태를 유지한다. |
| **경로 위조 방지** | `/album/{id}` 진입 시 동일 상품 ID 공간을 쓰는 `GOODS` 타입이 응답되면 즉시 차단하고, 가입 플로우 표식은 `sessionStorage`에만 한정 관리한다. |

---

## 9. AI 챗봇 연동 & 브라우저 UI 자동화 드라이버

프론트엔드는 AI 서버 챗봇(**딘디**)과 **단방향 SSE 스트리밍 + 양방향 UI 실행 피드백 루프**로 결합된다.

1. **실시간 컨텍스트 동기화**: 매 채팅 요청 시 닉네임(`nickname`), 현재 라우트(`current_path`), 기기 유형(`pc`/`mobile`), 챗봇 표시 형태(`floating_panel`/`fullscreen_pane`), BGM 재생 여부(`bgm_playing`), 피드 모드(`feed_mode`)를 `client_context`로 전송한다.
2. **SSE 진행 상태 시각화**: 서버가 송출하는 `status`(Gemini Thinking 헤딩·도구 호출/결과 요약), `text_delta`(텍스트 토큰), `action`(UI 시퀀스·`start_bgm`/`stop_bgm` 제어), `done` 이벤트를 실시간 파싱해 단계별 로딩 로그와 타이핑 스트림을 렌더링한다.
3. **의미론적 DOM 자동화 (`aiUiDriver.svelte.ts`)**:
   - 모든 조작 대상에 `data-ai-target`, 8종 PC/모바일 카드에 `data-ai-card="/{category}/{id}"`를 부여해 CSS 구조 변경에 독립적인 타겟팅을 보장한다.
   - 검색 입력 후 디바운스·API 응답 대기(`680ms` + 최대 `3,600ms`), 드롭다운 자동 오픈 후 `[role="option"], [role="menuitem"]` 엄격 매칭, `disabled` 버튼 `900ms` 비동기 활성화 대기, 사용자 정지 버튼(`Abort`) 즉시 중단을 지원한다.
   - 실행 완료/실패/중단 결과를 `action_result` 페이로드로 AI 서버에 보고해 서버의 마무리 안내 또는 자가 복구 재시도(최대 3회 시도, `maxUiAttempts = 3`)를 트리거한다.

---

## 10. 행동 메트릭 수집 & 프라이버시 보호 파이프라인 (`analytics.ts`)

프론트엔드는 추천 엔진의 실시간 개인화 학습을 위해 사용자 행동을 배치 수집해 백엔드 Member API로 전송하며, GA4 퍼널 계측과 엄격히 분리한다.

- **이중 파이프라인 분리**:
  - **추천용 행동 메트릭 (`POST /api/members/me/metrics`)**: 운영 도메인(`indig.co.kr`, `www.indig.co.kr`)에서만 활성화되며 `DETAIL_VIEW`, `DWELL`(상세 체류 시간 `ms`, 3초 미만 시 AI 서버에서 자동 `BOUNCE` 판별), `PREVIEW_PLAY`, `SEARCH_CLICK`, `RECOMMEND_CLICK`, `SHARE`, `EXTERNAL_LINK_CLICK` 7종을 버퍼링 후 배치 전송한다.
  - **GA4 퍼널 이벤트**: 서버가 이미 기록하는 커머스 전환(`login`, `sign_up`, `add_to_cart`, `begin_checkout`, `purchase`, `join_queue`, `hold_seats`)만 성공 응답 직후 전송.
- **프라이버시 및 PII 보호**:
  - GA4 전송 시 이름·연락처·주소·`paymentKey` 등 민감 필드를 타입 레벨(`GaEventParams`)에서 원천 차단하고, 자유 입력 문자열에 포함된 이메일·전화/카드번호 패턴을 정규식으로 마스킹한다.
  - 광고 신호·광고 맞춤 설정을 명시적으로 비활성화해 수집 목적을 서비스 분석·추천으로 한정한다.

---

## 11. 온보딩(`/welcome`) · 로고 View Transition · 예매 캔버스 & Service Worker

### 11-1. 회원가입 온보딩 아키텍처 (`src/lib/dedicated/welcome/`, `/welcome`)
- **단계 분리 & 반응형 셸 (`WelcomePageController`, `WelcomeArtistSection.svelte`)**:
  - URL 쿼리(`?step=artists` ↔ `?step=terms`) 기반 2단계 인라인 플로우를 사용하며, 아티스트 선택 완료 전 `?step=terms` 직접 접근은 `enforceStepGuard()`로 차단한다.
  - 뷰포트 폭 `900px` 기준(`(max-width: 900px)`)으로 PC 상단 고정 히어로(`PcWelcomeHeroHeader`: 검색창 ↔ `이전으로`/`시작하기` 수평 슬라이드 전환)와 컴팩트 헤더 + 하단 액션바(`MbWelcomeHeroHeader` + `MbWelcomeBottomBar`: `초기화`·`다음으로` ↔ `이전으로`·`시작하기`)로 분기된다.
- **타이핑 시퀀스 & 단계 전환 모션 (`TypewriterTitle.svelte`)**:
  - `onProgress`로 마지막 환영 문구 종료 3글자 전 시점에 카드 그리드를 선제 등장(`onRevealStart`)시키며, 단계 전환 시 `transitionText` prop 변경을 감지해 기존 제목(`"좋아하는 아티스트를 골라주세요."`)을 지우고 새 제목(`"서비스 이용에 동의해 주세요."`)을 자연스럽게 재타이핑한다.
  - 아티스트↔약관 전환 패널은 CSS Grid 동일 셀(`grid-column: 1; grid-row: 1`)에 중첩해 세로 점프 없이 PC는 수평(`±110px`), 컴팩트(`900px` 이하)는 수직(`y` 슬라이드)으로 교차 전환한다.
- **엄격 추천 피드 · FLIP 유사 아티스트 삽입 (`WelcomeArtistFeedController`, `artistFlip.ts`)**:
  - 미검색 초기 피드는 `GET /api/recommender/popular/artists`만 호출(임의 카탈로그 목록 자동 폴백 금지)하며, 추천 장애/`degraded: true`/빈 목록 시 `checkCatalogSearchAvailable()`(`GET /api/catalog/artists?page=0&size=1`) 가용성 확인 후 검색 이용 안내 문구(`recommenderUnavailable`)를 노출한다.
  - 검색 중 선택·발견한 아티스트는 `searchCarriedArtists` 버퍼에 보존해 검색 해제 시에도 미검색 목록 상단에 유지한다.
  - 아티스트를 처음 선택하면 `GET /api/recommender/onboarding/similar`로 3건의 유사 아티스트를 받아 클릭 위치 바로 뒤(`originIdx + 1`)에 삽입하며, `createGridFlipAnimator()`가 기존 카드 이동(`520ms cubic-bezier(0.22, 1, 0.36, 1)`)과 신규 카드 번짐(blur/scale) FLIP 모션을 실행한다.
- **인라인 약관 동의 (`WelcomeTermsSection.svelte`)**:
  - 모달을 쓰지 않고 인라인 섹션으로 `전체 동의하기`(`AnimatedCheckbox` `checked={isAllAgreed}` 엄격 바인딩)와 다중 펼침 아코디언(`Accordion` + `MarkdownViewer`), 중복 접두사 방어 버전 표기(`v1`)를 렌더링한 뒤 `G13 POST /api/auth/signup`을 호출한다.

### 11-2. 첫 진입 스플래시 & 로고 View Transition 통일
- **스플래시 도킹 (`LoadingSplashController`, `LoadingSplashView.svelte`)**:
  - 첫 진입 시 SSR 인라인 `<style>`로 SVG 드로잉(`title-loading.svg`)을 즉시 재생한 뒤, 타겟 헤더 로고 좌표를 역산해 `transform .6s cubic-bezier(.22, 1, .36, 1)` + 백드롭 페이드(`.48s`)로 도킹·종료한다.
- **가입 완료 → 메인 로고 모핑 (`+layout.svelte`, `layout.css`, `WelcomeFinishingOverlay.svelte`)**:
  - `+layout.svelte`의 `onNavigate`는 `/` 또는 `/welcome`을 경유할 때만 `document.startViewTransition`을 활성화(일반 탭 이동은 즉시 전환)하며, `layout.css`에서 `::view-transition-group/old/new(indig-logo)`를 스플래시와 동일한 `0.6s cubic-bezier(0.22, 1, 0.36, 1)`로, `::view-transition-new(root)` 페이드를 `0.48s`로 통일해 이질감 없는 로고 도킹 전환을 제공한다.

### 11-3. 인터랙티브 예매 캔버스 & Service Worker
- **공연 좌석 2D Canvas 엔진 (`src/lib/dedicated/booking/logic/seatCanvasEngine.ts`)**: `overview` ↔ `section` 카메라 전환(`TRANSITION_MS = 340`), 드래그/클릭 임계값(`6px`) 기반 팬·줌·회전 및 좌석 히트테스트를 HTML5 Canvas로 직접 렌더링한다.
- **정적·빌드 에셋 Service Worker (`src/service-worker/index.ts`)**: SvelteKit `immutable` 청크와 `.mp3`를 제외한 정적 에셋만 버전별 Cache Storage(`indig-assets-${version}`)에 사전 적재하며, `/api/**`·`/oauth2/**` 및 Range(`206`) 음원 스트리밍 요청은 캐시를 우회한다.

---

## 12. 모바일 하이브리드 확장 및 품질 보증

- **모바일 3-패널 네이티브 UX (`MbShellStage.svelte`)**: 모바일에서는 `[좌: AI 챗봇] ↔ [중: 메인 콘텐츠] ↔ [우: 알림함]` 3-패널 수평 슬라이드와 브라우저 히스토리 스택 동기화, 공유 아이콘 FLIP 모션을 구현해 네이티브 앱과 동일한 제스처 전환 경험을 제공한다.
- **Capacitor 9 Android 패키징**: `@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`, `@capacitor/local-notifications`를 통합해 단일 SvelteKit 코드베이스로 웹과 Android 앱을 동시 배포한다.
- **정적 검증 체계**: `svelte-check --tsconfig ./tsconfig.json`을 통해 Runes 반응성·컴포넌트 Props·DTO 매핑·라우트 타입의 **0 errors, 0 warnings**를 지속적으로 검증한다.
