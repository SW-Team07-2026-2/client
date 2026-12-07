<script lang="ts">
	import '#lib/config/layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';
	import { onDestroy } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import AlertDialogViewport from '#lib/common/design/dialog/AlertDialogViewport.svelte';
	import OpenInAppBanner from '#lib/common/design/OpenInAppBanner.svelte';
	import QrDialogViewport from '#lib/common/design/dialog/QrDialogViewport.svelte';
	import ToastViewport from '#lib/common/design/toast/ToastViewport.svelte';
	import { isMobile, recordAppNavigation, useAnalytics, useNativeBackButton } from '#lib/common/logic';
	import { OpenInAppController } from '#lib/common/logic/openInApp.svelte';
	import { isBookingRoute, isPayFlowRoute, isPaymentResultRoute, isTermsRoute } from '#lib/config/routes';
	import { cleanupTossPaymentOverlays } from '#lib/dedicated/pay/logic/tossSdk';
	import { useAppAlertPoller } from '#lib/dedicated/alert/logic/appAlertPoller.svelte';
	import {
		LoadingSplash,
		setRootSplashContext,
		type SplashTargetVariant
	} from '#lib/dedicated/loading';
	import { setInitialSplashBackdropOpaque } from '#lib/dedicated/loading/logic/rootSplash';

	let { children }: LayoutProps = $props();

	type SplashWindow = Window & { __indigRootSplashDone?: boolean };
	const skipInitialSplash =
		isPaymentResultRoute(page.url.pathname) ||
		isTermsRoute(page.url.pathname) ||
		isBookingRoute(page.url.pathname);
	const initialSplash = skipInitialSplash
		? false
		: typeof window === 'undefined'
			? true
			: !(window as SplashWindow).__indigRootSplashDone;

	if (skipInitialSplash && typeof window !== 'undefined') {
		(window as SplashWindow).__indigRootSplashDone = true;
	}

	let showSplash = $state(initialSplash);
	let splashBackdropOpaque = $state(initialSplash);
	let titleRevealed = $state(!initialSplash);
	let splashTargetEl = $state<Element | undefined>(undefined);
	let splashTargetVariant = $state<SplashTargetVariant>('fd-title');

	setInitialSplashBackdropOpaque(initialSplash);

	function handleSplashDockStart() {
		splashBackdropOpaque = false;
		setInitialSplashBackdropOpaque(false);
	}

	function handleSplashReveal() {
		splashBackdropOpaque = false;
		setInitialSplashBackdropOpaque(false);
		titleRevealed = true;
	}

	function handleSplashDone() {
		if (typeof window !== 'undefined') {
			(window as SplashWindow).__indigRootSplashDone = true;
		}
		splashBackdropOpaque = false;
		setInitialSplashBackdropOpaque(false);
		showSplash = false;
	}

	setRootSplashContext({
		get initialSplash() {
			return initialSplash;
		},
		get active() {
			return showSplash;
		},
		get revealed() {
			return titleRevealed;
		},
		get backdropOpaque() {
			return splashBackdropOpaque;
		},
		setTargetEl(el, variant = 'fd-title') {
			splashTargetEl = el;
			splashTargetVariant = variant;
		},
		clearTargetEl(el) {
			if (!el || splashTargetEl === el) {
				splashTargetEl = undefined;
			}
		}
	});

	$effect(() => {
		if (typeof document === 'undefined') return;
		document.documentElement.classList.toggle('is-pc', !isMobile.current);
	});

	// BFCache 복원(뒤로가기) 시 토스페이먼츠 고아 결제창 오버레이가 body에 떠 남는 현상 차단
	$effect(() => {
		if (typeof window === 'undefined') return;
		const onPageShow = (e: PageTransitionEvent) => {
			if (e.persisted) {
				cleanupTossPaymentOverlays();
			}
		};
		window.addEventListener('pageshow', onPageShow);
		return () => {
			window.removeEventListener('pageshow', onPageShow);
		};
	});

	// GA4 user_id(회원 번호) · 상세 조회 · 머문 시간 — 운영 주소에서만 (#lib/common/logic/useAnalytics)
	useAnalytics();

	// 포그라운드 알림 폴링 (웹: 1분 배지 갱신·팝업 없음 / 네이티브 앱: 1분 배지 갱신 + OS 알림 팝업)
	useAppAlertPoller();

	// 안드로이드 네이티브 앱 뒤로가기 처리 (메인 홈에서 앱 종료, 로그인/리다이렉트 역행 방지)
	useNativeBackButton();

	// 모바일 웹(비네이티브 Android) 전용 "INDIG 앱으로 열기" 배너 컨트롤러
	const openInAppCtrl = new OpenInAppController();
	const showOpenInAppBanner = $derived(openInAppCtrl.shouldShow(page.url.pathname, showSplash));
	const openInAppHasBottomNav = $derived(
		page.url.pathname !== '/' &&
			!page.url.pathname.startsWith('/welcome') &&
			!isPayFlowRoute(page.url.pathname)
	);

	onDestroy(() => {
		openInAppCtrl.destroy();
	});

	// 로고 모핑이 필요한 진입/인트로 경로(/, /welcome) 간 전환 시에만 View Transition 활성화
	const LOGO_TRANSITION_PATHS = new Set(['/', '/welcome']);

	onNavigate((navigation) => {
		const fromPath = navigation.from?.url.pathname ?? '';
		const toPath = navigation.to?.url.pathname ?? '';

		// 앱 내부 SPA 히스토리 깊이 기록 (같은 pathname의 쿼리 replaceState 동기화는 제외)
		if (fromPath !== toPath || navigation.type === 'popstate') {
			recordAppNavigation(navigation.type, 'delta' in navigation ? navigation.delta : null);
		}

		// 라우트가 바뀌면 body에 남아 있을 수 있는 토스페이먼츠 외부 결제창 오버레이 정리
		if (fromPath !== toPath) {
			cleanupTossPaymentOverlays();
		}

		// SPA 내부 이동이 한 번이라도 발생하면 이후 '/' 진입 시 초기 스플래시를 다시 띄우지 않음
		(window as SplashWindow).__indigRootSplashDone = true;

		// 초기 스플래시가 화면을 덮고 있는 동안의 백그라운드 선행 이동은 즉시 전환
		if (showSplash) return;

		if (!document.startViewTransition) return;

		if (fromPath === toPath) return;

		// 일반 메뉴 탭(/artist, /concert, /album, /goods 등) 간 이동 시에는 즉시 전환되도록 스킵
		if (!LOGO_TRANSITION_PATHS.has(fromPath) && !LOGO_TRANSITION_PATHS.has(toPath)) {
			return;
		}

		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

{#if showSplash}
	<LoadingSplash
		targetEl={splashTargetEl}
		targetGlyphRatio={splashTargetVariant === 'exact' ? 1 : undefined}
		ondockstart={handleSplashDockStart}
		onreveal={handleSplashReveal}
		ondone={handleSplashDone}
	/>
{/if}

<AlertDialogViewport />

<QrDialogViewport />

<OpenInAppBanner
	visible={showOpenInAppBanner}
	hasBottomNav={openInAppHasBottomNav}
	onOpen={openInAppCtrl.openCurrentPage}
	onDismiss={openInAppCtrl.dismiss}
/>

<ToastViewport swipeDirection={['down', 'left']} progressBar={true} />
