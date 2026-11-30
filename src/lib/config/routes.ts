/** 앱 전역 주요 라우트 경로 상수 */
export const ALERT_ROUTE_PATH = '/alert';
export const CART_ROUTE_PATH = '/cart';
export const CHECKOUT_ROUTE_PATH = '/checkout';
export const PAYMENT_SUCCESS_ROUTE_PATH = '/payments/success';
export const PAYMENT_FAIL_ROUTE_PATH = '/payments/fail';

/** 약관 전문 열람 공개 페이지 (비로그인 접근 가능) */
export const TERMS_ROUTE_PATH = '/terms';

/** 약관 전문 페이지 경로 생성 (code 미지정 시 기본 약관 탭) */
export function buildTermsHref(code?: string | null): string {
	return code ? `${TERMS_ROUTE_PATH}?code=${encodeURIComponent(code)}` : TERMS_ROUTE_PATH;
}

/** 약관 전문 페이지 경로 여부 */
export function isTermsRoute(pathname?: string | null): boolean {
	if (!pathname) return false;
	return (pathname.replace(/\/+$/, '') || '/') === TERMS_ROUTE_PATH;
}

/** 마이페이지 기본 및 하위 섹션 경로 */
export const MYPAGE_ROUTE_PATH = '/mypage';
export const MYPAGE_SUB_ROUTES = {
	account: '/mypage/account',
	collection: '/mypage/collection',
	order: '/mypage/order',
	ticket: '/mypage/ticket',
	address: '/mypage/address'
} as const;

export type MyPageRouteKey = keyof typeof MYPAGE_SUB_ROUTES;

/** 경로에서 마이페이지 하위 섹션 키를 파싱 (루트 `/mypage` 또는 타 경로는 null) */
export function parseMyPageSubRoute(pathname?: string | null): MyPageRouteKey | null {
	if (!pathname) return null;
	const normalized = pathname.replace(/\/+$/, '') || '/';
	for (const [key, path] of Object.entries(MYPAGE_SUB_ROUTES)) {
		if (normalized === path) {
			return key as MyPageRouteKey;
		}
	}
	return null;
}

/** 알림함 전용 경로 여부 */
export function isAlertRoute(pathname?: string | null): boolean {
	const normalized = (pathname ?? '').replace(/\/+$/, '') || '/';
	return normalized === ALERT_ROUTE_PATH;
}

/** Keep-Alive 대상인 장바구니 · 주문/결제 경로 여부 */
export function isCartOrCheckoutRoute(pathname?: string | null): boolean {
	if (!pathname) return false;
	const normalized = pathname.replace(/\/+$/, '') || '/';
	return normalized === CART_ROUTE_PATH || normalized === CHECKOUT_ROUTE_PATH;
}

/** 결제 완료/실패 콜백 경로 여부 (외부 PG 리다이렉트 복귀 경로) */
export function isPaymentResultRoute(pathname?: string | null): boolean {
	if (!pathname) return false;
	const normalized = pathname.replace(/\/+$/, '') || '/';
	return (
		normalized === PAYMENT_SUCCESS_ROUTE_PATH ||
		normalized === PAYMENT_FAIL_ROUTE_PATH ||
		normalized.startsWith('/payments/')
	);
}

/** 공연 예매 전용 플로우 경로 여부 (`/booking/seat/{id}` · `/booking/pay/{id}`) */
export function isBookingRoute(pathname?: string | null): boolean {
	return parseBookingConcertId(pathname) !== null;
}

/** 공연 예매 좌석 선택 경로 생성 */
export function buildBookingSeatHref(concertId: number, sessionId?: number | null): string {
	const qs = typeof sessionId === 'number' && sessionId > 0 ? `?sessionId=${sessionId}` : '';
	return `/booking/seat/${concertId}${qs}`;
}

/** 공연 예매 결제 경로 생성 */
export function buildBookingPayHref(concertId: number, sessionId?: number | null): string {
	const qs = typeof sessionId === 'number' && sessionId > 0 ? `?sessionId=${sessionId}` : '';
	return `/booking/pay/${concertId}${qs}`;
}

/** `/booking/seat/{id}` 또는 `/booking/pay/{id}` 경로에서 공연 ID 파싱 */
export function parseBookingConcertId(pathname?: string | null): number | null {
	if (!pathname) return null;
	const match = pathname.replace(/\/+$/, '').match(/^\/booking\/(?:seat|pay)\/(\d+)$/);
	if (!match) return null;
	const id = Number(match[1]);
	return Number.isInteger(id) && id > 0 ? id : null;
}

/** `/booking/seat/{id}` | `/booking/pay/{id}` 단계 파싱 */
export function parseBookingStep(pathname?: string | null): 'seat' | 'pay' | null {
	if (!pathname) return null;
	const match = pathname.replace(/\/+$/, '').match(/^\/booking\/(seat|pay)\/\d+$/);
	return match ? (match[1] as 'seat' | 'pay') : null;
}

/** 장바구니 · 결제 · 결제 결과 · 공연 예매 등 독립 커머스 플로우 경로 여부 */
export function isPayFlowRoute(pathname?: string | null): boolean {
	if (!pathname) return false;
	const normalized = pathname.replace(/\/+$/, '') || '/';
	return (
		normalized === CART_ROUTE_PATH ||
		normalized === CHECKOUT_ROUTE_PATH ||
		normalized === PAYMENT_SUCCESS_ROUTE_PATH ||
		normalized === PAYMENT_FAIL_ROUTE_PATH ||
		normalized.startsWith('/payments/') ||
		isBookingRoute(normalized)
	);
}
