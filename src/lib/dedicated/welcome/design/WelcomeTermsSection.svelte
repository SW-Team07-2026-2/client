<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import AnimatedCheckbox from '#lib/common/design/AnimatedCheckbox.svelte';
	import { Accordion, AccordionItem } from '#lib/common/design/accordion';
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import type { TermsItem, WelcomeAgreementsMap } from '../welcome';

	interface Props {
		/** 약관 목록 */
		termsList: TermsItem[];
		/** 항목별 동의 여부 맵 */
		agreements: WelcomeAgreementsMap;
	}

	let {
		termsList,
		agreements = $bindable<WelcomeAgreementsMap>({})
	}: Props = $props();

	const openedTerms = new SvelteSet<number>();

	const isAllAgreed = $derived(
		termsList.length > 0 && termsList.every((term) => agreements[term.termsId] === true)
	);

	function toggleAllAgreements() {
		const targetState = !isAllAgreed;
		const next: WelcomeAgreementsMap = {};
		for (const term of termsList) {
			next[term.termsId] = targetState;
		}
		agreements = next;
	}

	function toggleTerm(termsId: number) {
		agreements = {
			...agreements,
			[termsId]: !agreements[termsId]
		};
	}

	function getTermHint(term: TermsItem): string {
		const base = term.required
			? '인디그 서비스 이용을 위해 반드시 동의가 필요합니다.'
			: '동의하지 않아도 서비스를 이용할 수 있습니다.';
		const rawVer = term.version?.trim();
		if (!rawVer) return base;
		const normalizedVer = /^v/i.test(rawVer) ? rawVer : `v${rawVer}`;
		return `${base} (${normalizedVer})`;
	}
</script>

<!-- 웰컴 약관 동의 섹션: AnimatedCheckbox + Accordion + MarkdownViewer (순수 렌더링) -->
<section class="welcome-terms-section" aria-label="서비스 이용 약관 동의">
	<div class="terms-container">
		<!-- 1. 전체 동의 카드 -->
		<div
			class="agree-all-card"
			class:is-checked={isAllAgreed}
			role="button"
			tabindex="0"
			onclick={toggleAllAgreements}
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					toggleAllAgreements();
				}
			}}
		>
			<div
				class="checkbox-col"
				role="presentation"
				onclick={(e) => e.stopPropagation()}
			>
				<AnimatedCheckbox
					checked={isAllAgreed}
					size={20}
					checkAnimation="draw"
					ariaLabel="전체 동의하기"
					onChange={toggleAllAgreements}
				/>
			</div>
			<div class="agree-all-copy">
				<span class="agree-all-title">전체 동의하기</span>
				<span class="agree-all-desc">필수 및 선택 약관에 모두 동의합니다.</span>
			</div>
		</div>

		<!-- 2. 개별 약관 아코디언 목록 -->
		<div class="terms-accordion-wrap">
			<Accordion multiple={true}>
				{#each termsList as term (term.termsId)}
					{@const checked = Boolean(agreements[term.termsId])}
					{@const hasContent = Boolean(term.content && term.content.trim().length > 0)}
					<div class="term-row-shell" class:is-checked={checked}>
						<div class="term-checkbox-col">
							<AnimatedCheckbox
								{checked}
								size={19}
								checkAnimation="draw"
								ariaLabel={`${term.required ? '필수' : '선택'} ${term.title}`}
								onChange={() => toggleTerm(term.termsId)}
							/>
						</div>

						<div class="term-accordion-col">
							{#if hasContent}
								<AccordionItem
									value={String(term.termsId)}
									title={term.title}
									onToggle={(expanded) => {
										if (expanded) openedTerms.add(term.termsId);
									}}
								>
									{#snippet header()}
										<div class="term-header-copy">
											<span class="term-title-line">
												<span class="term-badge" class:is-required={term.required}>
													{term.required ? '필수' : '선택'}
												</span>
												<span class="term-title">{term.title}</span>
											</span>
											<span class="term-subtitle">{getTermHint(term)}</span>
										</div>
									{/snippet}

									<div class="term-markdown-box">
										{#if openedTerms.has(term.termsId)}
											<MarkdownViewer content={term.content} class="welcome-terms-md" />
										{/if}
									</div>
								</AccordionItem>
							{:else}
								<button
									type="button"
									class="term-static-trigger"
									onclick={() => toggleTerm(term.termsId)}
								>
									<div class="term-header-copy">
										<span class="term-title-line">
											<span class="term-badge" class:is-required={term.required}>
												{term.required ? '필수' : '선택'}
											</span>
											<span class="term-title">{term.title}</span>
										</span>
										<span class="term-subtitle">{getTermHint(term)}</span>
									</div>
								</button>
							{/if}
						</div>
					</div>
				{/each}
			</Accordion>
		</div>
	</div>
</section>

<style>
	.welcome-terms-section {
		width: 100%;
		padding: 1.5rem var(--content-padding-x) 4rem;
		box-sizing: border-box;
	}

	.terms-container {
		width: 100%;
		max-width: 660px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	/* 전체 동의 카드 (레퍼런스 하단 보더 카드 스타일) */
	.agree-all-card {
		width: 100%;
		padding: 1.1rem 1.25rem;
		box-sizing: border-box;
		border-radius: 14px;
		border: 1px solid color-mix(in srgb, var(--white) 14%, transparent);
		background: color-mix(in srgb, var(--surface-dim) 45%, transparent);
		display: flex;
		align-items: flex-start;
		gap: 0.9rem;
		cursor: pointer;
		outline: none;
		user-select: none;
		transition:
			border-color 0.24s ease,
			background-color 0.24s ease;
	}

	.agree-all-card:hover {
		border-color: color-mix(in srgb, var(--white) 28%, transparent);
		background: color-mix(in srgb, var(--surface-dim) 72%, transparent);
	}

	.agree-all-card.is-checked {
		border-color: color-mix(in srgb, var(--white) 34%, transparent);
		background: color-mix(in srgb, var(--surface) 58%, transparent);
	}

	.agree-all-card:focus-visible {
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--white) 32%, transparent);
	}

	.checkbox-col {
		padding-top: 2px;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
	}

	.agree-all-copy {
		display: flex;
		flex-direction: column;
		gap: 0.26rem;
		min-width: 0;
	}

	.agree-all-title {
		font-size: 1rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
		line-height: 1.35;
	}

	.agree-all-desc {
		font-size: 0.86rem;
		color: var(--muted);
		line-height: 1.45;
	}

	/* 개별 약관 아코디언 목록 */
	.terms-accordion-wrap {
		width: 100%;
		display: flex;
		flex-direction: column;
	}

	.term-row-shell {
		width: 100%;
		display: flex;
		align-items: flex-start;
		gap: 0.9rem;
		padding: 0 0.25rem;
		box-sizing: border-box;
		border-bottom: var(--thin-border);
	}

	.term-row-shell:last-child {
		border-bottom: none;
	}

	.term-checkbox-col {
		padding-top: 1.12rem;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
	}

	.term-accordion-col {
		flex: 1 1 auto;
		min-width: 0;
	}

	/* 내부 AccordionItem의 중복 하단 보더 제거 (term-row-shell이 전체 폭 보더 담당) */
	.term-accordion-col :global(.accordion-item) {
		border-bottom: none;
	}

	.term-accordion-col :global(.accordion-trigger) {
		padding: 1rem 0.15rem;
		align-items: flex-start;
	}

	.term-accordion-col :global(.accordion-trigger:hover:not(:disabled) .accordion-title) {
		text-decoration: none;
	}

	.term-accordion-col :global(.accordion-chevron) {
		margin-top: 0.2rem;
	}

	.term-accordion-col :global(.accordion-content) {
		padding: 0 0 1.1rem;
	}

	.term-static-trigger {
		width: 100%;
		padding: 1rem 0.15rem;
		border: none;
		background: transparent;
		text-align: left;
		cursor: pointer;
		font: inherit;
		color: inherit;
	}

	.term-header-copy {
		display: flex;
		flex-direction: column;
		gap: 0.24rem;
		min-width: 0;
	}

	.term-title-line {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.term-badge {
		display: inline-flex;
		align-items: center;
		padding: 0.12rem 0.46rem;
		border-radius: 6px;
		font-size: 0.72rem;
		font-weight: var(--fw-semibold);
		line-height: 1.3;
		background: var(--surface);
		color: var(--muted);
		flex-shrink: 0;
	}

	.term-badge.is-required {
		background: color-mix(in srgb, var(--white) 14%, transparent);
		color: var(--white);
	}

	.term-title {
		font-size: 0.96rem;
		font-weight: var(--fw-semibold);
		color: var(--white-2);
		letter-spacing: -0.015em;
		line-height: 1.4;
		transition: color 0.18s ease;
	}

	.term-row-shell.is-checked .term-title {
		color: var(--white);
	}

	.term-subtitle {
		font-size: 0.84rem;
		font-weight: var(--fw-regular);
		color: var(--muted);
		line-height: 1.45;
	}

	/* 펼쳐진 마크다운 약관 본문 박스 */
	.term-markdown-box {
		margin-top: 0.25rem;
		padding: 1rem 1.1rem;
		max-height: 260px;
		overflow-y: auto;
		border-radius: 12px;
		border: var(--thin-border);
		background: color-mix(in srgb, var(--surface-dim-2) 78%, transparent);
		color-scheme: dark;
		scrollbar-width: thin;
		scrollbar-color: var(--line) transparent;
	}

	.term-markdown-box :global(.welcome-terms-md) {
		font-size: 0.84rem;
		line-height: 1.65;
		color: var(--muted);
	}

	.term-markdown-box :global(.welcome-terms-md .md-h2),
	.term-markdown-box :global(.welcome-terms-md .md-h3),
	.term-markdown-box :global(.welcome-terms-md strong) {
		color: var(--fg);
	}

	@media (max-width: 900px) {
		.welcome-terms-section {
			padding: 1.1rem var(--content-padding-x-mobile) 2rem;
		}

		.agree-all-card {
			padding: 1rem 1.05rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.agree-all-card,
		.term-title {
			transition: none;
		}
	}
</style>
