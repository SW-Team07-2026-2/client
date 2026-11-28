<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import type { DetailPhase } from '#lib/common/logic/detailOverlayState.svelte';
	import {
		detailSlideMotion,
		launchDetailExitSnapshot,
		type DetailMotionSession
	} from '../logic/detailTransition';

	interface Props {
		itemId: number | null;
		phase: DetailPhase;
		onExpandFinish: () => void;
		onCloseFinish: () => void;
		onClose: () => void;
		children: Snippet<[{ id: number | null; close: () => void; mobile: boolean }]>;
	}

	let { itemId, phase, onExpandFinish, onCloseFinish, onClose, children }: Props = $props();
	const isParked = $derived(phase === 'closed' || itemId === null);

	let bodyEl = $state<HTMLDivElement | null>(null);
	let lastShownItemId: number | null = null;
	let exitSnapshot: DetailMotionSession | null = null;

	// 같은 카테고리 상세 전환(A -> B) 직전 DOM 업데이트 전에 A의 스냅샷을 복제해 아래로 내리고 스크롤을 0으로 초기화
	$effect.pre(() => {
		const nextId = itemId;
		const nextPhase = phase;
		if (nextPhase === 'closed' || nextId === null) {
			lastShownItemId = null;
			return;
		}
		if (
			lastShownItemId !== null &&
			lastShownItemId !== nextId &&
			nextPhase === 'expanding' &&
			bodyEl
		) {
			exitSnapshot?.cancel();
			exitSnapshot = launchDetailExitSnapshot({
				sourceEl: bodyEl,
				mobile: false,
				scrollY: typeof window !== 'undefined' ? window.scrollY : 0
			});
			if (typeof window !== 'undefined') {
				window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
			}
		}
		lastShownItemId = nextId;
	});

	onDestroy(() => {
		exitSnapshot?.cancel();
	});
</script>

<!-- PC 전용 상세 프레임: 안착(open) 시 일반 문서 흐름(window 스크롤) · 열기/닫기 시 GPU 슬라이드 업/다운 · 닫힘 시 Keep-Alive 파킹 -->
<div
	use:detailSlideMotion={{ phase, itemId, onExpandFinish, onCloseFinish }}
	class="pc-detail-frame"
	class:is-transitioning={phase === 'expanding' || phase === 'closing'}
	class:is-parked={isParked}
	inert={isParked ? true : undefined}
	aria-hidden={isParked ? true : undefined}
	data-detail-phase={phase}
	role="region"
	aria-label="상세 페이지"
>
	<div bind:this={bodyEl} class="pc-detail-body">
		{@render children({ id: itemId, close: onClose, mobile: false })}
	</div>
</div>

<style>
	.pc-detail-frame {
		position: relative;
		width: 100%;
		min-height: calc(100dvh - var(--pc-header-height, 70px));
		border-radius: var(--detail-frame-radius, 22px) var(--detail-frame-radius, 22px) 0 0;
		border-top: var(--detail-frame-border);
		background: var(--bg);
		overflow: clip;
		box-sizing: border-box;
	}

	/* 열기/닫기 슬라이드 전환 중에만 뷰포트 고정 레이어로 GPU transform 애니메이션 수행 */
	.pc-detail-frame.is-transitioning {
		position: fixed;
		top: var(--pc-header-height, 70px);
		left: 0;
		right: 0;
		bottom: 0;
		min-height: 0;
		z-index: 48;
		overflow: hidden;
		pointer-events: none;
		will-change: transform, opacity;
	}

	.pc-detail-frame.is-parked {
		display: none;
	}

	.pc-detail-body {
		position: relative;
		width: 100%;
		box-sizing: border-box;
	}
</style>
