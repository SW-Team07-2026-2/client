<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { TermsCode, TermsItem } from '#lib/auth';
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import { ArrowLeftIcon } from '#lib/common/design/icon';
	import { SmoothTab, type SmoothTabItem } from '#lib/common/design/smooth_tab';
	import { TERMS_TAB_LABELS } from '../logic/termsPage.svelte';

	interface Props {
		terms: TermsItem[];
		activeTerm: TermsItem | null;
		isLoading: boolean;
		errorMessage: string | null;
		onSelect: (code: TermsCode) => void;
		onRetry: () => void;
		onBack: () => void;
	}

	let { terms, activeTerm, isLoading, errorMessage, onSelect, onRetry, onBack }: Props = $props();

	const visitedTabCodes = new SvelteSet<string>();

	$effect.pre(() => {
		if (activeTerm?.code) {
			visitedTabCodes.add(activeTerm.code);
		}
	});

	const tabItems = $derived<SmoothTabItem[]>(
		terms.map((term) => ({
			id: term.code,
			title: TERMS_TAB_LABELS[term.code] ?? term.title
		}))
	);

	function handleTabChange(tabId: string) {
		onSelect(tabId as TermsCode);
	}
</script>

<!-- 약관 전문 열람 페이지 순수 렌더링 뷰 (비로그인 공개 · 공용 SmoothTab 스와이프 탭) -->
<main class="terms-page">
	<header class="terms-top">
		<button type="button" class="terms-back" aria-label="이전으로 돌아가기" onclick={onBack}>
			<ArrowLeftIcon size={20} strokeWidth={2} />
		</button>
		<h1>약관 및 정책</h1>
		<span class="terms-top-spacer" aria-hidden="true"></span>
	</header>

	<section class="terms-body" aria-live="polite">
		{#if isLoading}
			<p class="terms-note">약관을 불러오는 중입니다...</p>
		{:else if errorMessage}
			<div class="terms-note">
				<p>{errorMessage}</p>
				<button type="button" class="terms-retry" onclick={onRetry}>다시 시도</button>
			</div>
		{:else if terms.length > 0}
			<SmoothTab
				items={tabItems}
				value={activeTerm?.code}
				onChange={handleTabChange}
				label="약관 종류"
				class="terms-smooth-tab"
			>
				{#snippet panel(item, index)}
					{@const term = terms[index]}
					{#if term}
						<div class="terms-panel">
							<div class="terms-meta">
								<span class="terms-chip">{term.version}</span>
								<span class="terms-chip">{term.required ? '필수' : '선택'}</span>
							</div>
							{#if visitedTabCodes.has(term.code) || activeTerm?.code === term.code}
								<MarkdownViewer content={term.content} />
							{/if}
						</div>
					{/if}
				{/snippet}
			</SmoothTab>
		{:else}
			<p class="terms-note">표시할 약관이 없습니다.</p>
		{/if}
	</section>

	<footer class="terms-foot">© INDIG</footer>
</main>

<style>
	/* 진입: 블러가 걷히면서 투명도가 올라오는 최소한의 페이드인 */
	@keyframes terms-blur-in {
		from {
			opacity: 0;
			filter: blur(8px);
		}
		to {
			opacity: 1;
			filter: blur(0);
		}
	}

	.terms-page {
		min-height: 100dvh;
		max-width: 46rem;
		margin: 0 auto;
		padding: max(1rem, env(safe-area-inset-top, 0px)) 1.25rem
			max(2rem, calc(1rem + env(safe-area-inset-bottom, 0px)));
		box-sizing: border-box;
		color: var(--fg);
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		animation: terms-blur-in 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.terms-top {
		display: grid;
		grid-template-columns: 40px minmax(0, 1fr) 40px;
		align-items: center;
		gap: 0.5rem;
	}

	.terms-top h1 {
		margin: 0;
		text-align: center;
		font-size: 1.05rem;
		font-weight: var(--fw-bold);
		letter-spacing: -0.02em;
		color: var(--white);
	}

	.terms-top-spacer {
		width: 40px;
		height: 40px;
	}

	.terms-back {
		width: 40px;
		height: 40px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--fg);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: background-color 0.16s ease;
	}

	.terms-back:hover {
		background: var(--surface-2);
	}

	.terms-body {
		flex: 1;
		min-width: 0;
	}

	.terms-panel {
		padding-top: 0.25rem;
	}

	.terms-meta {
		display: flex;
		gap: 0.4rem;
		margin-bottom: 0.9rem;
	}

	.terms-chip {
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.74rem;
		font-weight: var(--fw-medium);
	}

	.terms-note {
		margin: 3rem 0;
		text-align: center;
		color: var(--muted);
		font-size: 0.9rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
	}

	.terms-retry {
		height: 34px;
		padding: 0 1rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--fg);
		font: inherit;
		font-size: 0.82rem;
		cursor: pointer;
	}

	.terms-foot {
		text-align: center;
		color: var(--muted);
		font-size: 0.75rem;
	}

	@media (max-width: 46rem) {
		:global(.terms-smooth-tab .smooth-tab-bar-scroll) {
			max-width: none;
			width: calc(100% + 2.5rem);
			margin-inline: -1.25rem;
			padding-left: 1.25rem;
			box-sizing: border-box;
			scroll-padding-inline: 1.25rem;
		}

		:global(.terms-smooth-tab .smooth-tab-bar-scroll::after) {
			content: '';
			flex: 0 0 1.25rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.terms-page {
			animation: none;
		}
	}
</style>
