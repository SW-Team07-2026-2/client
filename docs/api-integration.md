# INDIG Frontend - API 연동 요약

모든 API 경로는 `src/lib/config/endpoints.ts`에 중앙 정의되며, `src/lib/auth/auth.svelte.ts`의 `api()` 래퍼를 통해 호출합니다.

---

## 공통 요청 규칙

- **베이스 URL**: `PUBLIC_API_URL` (`credentials: 'include'`)
- **CSRF**: `POST` · `PUT` · `PATCH` · `DELETE` 요청에 `X-XSRF-TOKEN` 헤더 자동 첨부 (응답 헤더/쿠키에서 자동 갱신).
- **세션 갱신**: `401` 수신 시 `POST /api/auth/refresh` 1회 시도 후 원 요청 재실행.
- **이탈 전송**: 페이지 숨김/이탈 시 메트릭 전송은 `sendBeacon` 대신 `fetch(..., { keepalive: true })` + `X-XSRF-TOKEN` 사용.

---

## 도메인별 연동 경로

| 영역 | 주요 호출 경로 | 비고 |
| :--- | :--- | :--- |
| **인증 · 회원** | `/api/auth/signup`, `/api/auth/refresh`, `/api/auth/logout`, `/api/members/me`, `/api/members/terms/**`, `/api/members/me/agreements/**`, `/api/members/me/addresses/**`, `/api/members/follows/**`, `/api/members/notifications/**`, `/api/members/collections/**` | 회원 상태 · 팔로우 · 알림 · 보유 음반 · 배송지 |
| **카탈로그 · 검색** | `/api/catalog/artists/**`, `/api/catalog/albums/**`, `/api/catalog/products/**`, `/api/catalog/goods/**`, `/api/catalog/search/**`, `/api/catalog/following/**` | `all`/`follow` 피드, 키워드 검색(`q`), 상세 조회 |
| **공연 · 예매** | `/api/concerts/**`, `/api/concerts/{id}/queue`, `/api/concerts/{id}/seats`, `/api/concerts/bookings/**` | 대기열 `X-Entry-Token` 전달, 예매 결제는 `/api/concerts/bookings/{id}/confirm`, 입장 QR 20초 갱신 |
| **장바구니 · 주문 · 결제** | `/api/cart/**`, `/api/catalog/orders/**`, `/api/payments/confirm` | 옵션(`optionId`) 단위 수량 설정·주문, 토스 결제 승인 |
| **AI 추천 · 유사 · 온보딩** | `/api/recommender/{tab}`, `/api/recommender/popular/{tab}`, `/api/recommender/similar/{targetType}/{itemId}`, `/api/recommender/onboarding/similar` | `recommend`/`popular` 피드, 상세 유사 가로레일, `/welcome` 체인 추천. 실패 또는 `degraded: true`(빈 목록) 시 기존 `/api/catalog/search/*` · `/api/concerts`로 자동 폴백 |
| **AI 챗봇** | `GET`/`DELETE`/`POST /api/chatbot/chat`, `POST /api/chatbot/chat/upload` | `POST /api/chatbot/chat`은 SSE 스트리밍 수신 및 `action` 이벤트 실행 후 `action_result` 재전송 |
| **행동 메트릭** | `POST /api/members/me/metrics` | `DETAIL_VIEW`, `DWELL`(ms), `RECOMMEND_CLICK`, `SEARCH_CLICK`, `SHARE` 5종을 UUIDv7 `metricId`와 함께 배치 전송 |
