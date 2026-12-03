# INDIG Frontend - 환경 변수

## 빠른 시작 (`.env` 예시)

```ini
MODE=dev
PUBLIC_API_URL=https://api.indig.co.kr
VITE_TOSS_CLIENT_KEY=test_gck_...
```

---

## 환경 변수 상세

| 변수명 | 필수 여부 | 예시값 | 설명 |
| :--- | :---: | :--- | :--- |
| **`MODE`** | **필수** | `prod` / `dev` / `dev_ai` | 앱 실행 모드 (`src/env.ts`, `src/lib/config/api.ts`). 허용값 외 미설정 시 부팅 에러를 발생시킴. `dev_ai`일 때만 AI 경로(`/api/recommender/**`, `/api/chatbot/**`)를 `http://localhost:8000`으로 우회. |
| **`PUBLIC_API_URL`** | **필수** | `https://api.indig.co.kr` | 메인 백엔드(Gateway) 베이스 URL (`src/lib/config/api.ts`). 미설정 시 앱 부팅 시 오류 발생. |
| **`VITE_TOSS_CLIENT_KEY`** | 결제 시 필수 | `test_gck_...` | 토스페이먼츠 클라이언트 키 (`src/lib/config/pay.ts`). 상품 주문(`/checkout`) 및 공연 티켓 결제(`/booking/pay/[id]`)에 사용. |

---

## 기타 클라이언트 상수 (`src/lib/config/analytics.ts`)

- **GA4 · 행동 메트릭 수집 활성화 호스트**: `indig.co.kr`, `www.indig.co.kr` (로컬 및 프리뷰 도메인에서는 자동 비활성화).
- **메트릭 배치 전송 기준**: 20건 누적 또는 10초 간격 또는 페이지 숨김/이탈(`keepalive`), 1회 최대 50건, 버퍼 최대 200건.
