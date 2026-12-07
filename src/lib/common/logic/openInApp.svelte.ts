import { isMobile } from './isMobile.svelte';
import { isNativeApp } from './isNativeApp.svelte';
import { toast } from './toast.svelte';
import {
	ANDROID_APP_PACKAGE,
	NATIVE_APP_SCHEME_NAME
} from '#lib/config/site';
import {
	isBookingRoute,
	isPaymentResultRoute,
	isTermsRoute
} from '#lib/config/routes';

const DISMISS_STORAGE_KEY = 'indig:open-in-app-dismissed:v1';

function isAndroidMobileBrowser(): boolean {
	if (typeof navigator === 'undefined') return false;
	return /android/i.test(navigator.userAgent);
}

function readDismissed(): boolean {
	if (typeof sessionStorage === 'undefined') return false;
	try {
		return sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
	} catch {
		return false;
	}
}

function writeDismissed(): void {
	if (typeof sessionStorage === 'undefined') return;
	try {
		sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
	} catch {
		// 프라이빗 모드 등 스토리지 제한 환경 무시
	}
}

/**
 * 현재 URL 경로(pathname + search + hash)를 유지한 채 Android INDIG 앱을 여는 intent:// URI 생성.
 * 앱 미설치 시 Play Store 오류 대신 현재 웹페이지(browser_fallback_url)로 안전하게 유지합니다.
 */
export function buildAndroidOpenInAppIntentUrl(currentUrl: URL): string {
	const pathWithQuery = `${currentUrl.pathname || '/'}${currentUrl.search}${currentUrl.hash}`;
	const encodedTarget = encodeURIComponent(pathWithQuery);
	const fallbackUrl = encodeURIComponent(currentUrl.href);
	return `intent://open?to=${encodedTarget}#Intent;scheme=${NATIVE_APP_SCHEME_NAME};package=${ANDROID_APP_PACKAGE};S.browser_fallback_url=${fallbackUrl};end`;
}

/**
 * 모바일 브라우저(비네이티브 Android) 전용 "INDIG 앱으로 열기" 배너 상태 컨트롤러
 */
export class OpenInAppController {
	dismissed = $state(false);
	private androidBrowser = false;
	private fallbackTimer: ReturnType<typeof setTimeout> | undefined;

	constructor() {
		if (typeof window !== 'undefined') {
			this.androidBrowser = isAndroidMobileBrowser();
			this.dismissed = readDismissed();
		}
	}

	shouldShow(pathname: string, splashActive: boolean): boolean {
		if (typeof window === 'undefined') return false;
		if (splashActive || this.dismissed) return false;
		if (!this.androidBrowser || !isMobile.current || isNativeApp.current) return false;
		if (isPaymentResultRoute(pathname) || isBookingRoute(pathname) || isTermsRoute(pathname)) {
			return false;
		}
		return true;
	}

	openCurrentPage = (): void => {
		if (typeof window === 'undefined') return;
		const currentUrl = new URL(window.location.href);
		const intentUrl = buildAndroidOpenInAppIntentUrl(currentUrl);

		clearTimeout(this.fallbackTimer);
		let leftPage = false;
		const onVisChange = () => {
			if (document.visibilityState === 'hidden') {
				leftPage = true;
				clearTimeout(this.fallbackTimer);
			}
		};
		document.addEventListener('visibilitychange', onVisChange, { once: true });

		window.location.href = intentUrl;

		this.fallbackTimer = setTimeout(() => {
			document.removeEventListener('visibilitychange', onVisChange);
			if (!leftPage && document.visibilityState === 'visible') {
				toast.info('INDIG 앱이 설치되어 있지 않습니다.');
				this.dismiss();
			}
		}, 1200);
	};

	dismiss = (): void => {
		clearTimeout(this.fallbackTimer);
		this.dismissed = true;
		writeDismissed();
	};

	destroy = (): void => {
		clearTimeout(this.fallbackTimer);
	};
}
