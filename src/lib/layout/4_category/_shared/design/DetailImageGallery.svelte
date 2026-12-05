<script lang="ts">
	import { ChevronRightIcon } from '#lib/common/design/icon';

	interface Props {
		/** 상세 이미지 URL 목록 */
		imageUrls?: readonly string[];
		/** 이미지 alt 텍스트용 상품/공연명 */
		itemName?: string;
		/** 섹션 제목 (기본 '상세 이미지') */
		title?: string;
		/** 접근성 라벨 */
		ariaLabel?: string;
		/** 이미지 장수 배지 표시 여부 (기본 true) */
		showCount?: boolean;
	}

	let {
		imageUrls = [],
		itemName = '',
		title = '상세 이미지',
		ariaLabel = '상세 이미지',
		showCount = true
	}: Props = $props();

	let sectionEl = $state<HTMLElement | null>(null);
	let stackEl = $state<HTMLDivElement | null>(null);
	let expanded = $state(false);
	let isOverflowing = $state(false);

	const urlsKey = $derived(imageUrls.join('\n'));

	function getCollapsedThreshold(): number {
		if (typeof window === 'undefined') return 480;
		return Math.round(Math.max(360, Math.min(520, window.innerHeight * 0.56)));
	}

	function measureOverflow() {
		if (!stackEl) {
			isOverflowing = false;
			return;
		}
		const threshold = getCollapsedThreshold();
		isOverflowing = stackEl.scrollHeight > threshold + 24;
	}

	// 다른 상품/공연/판본으로 전환되면 접힘 상태 초기화
	$effect(() => {
		void urlsKey;
		expanded = false;
	});

	$effect(() => {
		const el = stackEl;
		if (!el || imageUrls.length === 0) {
			isOverflowing = false;
			return;
		}
		measureOverflow();
		const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureOverflow) : null;
		ro?.observe(el);
		window.addEventListener('resize', measureOverflow, { passive: true });
		return () => {
			ro?.disconnect();
			window.removeEventListener('resize', measureOverflow);
		};
	});

	function handleToggle() {
		if (expanded) {
			expanded = false;
			if (sectionEl && typeof window !== 'undefined') {
				const rect = sectionEl.getBoundingClientRect();
				if (rect.top < 80) {
					sectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
				}
			}
		} else {
			expanded = true;
		}
	}
</script>

<!-- 상세 페이지 공용 하단 상세 이미지 갤러리 (화면 가로 꽉 채움 · 긴 이미지 상단 미리보기 + 자연스러운 하단 페이드 · 펼치기/접기, 순수 렌더링) -->
{#if imageUrls.length > 0}
	<section bind:this={sectionEl} class="detail-gallery-section" aria-label={ariaLabel}>
		<div class="section-head">
			<h2 class="section-title">{title}</h2>
			{#if showCount}
				<span class="section-count">{imageUrls.length}장</span>
			{/if}
		</div>

		<div class="detail-gallery-body">
			<div class="detail-gallery-viewport" class:is-collapsed={!expanded}>
				<div bind:this={stackEl} class="detail-gallery-stack">
					{#each imageUrls as url, idx (`${url}-${idx}`)}
						<img
							class="detail-gallery-img"
							src={url}
							alt={`${itemName || '상세'} 상세 이미지 ${idx + 1}`}
							loading={idx === 0 ? 'eager' : 'lazy'}
							decoding="async"
							onload={measureOverflow}
						/>
					{/each}
				</div>

				{#if isOverflowing && !expanded}
					<div class="detail-gallery-fade" aria-hidden="true"></div>
				{/if}
			</div>

			{#if isOverflowing}
				<div class="detail-gallery-toggle-wrap" class:is-overlaid={!expanded}>
					<button
						type="button"
						class="detail-gallery-toggle-btn"
						aria-expanded={expanded}
						onclick={handleToggle}
					>
						<span>{expanded ? '상세 이미지 접기' : '상세 이미지 펼치기'}</span>
						<span class="toggle-chevron" class:is-expanded={expanded} aria-hidden="true">
							<ChevronRightIcon size={16} />
						</span>
					</button>
				</div>
			{/if}
		</div>
	</section>
{/if}

<style>
	.detail-gallery-section {
		margin-top: 2.75rem;
		padding-top: 2rem;
		border-top: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 100%;
		scroll-margin-top: calc(var(--pc-header-height, 70px) + 16px);
	}

	.section-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.section-title {
		margin: 0;
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
	}

	.section-count {
		font-size: 0.82rem;
		color: var(--muted);
	}

	.detail-gallery-body {
		position: relative;
		width: 100%;
		display: flex;
		flex-direction: column;
	}

	.detail-gallery-viewport {
		position: relative;
		width: 100%;
		border-radius: 16px;
		overflow: hidden;
		background: var(--surface-dim-3);
	}

	.detail-gallery-viewport.is-collapsed {
		max-height: clamp(360px, 56vh, 520px);
	}

	.detail-gallery-stack {
		display: flex;
		flex-direction: column;
		width: 100%;
		gap: 0;
	}

	.detail-gallery-img {
		width: 100%;
		height: auto;
		display: block;
		background: var(--surface);
	}

	/* 접힘 상태 하단 자연스러운 페이드아웃 스크림 */
	.detail-gallery-fade {
		position: absolute;
		inset: auto 0 0 0;
		height: clamp(140px, 24vh, 210px);
		pointer-events: none;
		background: linear-gradient(
			to bottom,
			transparent 0%,
			color-mix(in srgb, var(--bg) 28%, transparent) 32%,
			color-mix(in srgb, var(--bg) 76%, transparent) 68%,
			var(--bg) 100%
		);
	}

	.detail-gallery-toggle-wrap {
		position: relative;
		z-index: 2;
		width: 100%;
		margin-top: 1rem;
		display: flex;
		justify-content: center;
	}

	.detail-gallery-toggle-wrap.is-overlaid {
		margin-top: -0.75rem;
	}

	.detail-gallery-toggle-btn {
		width: 100%;
		height: 48px;
		padding: 0 1.25rem;
		border-radius: 14px;
		border: var(--thin-border);
		background: color-mix(in srgb, var(--surface) 88%, var(--bg));
		color: var(--white-2);
		font: inherit;
		font-size: 0.92rem;
		font-weight: var(--fw-semibold);
		letter-spacing: -0.01em;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		cursor: pointer;
		transition:
			background-color 0.18s ease,
			border-color 0.18s ease,
			color 0.18s ease,
			transform 0.16s ease;
	}

	.detail-gallery-toggle-btn:hover {
		background: var(--surface-2);
		border-color: color-mix(in srgb, var(--white) 24%, transparent);
		color: var(--white);
	}

	.detail-gallery-toggle-btn:active {
		transform: scale(0.99);
	}

	.detail-gallery-toggle-btn:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--white) 75%, transparent);
		outline-offset: 3px;
	}

	.toggle-chevron {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transform: rotate(90deg);
		transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.toggle-chevron.is-expanded {
		transform: rotate(-90deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.detail-gallery-toggle-btn,
		.toggle-chevron {
			transition: none;
		}
	}
</style>
