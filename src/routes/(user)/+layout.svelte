<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { auth } from '#lib/auth';
	import { isMobile } from '#lib/common/logic';
	import {
		CART_ROUTE_PATH,
		CHECKOUT_ROUTE_PATH,
		isAlertRoute,
		isPayFlowRoute,
		parseBookingConcertId
	} from '#lib/config/routes';
	import { AlertPage } from '#lib/dedicated/alert';
	import {
		getLoadedBookingPage,
		preloadBookingPage,
		type BookingPageComponent
	} from '#lib/dedicated/booking/logic/preloadBooking';
	import PayFlowStage from '#lib/dedicated/pay/PayFlowStage.svelte';
	import type { PayFlowStep } from '#lib/dedicated/pay/design/PayFlowView.svelte';
	import { AppShell, mobileScrollVisibility } from '#lib/layout/1_app_shell';
	import {
		MainSection,
		MAIN_SECTION_KEYS,
		parseMainSectionDetailId,
		resolveMainSectionKey
	} from '#lib/layout/2_main_section';
	import {
		ContentSectionController,
		MbContentHeader,
		MbPullToRefreshIndicator,
		PcContentControl,
		PcContentHeader,
		attachMobilePullToRefresh,
		isFilterableCategory,
		setContentSectionContext,
		type PullToRefreshState
	} from '#lib/layout/3_content_section';

	let { children }: { children: Snippet } = $props();

	// 현재 세션에서 서버 검증(isVerified)이 완료되었는지 확인.
	// 최초 진입 시에는 서버 검증이 완료될 때까지 자식을 마운트하지 않아 깜빡임 및 크래시를 방지함.
	let isCheckingAuth = $state(!auth.isVerified);

	const contentCtrl = new ContentSectionController();
	setContentSectionContext(contentCtrl);

	const activeSectionKey = $derived(resolveMainSectionKey(page.url.pathname));
	const isDetailRoute = $derived(parseMainSectionDetailId(page.url.pathname) !== null);
	const isPayRoute = $derived(isPayFlowRoute(page.url.pathname));
	const bookingConcertId = $derived(parseBookingConcertId(page.url.pathname));
	const isPcAlertRoute = $derived(!isMobile.current && isAlertRoute(page.url.pathname));
	const payFlowStep = $derived.by<PayFlowStep | null>(() => {
		const normalized = page.url.pathname.replace(/\/+$/, '') || '/';
		if (normalized === CART_ROUTE_PATH) return 'cart';
		if (normalized === CHECKOUT_ROUTE_PATH) return 'checkout';
		return null;
	});

	// Keep-Alive 장바구니/결제 · PC 알림함 스테이지: 첫 진입 전 유휴 시간에 백그라운드 프리마운트
	let payFlowMounted = $state(false);
	let alertFlowMounted = $state(false);
	let lastPayFlowStep = $state<PayFlowStep>('cart');
	let BookingPageComp = $state<BookingPageComponent | null>(getLoadedBookingPage());

	$effect(() => {
		if (bookingConcertId === null || BookingPageComp) return;
		let cancelled = false;
		void preloadBookingPage()
			.then((comp) => {
				if (!cancelled) BookingPageComp = comp;
			})
			.catch(() => {
				// 다음 진입 시 재시도
			});
		return () => {
			cancelled = true;
		};
	});

	$effect.pre(() => {
		if (payFlowStep !== null) {
			lastPayFlowStep = payFlowStep;
			payFlowMounted = true;
		}
		if (isPcAlertRoute) {
			alertFlowMounted = true;
		}
	});

	$effect(() => {
		if (isCheckingAuth || !auth.isLoggedIn || (payFlowMounted && (isMobile.current || alertFlowMounted))) {
			return;
		}
		let idleId = 0;
		const mountIdle = () => {
			payFlowMounted = true;
			if (!isMobile.current) {
				alertFlowMounted = true;
			}
		};
		const timer = setTimeout(() => {
			if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
				idleId = window.requestIdleCallback(mountIdle, { timeout: 2200 });
			} else {
				mountIdle();
			}
		}, 900);
		return () => {
			clearTimeout(timer);
			if (idleId && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
				window.cancelIdleCallback(idleId);
			}
		};
	});

	let ptrState = $state<PullToRefreshState>({
		pullPx: 0,
		progress: 0,
		ready: false,
		refreshing: false
	});

	$effect(() => {
		if (!isMobile.current) {
			ptrState = { pullPx: 0, progress: 0, ready: false, refreshing: false };
			return;
		}
		return attachMobilePullToRefresh({
			canStart: () =>
				!isCheckingAuth &&
				auth.isLoggedIn &&
				isFilterableCategory(activeSectionKey) &&
				!isDetailRoute &&
				!contentCtrl.isFilterOpen(activeSectionKey),
			onStateChange: (next) => {
				ptrState = next;
			},
			onRefresh: contentCtrl.triggerRefresh
		});
	});

	let isRouterMounted = $state(false);
	let lastSyncedListUrl = '';

	$effect.pre(() => {
		contentCtrl.syncActiveCategoryToFeed(activeSectionKey);
	});

	// 모바일 필터 열림/닫힘과 브라우저 뒤로가기 히스토리(page.state.mobileFilterOpen) 동기화
	$effect(() => {
		if (!isRouterMounted) return;
		const stateSession = page.state.mobileFilterOpen;
		const mobile = isMobile.current;
		untrack(() => {
			contentCtrl.syncMobileFilterFromPageState(stateSession, mobile);
		});
	});

	// 목록 페이지 URL 쿼리 파라미터(q, mode) -> 현재 카테고리 검색어·피드 모드 즉시 동기화
	$effect.pre(() => {
		const isListRoute = isFilterableCategory(activeSectionKey) && !isDetailRoute;
		if (!isListRoute) {
			lastSyncedListUrl = '';
			return;
		}
		const currentUrlKey = `${page.url.pathname}${page.url.search}${page.url.hash}`;
		if (currentUrlKey === lastSyncedListUrl) return;
		lastSyncedListUrl = currentUrlKey;
		contentCtrl.applyUrlParams(page.url.searchParams, activeSectionKey);
	});

	// 목록 페이지 검색어·피드 모드 변경 -> URL 쿼리 파라미터(q, mode) replaceState 동기화
	let lastSyncedFeedMode = untrack(() => contentCtrl.feedMode);
	$effect(() => {
		if (!isRouterMounted || isCheckingAuth || !auth.isLoggedIn) return;
		const isListRoute = isFilterableCategory(activeSectionKey) && !isDetailRoute;
		if (!isListRoute) return;

		const query = contentCtrl.getSearchQuery(activeSectionKey);
		const mode = contentCtrl.feedMode;
		const modeChanged = mode !== lastSyncedFeedMode;
		lastSyncedFeedMode = mode;

		const currentUrl = untrack(() => page.url);
		const currentUrlKey = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
		const nextUrlKey = untrack(() => contentCtrl.buildSyncedListUrl(currentUrl, activeSectionKey));
		if (nextUrlKey === currentUrlKey) return;

		const commitUrl = () => {
			lastSyncedListUrl = nextUrlKey;
			// shallow replaceState는 page.url을 갱신하지 않아 상세 진입 후 뒤로가기 시 이전 피드로 되돌아가는 문제가 있음
			void goto(nextUrlKey, {
				replaceState: true,
				reset: false
			});
		};

		// 피드 탭 전환이나 검색어 비우기는 즉시 반영, 타이핑 중에는 디바운스해 키 입력당 라우터 부담 제거
		if (modeChanged || query.trim().length === 0) {
			commitUrl();
			return;
		}

		const timer = setTimeout(commitUrl, 260);
		return () => clearTimeout(timer);
	});

	onMount(() => {
		isRouterMounted = true;
		(async () => {
			const isAuthed = await auth.checkAuth();
			if (!isAuthed || !auth.isLoggedIn) {
				await goto('/', { replaceState: true });
				return;
			}
			isCheckingAuth = false;
		})();
	});

	// 사용 중 세션이 만료/초기화되어 로그아웃 상태로 전환되면 검은 빈 화면에 머무르지 않고 메인으로 이동
	$effect(() => {
		if (!isCheckingAuth && !auth.isLoggedIn) {
			goto('/', { replaceState: true });
		}
	});
</script>

{#if !isCheckingAuth && auth.isLoggedIn}
	<AppShell
		mobileHeaderAlwaysVisible={isDetailRoute || isPayRoute}
		hideMobileBottomNav={isPayRoute}
	>
		<MainSection
			payFlowActive={payFlowStep !== null}
			alertFlowActive={isPcAlertRoute}
			swipeBlocked={Boolean(activeSectionKey && contentCtrl.isFilterOpen(activeSectionKey))}
		>
			{#snippet pinnedHeader({ section })}
				{#if !isMobile.current && section}
					<PcContentHeader
						title={section.title}
						description={section.description}
						sectionIndex={MAIN_SECTION_KEYS.indexOf(section.key)}
					/>
				{/if}
			{/snippet}

			{#snippet pinnedControl({ section })}
				{#if isFilterableCategory(section.key)}
					{#if !isMobile.current}
						<PcContentControl
							categoryKey={section.key}
							searchQuery={contentCtrl.getSearchQuery(section.key)}
							searchLabel="{section.label} 검색"
							searchPlaceholder={section.searchPlaceholder}
							filterOpen={contentCtrl.isFilterOpen(section.key)}
							hasActiveFilters={contentCtrl.hasActiveFilters(section.key)}
							feedMode={contentCtrl.feedMode}
							onSearchChange={(val) => contentCtrl.setSearchQuery(val, section.key)}
							onSearchSubmit={(val) => contentCtrl.submitSearch(val, section.key)}
							onFilterToggle={() => contentCtrl.toggleFilter(section.key)}
							onFilterReset={() => contentCtrl.resetCategoryFilter(section.key)}
							onFeedChange={(val) => contentCtrl.setFeedMode(val)}
							onRefresh={contentCtrl.triggerRefresh}
						/>
					{:else}
						<MbContentHeader
							categoryKey={section.key}
							searchQuery={contentCtrl.getSearchQuery(section.key)}
							searchPlaceholder={section.searchPlaceholder}
							filterOpen={contentCtrl.isFilterOpen(section.key)}
							activeFilterCount={contentCtrl.getActiveFilterCount(section.key)}
							feedMode={contentCtrl.feedMode}
							hidden={mobileScrollVisibility.hidden}
							onSearchChange={(val) => contentCtrl.setSearchQuery(val, section.key)}
							onSearchSubmit={(val) => contentCtrl.submitSearch(val, section.key)}
							onFilterToggle={() => contentCtrl.toggleFilter(section.key)}
							onFeedChange={(val) => contentCtrl.setFeedMode(val)}
						/>
					{/if}
				{/if}
			{/snippet}

			{#snippet payFlow({ active })}
				{#if payFlowMounted}
					<PayFlowStage step={payFlowStep ?? lastPayFlowStep} {active} />
				{/if}
			{/snippet}

			{#snippet alertFlow({ active })}
				{#if alertFlowMounted && !isMobile.current}
					<AlertPage {active} />
				{/if}
			{/snippet}

			{@render children()}
		</MainSection>

		{#snippet overlay()}
			{#if bookingConcertId !== null && BookingPageComp}
				{#key bookingConcertId}
					<BookingPageComp concertId={bookingConcertId} />
				{/key}
			{/if}
		{/snippet}

		{#if isMobile.current}
			<MbPullToRefreshIndicator
				pullPx={ptrState.pullPx}
				progress={ptrState.progress}
				ready={ptrState.ready}
				refreshing={ptrState.refreshing}
			/>
		{/if}
	</AppShell>
{/if}
