import { page } from '$app/state';
import { canGoBackInApp, goBackOrFallback } from './detailNavigation';
import { isNativeApp } from './isNativeApp.svelte';

/** 뒤로가기 시 이전 인증/인트로 히스토리로 되돌아가지 않고 앱을 종료할 루트 경로 */
const EXIT_ROOT_PATHS = new Set(['/', '/welcome', '/artist']);

function normalizePath(pathname: string): string {
	return pathname.replace(/\/+$/, '') || '/';
}

/**
 * 안드로이드 네이티브 앱(Capacitor) 전용 하드웨어/제스처 뒤로가기 핸들러
 * - 모바일 오버레이(챗봇 · 알림 패널)가 열려 있으면 패널을 먼저 닫습니다.
 * - 메인 홈(`/artist`) 또는 진입 화면(`/`, `/welcome`)에서 뒤로가기를 누르면
 *   이전 로그인/약관/리다이렉트 히스토리로 되돌아가지 않고 앱을 종료합니다.
 * - 그 외 하위/상세 페이지에서는 앱 내부 히스토리가 있으면 뒤로가고, 없으면 `/artist`로 복귀합니다.
 */
export function useNativeBackButton(): void {
	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!isNativeApp.isAndroid) return;

		let disposed = false;
		let handle: { remove: () => Promise<void> } | null = null;

		const register = async () => {
			try {
				const { App } = await import('@capacitor/app');
				if (disposed) return;

				handle = await App.addListener('backButton', () => {
					// 1) 다이얼로그 · 우편번호 모달 · 모바일 필터 · 챗봇/알림 오버레이 등 shallow routing 레이어가 열려 있으면 먼저 닫기
					const hasOpenShallowLayer = Boolean(
						page.state.alertDialogOpen ||
							page.state.qrDialogOpen ||
							page.state.postcodeModalOpen ||
							page.state.mobileFilterOpen ||
							page.state.mobileOverlay ||
							page.state.botOpen
					);
					if (hasOpenShallowLayer) {
						window.history.back();
						return;
					}

					const pathname = normalizePath(page.url.pathname);

					// 2) 메인 홈(/artist) 및 진입(/, /welcome) 화면에서는 앱 종료
					//    (로그인/회원가입/자동 리다이렉트 이전 히스토리로 역행하거나 루프 도는 현상 방지)
					if (EXIT_ROOT_PATHS.has(pathname)) {
						void App.exitApp();
						return;
					}

					// 3) 그 외 페이지: 앱 내부 이동 기록이 있으면 뒤로가기, 없으면 메인(/artist)으로 복귀
					if (canGoBackInApp()) {
						window.history.back();
						return;
					}

					goBackOrFallback('/artist');
				});
			} catch {
				// Capacitor App 플러그인 미지원 환경에서는 무시
			}
		};

		void register();

		return () => {
			disposed = true;
			if (handle) {
				void handle.remove();
			}
		};
	});
}
