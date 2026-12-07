import { TOSS_PAYMENTS_SDK_URL } from '#lib/config/pay';
import { NATIVE_APP_SCHEME } from '#lib/config/site';

export { NATIVE_APP_SCHEME };

export interface TossPaymentWidgets {
	setAmount: (amount: { currency: 'KRW'; value: number }) => Promise<void>;
	renderPaymentMethods: (options: {
		selector: string;
		variantKey?: string;
	}) => Promise<{ destroy?: () => Promise<void> }>;
	renderAgreement: (options: {
		selector: string;
		variantKey?: string;
	}) => Promise<{ destroy?: () => Promise<void> }>;
	requestPayment: (options: {
		orderId: string;
		orderName: string;
		successUrl: string;
		failUrl: string;
		customerName?: string;
		customerMobilePhone?: string;
		card?: {
			appScheme?: string;
		};
		windowTarget?: 'iframe' | 'self';
	}) => Promise<void>;
}

export interface TossPaymentsInstance {
	widgets: (options: { customerKey: string }) => TossPaymentWidgets;
}

export interface TossPaymentsConstructor {
	(clientKey: string): TossPaymentsInstance;
	ANONYMOUS: string;
}

declare global {
	interface Window {
		TossPayments?: TossPaymentsConstructor;
	}
}

let sdkLoadPromise: Promise<TossPaymentsConstructor> | null = null;

/**
 * 토스페이먼츠 SDK v2 스크립트를 필요 시점에만 동적 로드합니다.
 */
export function loadTossPaymentsSdk(): Promise<TossPaymentsConstructor> {
	if (typeof window === 'undefined') {
		return Promise.reject(new Error('브라우저 환경에서만 결제를 진행할 수 있습니다.'));
	}

	if (typeof window.TossPayments === 'function') {
		return Promise.resolve(window.TossPayments);
	}

	if (sdkLoadPromise) return sdkLoadPromise;

	sdkLoadPromise = new Promise<TossPaymentsConstructor>((resolve, reject) => {
		const existing = document.querySelector<HTMLScriptElement>(
			`script[src="${TOSS_PAYMENTS_SDK_URL}"]`
		);

		const onLoad = () => {
			if (typeof window.TossPayments === 'function') {
				resolve(window.TossPayments);
			} else {
				sdkLoadPromise = null;
				reject(new Error('토스페이먼츠 SDK를 초기화하지 못했습니다.'));
			}
		};

		const onError = () => {
			sdkLoadPromise = null;
			reject(new Error('토스페이먼츠 SDK 스크립트를 불러오지 못했습니다.'));
		};

		if (existing) {
			existing.addEventListener('load', onLoad, { once: true });
			existing.addEventListener('error', onError, { once: true });
			return;
		}

		const script = document.createElement('script');
		script.src = TOSS_PAYMENTS_SDK_URL;
		script.async = true;
		script.addEventListener('load', onLoad, { once: true });
		script.addEventListener('error', onError, { once: true });
		document.head.appendChild(script);
	});

	return sdkLoadPromise;
}

const TOSS_OVERLAY_URL_RE = /tosspayments\.com|pay\.toss\.im|toss\.im/i;
const TOSS_OVERLAY_ATTR_RE = /tosspayments/i;

/**
 * 토스페이먼츠 SDK가 `document.body` 직계 자식으로 주입한 풀스크린 결제창 오버레이/iframe을 정리합니다.
 * - BFCache 복원이나 SPA 뒤로가기(`/checkout` -> `/cart` 등) 시 고아 결제창이 화면 위에 떠 남는 현상을 방지합니다.
 * - 앱 루트(마운트 컨테이너) 및 위젯 슬롯(`#indig-toss-*`)은 건드리지 않습니다.
 */
export function cleanupTossPaymentOverlays(): boolean {
	if (typeof document === 'undefined' || !document.body) return false;
	// SDK를 한 번도 로드하지 않았으면 body 전체 DOM 탐색을 O(1)로 즉시 건너뜀
	if (!sdkLoadPromise && typeof window !== 'undefined' && typeof window.TossPayments !== 'function') {
		return false;
	}

	let removed = false;
	for (const child of Array.from(document.body.children)) {
		if (!(child instanceof HTMLElement)) continue;
		// 앱 루트 컨테이너 보호
		if (
			child.querySelector(
				'#indig-toss-payment-methods, #indig-toss-agreement, [data-category], main'
			)
		) {
			continue;
		}

		const idOrClass = `${child.id ?? ''} ${typeof child.className === 'string' ? child.className : ''}`;
		const isTossIframe =
			child.tagName === 'IFRAME' &&
			TOSS_OVERLAY_URL_RE.test((child as HTMLIFrameElement).src || '');
		const hasTossIframe =
			!isTossIframe &&
			Array.from(child.querySelectorAll('iframe')).some((iframe) =>
				TOSS_OVERLAY_URL_RE.test(iframe.src || '')
			);

		if (TOSS_OVERLAY_ATTR_RE.test(idOrClass) || isTossIframe || hasTossIframe) {
			child.remove();
			removed = true;
		}
	}

	if (removed) {
		if (document.body.style.overflow === 'hidden') {
			document.body.style.overflow = '';
		}
		if (document.documentElement.style.overflow === 'hidden') {
			document.documentElement.style.overflow = '';
		}
	}

	return removed;
}
