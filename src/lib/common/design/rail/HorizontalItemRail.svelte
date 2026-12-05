<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import { ChevronLeftIcon, ChevronRightIcon } from '#lib/common/design/icon';
	import {
		attachHorizontalRailMotion,
		type HorizontalRailController
	} from '#lib/common/logic/horizontalRailMotion';

	interface Props {
		/** 가로 레일에 표시할 아이템 배열 */
		items: readonly T[];
		/** 각 아이템의 고유 키 추출 함수 */
		getKey?: (item: T, index: number) => string | number;
		/** 섹션 상단 제목 (생략 시 헤더 미표시) */
		title?: string;
		/** 섹션 우측 보조 문구 또는 액션 슬롯 */
		headerAction?: Snippet;
		/** 아이템 카드 고정/최소 너비 (예: '188px', 'clamp(150px, 42vw, 200px)', 미지정 시 아이템 자체 크기 따름) */
		itemWidth?: string;
		/** 아이템 간격 (기본 '1rem') */
		gap?: string;
		/** 호버 리프트·그림자·LP 디스크 돌출 등이 잘리지 않도록 확보하는 상하 안전 여백 (기본 '24px') */
		safePadY?: string;
		/** 좌우 물결(공연)·부채꼴 펼침(앨범) 등이 첫/마지막 카드 끝에서 잘리지 않도록 확보하는 좌우 안전 여백 (기본 '16px') */
		safePadX?: string;
		/** 좌우 페이드 마스크 및 PC 좌우 이동 버튼 표시 여부 (기본 true) */
		showControls?: boolean;
		/** 좌우 가장자리 등장 애니메이션 활성화 여부 (기본 true) */
		animateItems?: boolean;
		/** 접근성 라벨 */
		ariaLabel?: string;
		/** 추가 CSS 클래스 */
		class?: string;
		/** 각 아이템 렌더링 스니펫 */
		item: Snippet<[T, number]>;
	}

	let {
		items,
		getKey = (_it: T, index: number) => index,
		title,
		headerAction,
		itemWidth,
		gap = '1rem',
		safePadY = '24px',
		safePadX = '16px',
		showControls = true,
		animateItems = true,
		ariaLabel,
		class: klass = '',
		item
	}: Props = $props();

	let scrollerEl = $state<HTMLDivElement | null>(null);
	let canScrollLeft = $state(false);
	let canScrollRight = $state(false);
	let railCtrl: HorizontalRailController | null = null;

	$effect(() => {
		const el = scrollerEl;
		if (!el) return;
		const ctrl = attachHorizontalRailMotion(el, {
			animateItems,
			onEdgeStateChange: (state) => {
				canScrollLeft = state.canScrollLeft;
				canScrollRight = state.canScrollRight;
			}
		});
		railCtrl = ctrl;
		return () => {
			if (railCtrl === ctrl) railCtrl = null;
			ctrl.destroy();
		};
	});

	function scrollByPage(dir: -1 | 1) {
		if (!scrollerEl) return;
		const step = Math.max(240, Math.round(scrollerEl.clientWidth * 0.72));
		if (railCtrl) {
			railCtrl.scrollBy(dir * step);
		} else {
			scrollerEl.scrollBy({ left: dir * step, behavior: 'smooth' });
		}
	}
</script>

<!-- 공용 가로 스크롤/스와이프 아이템 레일 (PC 휠 가로전환 · 모바일 각도 판별 & 상위 스와이프 차단 · 좌우 등장 모션, 순수 렌더링) -->
<section
	class="h-rail {klass}"
	aria-label={ariaLabel || title || '추천 아이템 목록'}
	data-no-page-swipe
>
	{#if title || headerAction}
		<div class="h-rail-header">
			{#if title}
				<h2 class="h-rail-title">{title}</h2>
			{/if}
			{#if headerAction}
				<div class="h-rail-header-action">
					{@render headerAction()}
				</div>
			{/if}
		</div>
	{/if}

	<div
		class="h-rail-viewport"
		style:--rail-gap={gap}
		style:--rail-pad-y={safePadY}
		style:--rail-pad-x={safePadX}
		style:--rail-item-width={itemWidth || 'auto'}
	>
		<!-- 좌우 부드러운 페이드 스크림 (스크롤 가능 여부에 따라 opacity 자연 전환) -->
		<div class="h-rail-fade is-left" class:is-visible={canScrollLeft} aria-hidden="true"></div>
		<div class="h-rail-fade is-right" class:is-visible={canScrollRight} aria-hidden="true"></div>

		{#if showControls}
			<button
				type="button"
				class="h-rail-arrow is-left"
				class:is-visible={canScrollLeft}
				tabindex={canScrollLeft ? 0 : -1}
				aria-hidden={!canScrollLeft || undefined}
				aria-label="이전 항목으로 스크롤"
				onclick={() => scrollByPage(-1)}
			>
				<ChevronLeftIcon size={18} />
			</button>
		{/if}

		<div
			bind:this={scrollerEl}
			class="h-rail-scroller"
			data-no-page-swipe
		>
			<div class="h-rail-track" data-rail-track>
				{#each items as entry, idx (getKey(entry, idx))}
					<div class="h-rail-item" data-rail-item>
						{@render item(entry, idx)}
					</div>
				{/each}
			</div>
		</div>

		{#if showControls}
			<button
				type="button"
				class="h-rail-arrow is-right"
				class:is-visible={canScrollRight}
				tabindex={canScrollRight ? 0 : -1}
				aria-hidden={!canScrollRight || undefined}
				aria-label="다음 항목으로 스크롤"
				onclick={() => scrollByPage(1)}
			>
				<ChevronRightIcon size={18} />
			</button>
		{/if}
	</div>
</section>

<style>
	.h-rail {
		position: relative;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.h-rail-header {
		position: relative;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.h-rail-title {
		margin: 0;
		font-size: 1.08rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
	}

	.h-rail-header-action {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
	}

	.h-rail-viewport {
		position: relative;
		width: 100%;
	}

	/* 좌우 가장자리 부드러운 페이드 스크림 (opacity 전환으로 자연스럽게 등장·소멸) */
	.h-rail-fade {
		position: absolute;
		top: 0;
		bottom: 0;
		width: calc(44px + var(--rail-pad-x, 16px));
		z-index: 4;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.h-rail-fade.is-visible {
		opacity: 1;
	}

	.h-rail-fade.is-left {
		left: calc(var(--rail-pad-x, 16px) * -1 - 2px);
		background: linear-gradient(to right, var(--bg) 28%, transparent 100%);
	}

	.h-rail-fade.is-right {
		right: calc(var(--rail-pad-x, 16px) * -1 - 2px);
		background: linear-gradient(to left, var(--bg) 28%, transparent 100%);
	}

	/* 상하·좌우 안전 여백 + 음수 마진으로 호버 돌출·물결·부채꼴 펼침 클리핑 없이 자연스러운 정렬 유지 */
	.h-rail-scroller {
		display: flex;
		align-items: stretch;
		gap: var(--rail-gap, 1rem);
		overflow-x: auto;
		overflow-y: hidden;
		padding-top: var(--rail-pad-y, 24px);
		padding-bottom: var(--rail-pad-y, 24px);
		margin-top: calc(var(--rail-pad-y, 24px) * -1);
		margin-bottom: calc(var(--rail-pad-y, 24px) * -1);
		padding-inline: var(--rail-pad-x, 16px);
		margin-inline: calc(var(--rail-pad-x, 16px) * -1);
		box-sizing: border-box;
		touch-action: pan-x pan-y;
		overscroll-behavior-x: contain;
		-webkit-overflow-scrolling: touch;
		scrollbar-width: none;
	}

	.h-rail-scroller::-webkit-scrollbar {
		display: none;
	}

	.h-rail-track {
		display: flex;
		align-items: stretch;
		gap: var(--rail-gap, 1rem);
		min-width: max-content;
		will-change: transform;
	}

	.h-rail-item {
		flex: 0 0 var(--rail-item-width, auto);
		min-width: 0;
		display: flex;
		flex-direction: column;
		transform-origin: center center;
		will-change: transform, opacity;
	}

	/* PC용 좌우 네비게이션 버튼 (터치 전용 기기에서는 숨김 · border 없음 · 부드러운 페이드/스케일) */
	.h-rail-arrow {
		position: absolute;
		top: 50%;
		transform: translateY(-50%) scale(0.86);
		z-index: 6;
		width: 36px;
		height: 36px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		color: var(--white-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		opacity: 0;
		pointer-events: none;
		box-shadow: 0 6px 18px color-mix(in srgb, var(--bg) 55%, transparent);
		transition:
			opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.h-rail-arrow.is-visible {
		opacity: 1;
		pointer-events: auto;
		-webkit-backdrop-filter: blur(12px);
		backdrop-filter: blur(12px);
		transform: translateY(-50%) scale(1);
	}

	.h-rail-arrow.is-left {
		left: -10px;
	}

	.h-rail-arrow.is-right {
		right: -10px;
	}

	.h-rail-arrow.is-visible:hover {
		background: var(--surface-2);
		color: var(--white);
		transform: translateY(-50%) scale(1.06);
	}

	@media (hover: none) and (pointer: coarse) {
		.h-rail-arrow {
			display: none;
		}
	}
</style>
