<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import TypewriterTitle, {
		type TypewriterProgress,
		type TypewriterSequence
	} from '#lib/common/design/TypewriterTitle.svelte';
	import SearchIcon from '#lib/common/design/icon/SearchIcon.svelte';
	import { createLetterLimitMotion } from '#lib/common/logic/letterLimitMotion';
	import { SEARCH_QUERY_MAX_LENGTH } from '#lib/layout/3_content_section/logic/contentSection.svelte';
	import type { WelcomeStep } from '../../welcome';

	interface Props {
		step: WelcomeStep;
		splashReady: boolean;
		revealed: boolean;
		scrolled?: boolean;
		skipIntro?: boolean;
		searchQuery: string;
		onRevealStart: () => void;
		onSearchChange: (value: string) => void;
	}

	let {
		step,
		splashReady,
		revealed,
		scrolled = false,
		skipIntro = false,
		searchQuery,
		onRevealStart,
		onSearchChange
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
	let lastStep = initialStep;
	let stepTransitionText = $state<string | undefined>(
		initialSkipIntro ? (initialStep === 'terms' ? TERMS_TITLE : ARTISTS_TITLE) : undefined
	);

	let searchIconRef = $state<ReturnType<typeof SearchIcon> | undefined>(undefined);
	let searchInputEl = $state<HTMLInputElement | undefined>(undefined);
	let searchMirrorEl = $state<HTMLDivElement | undefined>(undefined);
	let searchPileEl = $state<HTMLDivElement | undefined>(undefined);

	const letterMotion = createLetterLimitMotion({
		getInput: () => searchInputEl,
		getMirror: () => searchMirrorEl,
		getFillCircle: () => undefined,
		getMeterSvg: () => undefined,
		getCountEl: () => undefined,
		getSendWrap: () => undefined,
		getPileEl: () => searchPileEl
	});

	function portalToBody(node: HTMLElement) {
		document.body.appendChild(node);
		return {
			destroy() {
				node.remove();
			}
		};
	}

	onDestroy(() => {
		letterMotion.destroy();
	});

	const isDocked = $derived(initialSkipIntro || revealed);
	const isTermsStep = $derived(step === 'terms');

	$effect(() => {
		if (step === lastStep) return;
		lastStep = step;
		if (step === 'terms') {
			searchInputEl?.blur();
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

	function handleSearchInput(e: Event & { currentTarget: HTMLInputElement }) {
		const field = e.currentTarget;
		let v = field.value;
		if (v.length > SEARCH_QUERY_MAX_LENGTH) {
			const caret = field.selectionStart ?? SEARCH_QUERY_MAX_LENGTH;
			const extra = v.slice(SEARCH_QUERY_MAX_LENGTH);
			v = v.slice(0, SEARCH_QUERY_MAX_LENGTH);
			field.value = v;
			if (document.activeElement === field) {
				const pos = Math.min(caret, SEARCH_QUERY_MAX_LENGTH);
				field.setSelectionRange(pos, pos);
			}
			letterMotion.drop(extra, v);
		}
		onSearchChange(v);
	}
</script>

<!-- 모바일 검색어 최대 글자수 초과 낙하 파티클 컨테이너 (MbContentHeader와 동일) -->
<div bind:this={searchPileEl} use:portalToBody class="mb-search-ll-pile" aria-hidden="true"></div>

<!-- 모바일 전용 상단 히어로 헤더: 중앙 타이핑 -> 위쪽 좌측 도킹 + 단계 전환 타이핑 + 검색창 슬라이드 퇴장 (순수 렌더링) -->
<header class="mb-welcome-hero" class:is-docked={isDocked} class:is-scrolled={scrolled}>
	<div class="mb-welcome-hero-inner" class:is-terms={isTermsStep}>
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
					class="mb-welcome-typewriter-root"
					textClassName="mb-welcome-typewriter-track"
					onProgress={handleTypeProgress}
					onComplete={handleTypeComplete}
				/>
			</div>
		</div>

		<div class="mb-search-collapse" class:is-collapsed={isTermsStep}>
			<div class="mb-search-collapse-inner">
				<form
					class="mb-search-box"
					class:is-visible={isDocked && !isTermsStep}
					class:is-exiting-left={isDocked && isTermsStep}
					aria-hidden={!isDocked || isTermsStep}
					inert={!isDocked || isTermsStep ? true : undefined}
					onpointerdown={(e) => {
						if (!(e.target as HTMLElement | null)?.closest?.('.mb-search-clear')) {
							searchIconRef?.play();
						}
					}}
					onsubmit={(e) => {
						e.preventDefault();
						searchIconRef?.play();
						searchInputEl?.blur();
					}}
				>
					<span class="mb-search-icon" aria-hidden="true">
						<SearchIcon bind:this={searchIconRef} size={17} strokeWidth={2} />
					</span>
					<div class="mb-search-input-wrap">
						<input
							bind:this={searchInputEl}
							type="search"
							class="mb-search-input"
							value={searchQuery}
							placeholder="아티스트 검색"
							aria-label="아티스트 검색"
							oninput={handleSearchInput}
						/>
						<div bind:this={searchMirrorEl} class="mb-search-mirror" aria-hidden="true"></div>
					</div>
					{#if searchQuery.length > 0}
						<button
							type="button"
							class="mb-search-clear"
							onclick={() => onSearchChange('')}
							aria-label="검색어 지우기"
						>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
								<path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
							</svg>
						</button>
					{/if}
				</form>
			</div>
		</div>
	</div>
</header>

<style>
	.mb-welcome-hero {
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
	.mb-welcome-hero::before {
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

	.mb-welcome-hero.is-docked::before {
		opacity: 1;
	}

	.mb-welcome-hero.is-docked.is-scrolled {
		border-bottom: var(--thin-border);
	}

	.mb-welcome-hero-inner {
		width: 100%;
		padding: calc(1.2rem + env(safe-area-inset-top, 0px)) var(--content-padding-x-mobile) 0.9rem;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.9rem;
		transition: gap 0.42s cubic-bezier(0.32, 0.72, 0, 1);
	}

	.mb-welcome-hero-inner.is-terms {
		gap: 0;
	}

	.hero-title-track {
		position: relative;
		z-index: 10;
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
		transform: translate3d(
			calc(50cqw - 50%),
			calc(50dvh - 50% - 1.2rem - env(safe-area-inset-top, 0px)),
			0
		);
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

	.hero-title-stage :global(.mb-welcome-typewriter-root) {
		container-type: normal;
		width: auto;
		justify-content: flex-start;
		font-family: var(--font-sans);
		color: var(--white);
		letter-spacing: -0.03em;
		margin: 0;
	}

	.hero-title-stage :global(.mb-welcome-typewriter-track) {
		font-size: clamp(1.63rem, 6.7cqi, 2.58rem) !important;
		font-weight: var(--fw-bold);
		line-height: 1.25;
	}

	.mb-search-collapse {
		width: 100%;
		display: grid;
		grid-template-rows: 1fr;
		transition: grid-template-rows 0.42s cubic-bezier(0.32, 0.72, 0, 1);
	}

	.mb-search-collapse.is-collapsed {
		grid-template-rows: 0fr;
	}

	.mb-search-collapse-inner {
		overflow: hidden;
		min-height: 0;
	}

	/* 모바일 메인 화면(MbContentHeader) 검색창 기반 둥근 사각형 스타일 */
	.mb-search-box {
		position: relative;
		z-index: 1;
		width: 100%;
		height: 42px;
		padding: 0 0.75rem;
		border-radius: 12px;
		background: var(--surface);
		border: var(--thin-border);
		display: flex;
		align-items: center;
		gap: 0.45rem;
		box-sizing: border-box;
		opacity: 0;
		transform: translate3d(0, 18px, 0);
		pointer-events: none;
		transition:
			opacity 0.42s cubic-bezier(0.32, 0.72, 0, 1),
			transform 0.46s cubic-bezier(0.32, 0.72, 0, 1);
	}

	.mb-search-box.is-visible {
		opacity: 1;
		transform: translate3d(0, 0, 0);
		pointer-events: auto;
	}

	.mb-search-box.is-exiting-left {
		opacity: 0;
		transform: translate3d(-44px, 0, 0);
		pointer-events: none;
	}

	.mb-search-icon {
		color: var(--muted);
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.mb-search-ll-pile {
		position: fixed;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		z-index: 250;
	}

	.mb-search-ll-pile :global(.ll-falling-char) {
		position: absolute;
		left: 0;
		top: 0;
		width: 20px;
		height: 24px;
		margin: -12px 0 0 -10px;
		text-align: center;
		font-size: 0.9rem;
		font-weight: var(--fw-medium);
		line-height: 24px;
		color: var(--danger);
		will-change: transform, opacity;
	}

	.mb-search-input-wrap {
		position: relative;
		flex: 1 1 0%;
		min-width: 0;
		height: 100%;
		display: flex;
		align-items: center;
	}

	.mb-search-input {
		width: 100%;
		height: 100%;
		min-width: 0;
		border: none;
		outline: none;
		background: transparent;
		color: var(--fg);
		font: inherit;
		font-size: 0.9rem;
		padding: 0;
		-webkit-appearance: none;
		appearance: none;
	}

	.mb-search-input::-webkit-search-decoration,
	.mb-search-input::-webkit-search-cancel-button,
	.mb-search-input::-webkit-search-results-button,
	.mb-search-input::-webkit-search-results-decoration {
		-webkit-appearance: none;
		appearance: none;
		display: none;
	}

	.mb-search-mirror {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		font: inherit;
		font-size: 0.9rem;
		white-space: pre;
		overflow: hidden;
		visibility: hidden;
		pointer-events: none;
	}

	.mb-search-input::placeholder {
		color: var(--muted);
	}

	.mb-search-clear {
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--fg);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		flex-shrink: 0;
	}

	.mb-search-clear svg {
		width: 12px;
		height: 12px;
	}

	@media (prefers-reduced-motion: reduce) {
		.mb-welcome-hero,
		.mb-welcome-hero::before,
		.mb-welcome-hero-inner,
		.hero-title-stage,
		.mb-search-collapse,
		.mb-search-box {
			transition: none;
		}
	}
</style>
