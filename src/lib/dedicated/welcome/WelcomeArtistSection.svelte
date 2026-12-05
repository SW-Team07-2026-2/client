<script lang="ts">
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { getRootSplashContext } from '#lib/dedicated/loading';
	import { prefersReducedMotion } from '#lib/common/type/spring';
	import type { CatalogFeedViewModel } from '#lib/layout/4_category/_shared/design/CatalogFeedView.svelte';
	import type { ArtistItem, TermsItem, WelcomeAgreementsMap, WelcomeStep } from './welcome';
	import type { ArtistInsertionEvent } from './logic/welcomeArtistFeed.svelte';
	import PcWelcomeHeroHeader from './design/pc/PcWelcomeHeroHeader.svelte';
	import PcWelcomeArtistGrid from './design/pc/PcWelcomeArtistGrid.svelte';
	import MbWelcomeHeroHeader from './design/mobile/MbWelcomeHeroHeader.svelte';
	import MbWelcomeArtistGrid from './design/mobile/MbWelcomeArtistGrid.svelte';
	import MbWelcomeBottomBar from './design/mobile/MbWelcomeBottomBar.svelte';
	import WelcomeTermsSection from './design/WelcomeTermsSection.svelte';

	const COMPACT_MEDIA_QUERY = '(max-width: 900px)';

	interface Props {
		/** 현재 온보딩 단계 ('artists' | 'terms') */
		step: WelcomeStep;
		/** 화면에 표시할 아티스트 목록 */
		artists: ArtistItem[];
		/** 선택된 아티스트 ID 목록 */
		selectedIds: string[];
		/** 검색어 */
		searchQuery: string;
		/** 약관 목록 */
		termsList: TermsItem[];
		/** 항목별 동의 여부 맵 */
		agreements: WelcomeAgreementsMap;
		/** 인트로 애니메이션 완료 여부 */
		introDone?: boolean;
		/** 제출(가입 완료) 처리 중 여부 */
		isSubmitting?: boolean;
		/** 페이지네이션 · 검색 전환 · 스켈레톤 상태 뷰모델 */
		feed: CatalogFeedViewModel;
		/** 유사 아티스트 클릭 위치 삽입 FLIP 이벤트 */
		lastInsertion?: ArtistInsertionEvent | null;
		/** 빈 상태 제목 */
		emptyTitle?: string;
		/** 빈 상태 설명 */
		emptyDescription?: string;
		/** 검색어 변경 콜백 */
		onSearchChange: (query: string) => void;
		/** 아티스트 선택/해제 콜백 */
		onToggleArtist: (artist: ArtistItem, nextSelected: boolean) => void;
		/** 선택 초기화 콜백 (컴팩트 하단 바 전용) */
		onResetSelection?: () => void;
		/** '다음으로' 클릭 콜백 (아티스트 -> 약관) */
		onComplete: () => void;
		/** '이전으로' 클릭 콜백 (약관 -> 아티스트) */
		onBackToArtists: () => void;
		/** 최종 약관 동의 및 가입 완료 콜백 */
		onSubmitTerms: () => void;
		/** 가입 취소 콜백 */
		onCancelSignup?: () => void;
	}

	let {
		step,
		artists,
		selectedIds,
		searchQuery,
		termsList,
		agreements = $bindable<WelcomeAgreementsMap>({}),
		introDone = $bindable(false),
		isSubmitting = false,
		feed,
		lastInsertion = null,
		emptyTitle,
		emptyDescription,
		onSearchChange,
		onToggleArtist,
		onResetSelection,
		onComplete,
		onBackToArtists,
		onSubmitTerms,
		onCancelSignup
	}: Props = $props();

	const rootSplash = getRootSplashContext();
	const splashReady = $derived(!rootSplash?.active);

	// 900px 기준 반응형 레이아웃 분기
	let isCompact = $state(
		typeof window !== 'undefined' ? window.matchMedia(COMPACT_MEDIA_QUERY).matches : false
	);

	$effect(() => {
		if (typeof window === 'undefined') return;
		const mq = window.matchMedia(COMPACT_MEDIA_QUERY);
		isCompact = mq.matches;
		const onChange = (e: MediaQueryListEvent) => {
			isCompact = e.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// 마운트 시점에 이미 인트로를 마쳤다면 타이핑 생략
	const initialIntroDone = untrack(() => introDone);

	let revealed = $state(initialIntroDone);
	let introSettled = $state(initialIntroDone);
	let scrolled = $state(false);
	let scrollSentinelEl = $state<HTMLDivElement | null>(null);
	let hasSwitchedStep = $state(false);
	let prevStep = untrack(() => step);

	// 1px 최상단 센티널 IntersectionObserver로 매 스크롤 프레임 메인스레드 리스너 대체
	$effect(() => {
		const el = scrollSentinelEl;
		if (!el || typeof IntersectionObserver === 'undefined') return;
		const io = new IntersectionObserver(
			(entries) => {
				const entry = entries[0];
				if (entry) scrolled = !entry.isIntersecting;
			},
			{ threshold: 0 }
		);
		io.observe(el);
		return () => io.disconnect();
	});

	$effect(() => {
		if (!revealed || introSettled) return;
		const timer = setTimeout(() => {
			introSettled = true;
		}, 980);
		return () => clearTimeout(timer);
	});

	$effect(() => {
		if (step === prevStep) return;
		prevStep = step;
		hasSwitchedStep = true;
		if (step === 'terms' && typeof window !== 'undefined') {
			window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
		}
	});

	const slideDuration = $derived(prefersReducedMotion() ? 0 : 460);
	const artistEnterDuration = $derived(hasSwitchedStep ? slideDuration : 0);
	const artistInFly = $derived(
		isCompact
			? { x: 0, y: 36, duration: artistEnterDuration, easing: cubicOut }
			: { x: -110, y: 0, duration: artistEnterDuration, easing: cubicOut }
	);
	const artistOutFly = $derived(
		isCompact
			? { x: 0, y: -24, duration: slideDuration, easing: cubicOut }
			: { x: -110, y: 0, duration: slideDuration, easing: cubicOut }
	);
	const termsFly = $derived(
		isCompact
			? { x: 0, y: 56, duration: slideDuration, easing: cubicOut }
			: { x: 110, y: 0, duration: slideDuration, easing: cubicOut }
	);

	const isRequiredAllAgreed = $derived(
		termsList.length > 0 &&
			termsList.filter((term) => term.required).every((term) => agreements[term.termsId] === true)
	);

	function handleRevealStart() {
		revealed = true;
		introDone = true;
	}
</script>

<!-- 웰컴 온보딩 진입점(Shell): 스플래시 종료 감지 + 900px 반응형 분기 + 아티스트/약관 수평 슬라이드 전환 -->
<main class="welcome-page" class:is-intro={!revealed}>
	<div bind:this={scrollSentinelEl} class="welcome-scroll-sentinel" aria-hidden="true"></div>
	{#if isCompact}
		<MbWelcomeHeroHeader
			{step}
			{splashReady}
			{revealed}
			{scrolled}
			skipIntro={introSettled}
			{searchQuery}
			onRevealStart={handleRevealStart}
			{onSearchChange}
		/>
	{:else}
		<PcWelcomeHeroHeader
			{step}
			{splashReady}
			{revealed}
			{scrolled}
			skipIntro={introSettled}
			{searchQuery}
			selectedCount={selectedIds.length}
			canSubmitTerms={isRequiredAllAgreed}
			{isSubmitting}
			onRevealStart={handleRevealStart}
			{onSearchChange}
			onNext={onComplete}
			onBack={onBackToArtists}
			onSubmitTerms={onSubmitTerms}
		/>
	{/if}

	{#if revealed}
		<div class="welcome-grid-stage" class:is-skip={initialIntroDone}>
			<div class="welcome-step-stage">
				{#if step === 'artists'}
					<div
						class="welcome-step-pane"
						in:fly={artistInFly}
						out:fly={artistOutFly}
					>
						{#if isCompact}
							<MbWelcomeArtistGrid
								{artists}
								{selectedIds}
								{feed}
								{lastInsertion}
								active={revealed && step === 'artists'}
								{emptyTitle}
								{emptyDescription}
								{onToggleArtist}
							/>
						{:else}
							<PcWelcomeArtistGrid
								{artists}
								{selectedIds}
								{feed}
								{lastInsertion}
								active={revealed && step === 'artists'}
								{emptyTitle}
								{emptyDescription}
								{onToggleArtist}
							/>
						{/if}
					</div>
				{:else}
					<div
						class="welcome-step-pane"
						in:fly={termsFly}
						out:fly={termsFly}
					>
						<WelcomeTermsSection
							{termsList}
							bind:agreements
						/>
					</div>
				{/if}
			</div>
		</div>

		{#if isCompact}
			<MbWelcomeBottomBar
				{step}
				hasSelection={selectedIds.length > 0}
				canSubmitTerms={isRequiredAllAgreed}
				{isSubmitting}
				onReset={onResetSelection}
				onNext={onComplete}
				onBack={onBackToArtists}
				onSubmitTerms={onSubmitTerms}
			/>
		{/if}
	{/if}
</main>

<style>
	.welcome-page {
		min-height: 100dvh;
		width: 100%;
		background-color: var(--bg);
		color: var(--fg);
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		position: relative;
		overflow-x: clip;
		overflow-y: visible;
	}

	.welcome-page.is-intro {
		height: 100dvh;
		max-height: 100dvh;
		overflow: hidden;
	}

	.welcome-grid-stage {
		flex: 1;
		width: 100%;
		animation: welcome-grid-reveal 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.18s both;
	}

	.welcome-grid-stage.is-skip {
		animation: none;
	}

	/* 아티스트 <-> 약관 전환 시 두 패널을 동일 그리드 셀에 겹쳐 세로 점프 없이 수평 슬라이드 */
	.welcome-step-stage {
		display: grid;
		grid-template-columns: 1fr;
		width: 100%;
		overflow-x: clip;
	}

	.welcome-scroll-sentinel {
		position: absolute;
		top: 0;
		left: 0;
		width: 1px;
		height: 1px;
		pointer-events: none;
	}

	.welcome-step-pane {
		grid-column: 1;
		grid-row: 1;
		width: 100%;
		min-width: 0;
	}

	@keyframes welcome-grid-reveal {
		from {
			opacity: 0;
			transform: translate3d(0, 26px, 0);
		}
		to {
			opacity: 1;
			transform: translate3d(0, 0, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.welcome-grid-stage {
			animation: none;
		}
	}
</style>
