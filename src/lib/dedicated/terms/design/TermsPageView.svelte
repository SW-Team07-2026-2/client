<script lang="ts">
	import type { TermsCode, TermsItem } from '#lib/auth';
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import { ArrowLeftIcon } from '#lib/common/design/icon';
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
</script>

<!-- 약관 전문 열람 페이지 순수 렌더링 뷰 (비로그인 공개) -->
<main class="terms-page">
	<header class="terms-top">
		<button type="button" class="terms-back" aria-label="이전으로 돌아가기" onclick={onBack}>
			<ArrowLeftIcon size={20} strokeWidth={2} />
		</button>
		<h1>약관 및 정책</h1>
		<span class="terms-top-spacer" aria-hidden="true"></span>
	</header>

	{#if terms.length > 0}
		<div class="terms-tabs" role="tablist" aria-label="약관 종류">
			{#each terms as term (term.termsId)}
				<button
					type="button"
					role="tab"
					class="terms-tab"
					class:is-active={activeTerm?.code === term.code}
					aria-selected={activeTerm?.code === term.code}
					onclick={() => onSelect(term.code)}
				>
					{TERMS_TAB_LABELS[term.code] ?? term.title}
				</button>
			{/each}
		</div>
	{/if}

	<section class="terms-body" aria-live="polite">
		{#if isLoading}
			<p class="terms-note">약관을 불러오는 중입니다...</p>
		{:else if errorMessage}
			<div class="terms-note">
				<p>{errorMessage}</p>
				<button type="button" class="terms-retry" onclick={onRetry}>다시 시도</button>
			</div>
		{:else if activeTerm}
			<div class="terms-meta">
				<span class="terms-chip">{activeTerm.version}</span>
				<span class="terms-chip">{activeTerm.required ? '필수' : '선택'}</span>
			</div>
			{#key activeTerm.termsId}
				<MarkdownViewer content={activeTerm.content} />
			{/key}
		{:else}
			<p class="terms-note">표시할 약관이 없습니다.</p>
		{/if}
	</section>

	<footer class="terms-foot">© INDIG</footer>
</main>

<style>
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

	.terms-tabs {
		display: flex;
		gap: 0.5rem;
		overflow-x: auto;
		scrollbar-width: none;
		padding-bottom: 0.25rem;
	}

	.terms-tabs::-webkit-scrollbar {
		display: none;
	}

	.terms-tab {
		flex-shrink: 0;
		height: 34px;
		padding: 0 0.9rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.82rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.terms-tab:hover {
		background: var(--surface-2);
		color: var(--fg);
	}

	.terms-tab.is-active {
		background: var(--surface-3);
		color: var(--white);
	}

	.terms-body {
		flex: 1;
		min-width: 0;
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
</style>
