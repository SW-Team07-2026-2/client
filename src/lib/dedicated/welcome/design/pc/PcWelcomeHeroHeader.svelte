<script lang="ts">
	import { untrack } from 'svelte';
	import TypewriterTitle, {
		type TypewriterProgress,
		type TypewriterSequence
	} from '#lib/common/design/TypewriterTitle.svelte';
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import FdContentSearchInput from '#lib/layout/3_content_section/part/control_part/FdContentSearchInput.svelte';
	import { SEARCH_QUERY_MAX_LENGTH } from '#lib/layout/3_content_section/logic/contentSection.svelte';
	import type { WelcomeStep } from '../../welcome';

	interface Props {
		step: WelcomeStep;
		splashReady: boolean;
		revealed: boolean;
		scrolled?: boolean;
		skipIntro?: boolean;
		searchQuery: string;
		selectedCount: number;
		canSubmitTerms?: boolean;
		isSubmitting?: boolean;
		onRevealStart: () => void;
		onSearchChange: (value: string) => void;
		onNext: () => void;
		onBack: () => void;
		onSubmitTerms: () => void;
	}

	let {
		step,
		splashReady,
		revealed,
		scrolled = false,
		skipIntro = false,
		searchQuery,
		selectedCount,
		canSubmitTerms = false,
		isSubmitting = false,
		onRevealStart,
		onSearchChange,
		onNext,
		onBack,
		onSubmitTerms
	}: Props = $props();

	const ARTISTS_TITLE = '좋아하는 아티스트를 골라주세요.';
	const TERMS_TITLE = '서비스 이용에 동의해 주세요.';

	const INTRO_SEQUENCES: TypewriterSequence[] = [
		{ text: 'INDIG에 오신것을 환영합니다.', deleteAfter: true, pauseAfter: 900 },
		{ text: ARTISTS_TITLE, deleteAfter: false }
	];

	const REVEAL_REMAINING_CHARS = 3;
	const initialSkipIntro = untrack(() => skipIntro);
	const initialStep = untrack(() => step);

	let revealTriggered = $state(false);
	let searchOpen = $state(false);
	let lastStep = initialStep;
	let stepTransitionText = $state<string | undefined>(
		initialSkipIntro ? (initialStep === 'terms' ? TERMS_TITLE : ARTISTS_TITLE) : undefined
	);

	const hasSelection = $derived(selectedCount > 0);
	const isDocked = $derived(initialSkipIntro || revealed);
	const isTermsStep = $derived(step === 'terms');

	$effect(() => {
		if (step === lastStep) return;
		lastStep = step;
		if (step === 'terms') {
			searchOpen = false;
		}
		stepTransitionText = step === 'terms' ? TERMS_TITLE : ARTISTS_TITLE;
	});

	function triggerRevealOnce() {
		if (revealTriggered) return;
		revealTriggered = true;
		onRevealStart();
	}

	function handleTypeProgress(progress: TypewriterProgress) {
		if (
			progress.sequenceIndex === INTRO_SEQUENCES.length - 1 &&
			!progress.deleting &&
			progress.charIndex >= Math.max(1, progress.textLength - REVEAL_REMAINING_CHARS)
		) {
			triggerRevealOnce();
		}
	}

	function handleTypeComplete() {
		triggerRevealOnce();
	}
</script>

<!-- PC 전용 상단 히어로 헤더: 중앙 타이핑 -> 위쪽 좌측 도킹 + 단계 전환 타이핑 + 우측 검색/다음으로 (순수 렌더링) -->
<header class="pc-welcome-hero" class:is-docked={isDocked} class:is-scrolled={scrolled}>
	<div class="pc-welcome-hero-inner">
		<div class="hero-title-track">
			<div
				class="hero-title-stage"
				class:is-visible={initialSkipIntro || splashReady}
				class:is-docked={isDocked}
			>
				<TypewriterTitle
					as="h1"
					sequences={INTRO_SEQUENCES}
					typingSpeed={58}
					deleteSpeed={26}
					startDelay={140}
					pauseBeforeDelete={900}
					autoLoop={false}
					naturalVariance={true}
					hideCaretOnComplete={true}
					startCompleted={initialSkipIntro}
					transitionText={stepTransitionText}
					paused={!splashReady}
					class="pc-welcome-typewriter-root"
					textClassName="pc-welcome-typewriter-track"
					onProgress={handleTypeProgress}
					onComplete={handleTypeComplete}
				/>
			</div>
		</div>

		{#if isDocked}
			<div class="pc-top-right-reveal" class:is-skip={initialSkipIntro}>
				<div class="pc-top-right-switcher">
					<!-- 1단계 컨트롤: 검색창 + 다음으로 -->
					<div
						class="pc-top-right-controls"
						class:is-hidden-left={isTermsStep}
						role="region"
						aria-label="검색 및 다음 단계"
						aria-hidden={isTermsStep || undefined}
						inert={isTermsStep ? true : undefined}
					>
						<div class="pc-search-slot">
							<FdContentSearchInput
								value={searchQuery}
								bind:open={searchOpen}
								label="아티스트 검색"
								placeholder="아티스트를 검색하세요..."
								maxlength={SEARCH_QUERY_MAX_LENGTH}
								oninput={(val) => onSearchChange(val)}
								aria-label="아티스트 검색"
							/>
						</div>

						<div class="pc-btn-slot">
							<FdButton
								class="pc-action-btn"
								color={hasSelection ? 'var(--white)' : 'var(--surface)'}
								hoverColor={hasSelection ? 'var(--white-2)' : 'var(--surface)'}
								pressColor={hasSelection ? 'var(--white-3)' : 'var(--surface)'}
								waveColor={hasSelection ? 'var(--white)' : 'var(--surface-2)'}
								textColor={hasSelection ? 'var(--bg)' : 'var(--muted)'}
								disabled={!hasSelection || isSubmitting || isTermsStep}
								onclick={onNext}
							>
								다음으로
							</FdButton>
						</div>
					</div>

					<!-- 2단계 컨트롤: 이전으로 + 시작하기 -->
					<div
						class="pc-top-right-controls"
						class:is-hidden-right={!isTermsStep}
						role="region"
						aria-label="이전 단계 및 가입 시작"
						aria-hidden={!isTermsStep || undefined}
						inert={!isTermsStep ? true : undefined}
					>
						<div class="pc-btn-slot">
							<FdButton
								class="pc-action-btn"
								color="var(--surface)"
								hoverColor="var(--surface-2)"
								pressColor="var(--surface-3)"
								waveColor="var(--line-wave)"
								textColor="var(--fg)"
								disabled={isSubmitting || !isTermsStep}
								onclick={onBack}
							>
								이전으로
							</FdButton>
						</div>

						<div class="pc-btn-slot">
							<FdButton
								class="pc-action-btn"
								color={canSubmitTerms ? 'var(--white)' : 'var(--surface)'}
								hoverColor={canSubmitTerms ? 'var(--white-2)' : 'var(--surface)'}
								pressColor={canSubmitTerms ? 'var(--white-3)' : 'var(--surface)'}
								waveColor={canSubmitTerms ? 'var(--white)' : 'var(--surface-2)'}
								textColor={canSubmitTerms ? 'var(--bg)' : 'var(--muted)'}
								disabled={!canSubmitTerms || isSubmitting || !isTermsStep}
								onclick={onSubmitTerms}
							>
								{isSubmitting ? '처리 중...' : '시작하기'}
							</FdButton>
						</div>
					</div>
				</div>
			</div>
		{/if}
	</div>
</header>

<style>
	.pc-welcome-hero {
		position: sticky;
		top: 0;
		z-index: 30;
		width: 100%;
		background: transparent;
		border-bottom: var(--thin-border);
		border-bottom-color: transparent;
		transition: border-bottom-color 0.24s ease;
	}

	/* 정적 backdrop-filter를 의사 요소에 고정하고 opacity만 페이드해 매 프레임 블러 재컴파일 방지 */
	.pc-welcome-hero::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		opacity: 0;
		transition: opacity 0.55s ease;
	}

	.pc-welcome-hero.is-docked::before {
		opacity: 1;
	}

	.pc-welcome-hero.is-docked.is-scrolled {
		border-bottom: var(--thin-border);
	}

	.pc-welcome-hero-inner {
		position: relative;
		width: 100%;
		max-width: 100%;
		padding: 1.35rem var(--content-padding-x);
		box-sizing: border-box;
		display: flex;
		align-items: center;
	}

	.pc-top-right-reveal {
		position: absolute;
		top: 50%;
		right: var(--content-padding-x);
		transform: translate3d(0, -50%, 0);
		z-index: 20;
		animation: pc-controls-reveal 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both;
	}

	.pc-top-right-reveal.is-skip {
		animation: none;
	}

	.pc-top-right-switcher {
		display: grid;
		align-items: center;
		justify-items: end;
	}

	.pc-top-right-controls {
		grid-column: 1;
		grid-row: 1;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.65rem;
		opacity: 1;
		transform: translate3d(0, 0, 0);
		transition:
			opacity 0.4s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.44s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-top-right-controls.is-hidden-left {
		opacity: 0;
		transform: translate3d(-26px, 0, 0);
		pointer-events: none;
	}

	.pc-top-right-controls.is-hidden-right {
		opacity: 0;
		transform: translate3d(26px, 0, 0);
		pointer-events: none;
	}

	.pc-search-slot,
	.pc-btn-slot {
		display: inline-flex;
		align-items: center;
	}

	.pc-search-slot {
		margin: -12px;
	}

	.pc-btn-slot :global(.fd-wrap) {
		margin: calc(-1 * var(--fd-i-inset, 0px));
		transition: opacity 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-btn-slot :global(.fd-body) {
		transition: color 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-top-right-controls :global(button.pc-action-btn) {
		font-size: 0.88rem !important;
		font-weight: var(--fw-semibold) !important;
		letter-spacing: -0.015em;
		white-space: nowrap;
		padding: 0 1.2rem !important;
		height: 38px !important;
		transition: color 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hero-title-track {
		position: relative;
		z-index: 30;
		width: 100%;
		container-type: inline-size;
		display: flex;
		justify-content: flex-start;
		pointer-events: none;
	}

	.hero-title-stage {
		width: fit-content;
		max-width: 100%;
		display: flex;
		align-items: center;
		justify-content: flex-start;
		text-align: left;
		opacity: 0;
		transform: translate3d(calc(50cqw - 50%), calc(42dvh - 50%), 0);
		transition:
			opacity 0.45s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.92s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hero-title-stage:not(.is-docked) {
		will-change: transform, opacity;
	}

	.hero-title-stage.is-visible {
		opacity: 1;
	}

	.hero-title-stage.is-docked {
		transform: translate3d(0, 0, 0);
	}

	.hero-title-stage :global(.pc-welcome-typewriter-root) {
		container-type: normal;
		width: auto;
		justify-content: flex-start;
		font-family: var(--font-sans);
		color: var(--white);
		letter-spacing: -0.03em;
		margin: 0;
	}

	.hero-title-stage :global(.pc-welcome-typewriter-track) {
		font-size: clamp(2.1rem, 3.8cqi, 3.15rem) !important;
		font-weight: var(--fw-bold);
		line-height: 1.2;
	}

	@keyframes pc-controls-reveal {
		from {
			opacity: 0;
			transform: translate3d(0, calc(-50% - 10px), 0);
		}
		to {
			opacity: 1;
			transform: translate3d(0, -50%, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pc-top-right-reveal {
			animation: none;
		}
		.pc-top-right-controls,
		.pc-welcome-hero,
		.pc-welcome-hero::before,
		.hero-title-stage {
			transition: none;
		}
	}
</style>
