<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { LoadingSpinner } from '#lib/common/design/icon';
	import { formatBookingPrice } from '../../logic/bookingPage.svelte';
	import { SeatCanvasEngine, type SeatCanvasUiState } from '../../logic/seatCanvasEngine';
	import { buildFloorScene, type WorldFloorScene } from '../../logic/seatCanvasLayout';
	import type { SeatFloorDto, SeatMapDto, SelectedSeatItem } from '../../logic/types';

	interface Props {
		seatMap: SeatMapDto | null;
		activeFloorId: string;
		selectedSeatIds: ReadonlySet<number>;
		isLoadingSeats: boolean;
		onToggleSeat: (seat: SelectedSeatItem) => void;
	}

	let {
		seatMap,
		activeFloorId,
		selectedSeatIds,
		isLoadingSeats,
		onToggleSeat
	}: Props = $props();

	const activeFloor = $derived.by(() => {
		const floors = seatMap?.floors ?? [];
		if (floors.length === 0) return null;
		return floors.find((f) => String(f.id) === activeFloorId) ?? floors[0];
	});

	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let isSwitchingFloor = $state(false);
	let uiState = $state<SeatCanvasUiState>({
		mode: 'overview',
		stageDirectionDeg: 0,
		focusedSection: null,
		hoveredSeat: null
	});

	let engine: SeatCanvasEngine | null = null;
	let renderedFloorKey: string | null = null;
	let floorSwitchToken = 0;
	let cachedSeatMapRef: SeatMapDto | null = null;
	const floorSceneCache = new Map<number, WorldFloorScene | null>();

	function getOrBuildFloorScene(floor: SeatFloorDto, mapRef: SeatMapDto | null): WorldFloorScene | null {
		if (cachedSeatMapRef !== mapRef) {
			cachedSeatMapRef = mapRef;
			floorSceneCache.clear();
		}
		if (floorSceneCache.has(floor.id)) {
			return floorSceneCache.get(floor.id) ?? null;
		}
		const built = buildFloorScene(floor);
		floorSceneCache.set(floor.id, built);
		return built;
	}

	onMount(() => {
		engine = new SeatCanvasEngine({
			onToggleSeat: (seat) => onToggleSeat(seat),
			onStateChange: (next) => {
				uiState = next;
			}
		});

		if (canvasEl) {
			engine.mount(canvasEl);
			engine.setSelectedSeatIds(selectedSeatIds);
			if (activeFloor) {
				renderedFloorKey = `${seatMap?.concertId ?? ''}:${seatMap?.sessionId ?? ''}:${activeFloor.id}`;
				engine.setFloorScene(getOrBuildFloorScene(activeFloor, seatMap), { preserveView: false });
			}
		}
	});

	onDestroy(() => {
		floorSwitchToken += 1;
		floorSceneCache.clear();
		engine?.destroy();
		engine = null;
	});

	$effect(() => {
		const ids = selectedSeatIds;
		untrack(() => {
			engine?.setSelectedSeatIds(ids);
		});
	});

	$effect(() => {
		const floor = activeFloor;
		const mapRef = seatMap;
		const concertId = mapRef?.concertId ?? '';
		const sessionId = mapRef?.sessionId ?? '';

		untrack(() => {
			if (!engine) return;

			if (cachedSeatMapRef !== mapRef) {
				cachedSeatMapRef = mapRef;
				floorSceneCache.clear();
			}

			if (!floor) {
				renderedFloorKey = null;
				isSwitchingFloor = false;
				engine.clearImmediate();
				return;
			}

			const nextKey = `${concertId}:${sessionId}:${floor.id}`;
			const isSameFloorRefresh = renderedFloorKey === nextKey;

			if (isSameFloorRefresh) {
				const scene = getOrBuildFloorScene(floor, mapRef);
				engine.setFloorScene(scene, { preserveView: true });
				return;
			}

			// 이미 빌드해 둔 층 씬 캐시가 있으면 로딩 깜빡임 없이 즉시 전환
			if (floorSceneCache.has(floor.id)) {
				floorSwitchToken += 1;
				renderedFloorKey = nextKey;
				isSwitchingFloor = false;
				engine.setFloorScene(floorSceneCache.get(floor.id) ?? null, { preserveView: false });
				return;
			}

			const token = ++floorSwitchToken;
			renderedFloorKey = nextKey;
			engine.clearImmediate();
			isSwitchingFloor = true;

			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					if (token !== floorSwitchToken || !engine) return;
					const scene = getOrBuildFloorScene(floor, mapRef);
					engine.setFloorScene(scene, { preserveView: false });
					isSwitchingFloor = false;
				});
			});
		});
	});
</script>

<!-- 예매 좌석 패널 (Canvas 2D 렌더링 + HTML 오버레이 컨트롤) -->
<section class="seat-panel-stage" aria-label="좌석 배치도">
	{#if seatMap}
		<div class="seat-panel-top">
			<div class="seat-top-left">
				<div class="panel-avail-badge" aria-label="잔여 좌석">
					{#if uiState.mode === 'section' && uiState.focusedSection}
						<span class="badge-section-name">{uiState.focusedSection.name}</span>
						<span class="badge-sep" aria-hidden="true">·</span>
						잔여 <strong>{uiState.focusedSection.availableCount}</strong> / {uiState.focusedSection.totalCount}석
					{:else}
						잔여 <strong>{seatMap.available}</strong> / {seatMap.total}석
					{/if}
				</div>

				{#if uiState.mode === 'overview' && activeFloor}
					<p class="panel-guide-pill">구역을 선택해 좌석을 확인하세요</p>
				{/if}
			</div>

			{#if uiState.mode === 'section' && !isSwitchingFloor}
				<div class="seat-legend" transition:fade={{ duration: 160 }} aria-hidden="true">
					<span class="legend-item"><i class="swatch is-avail"></i>선택 가능</span>
					<span class="legend-item"><i class="swatch is-picked"></i>선택됨</span>
					<span class="legend-item"><i class="swatch is-sold"></i>예매 불가</span>
				</div>
			{/if}
		</div>
	{/if}

	<div class="seat-panel-body">
		<canvas
			bind:this={canvasEl}
			class="seat-canvas"
			aria-label={activeFloor ? `${activeFloor.name} 좌석 배치도` : '좌석 배치도'}
		></canvas>
	</div>

	{#if !activeFloor && !isLoadingSeats}
		<div class="seat-panel-state">
			<p class="state-text">표시할 좌석 정보가 없습니다.</p>
		</div>
	{/if}

	<!-- 섹션 진입 시: 우측 가운데 반투명 무대 방향 나침반 + 하단 가운데 전체 뷰 복귀 버튼 -->
	{#if uiState.mode === 'section' && !isSwitchingFloor}
		<div
			class="stage-compass"
			transition:fade={{ duration: 180 }}
			aria-label="무대 방향 안내"
		>
			<div class="compass-dial">
				<svg
					class="compass-arrow"
					style:transform="rotate({uiState.stageDirectionDeg.toFixed(1)}deg)"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					aria-hidden="true"
				>
					<path
						d="M12 4L18.5 18.5L12 15.2L5.5 18.5L12 4Z"
						fill="currentColor"
					/>
				</svg>
			</div>
			<span class="compass-label">무대 방향</span>
		</div>

		<div
			class="seat-bottom-bar"
			transition:fly={{ y: 16, duration: 220, easing: cubicOut }}
		>
			<button
				type="button"
				class="overview-back-btn"
				onclick={() => engine?.returnToOverview()}
			>
				전체 뷰로 돌아가기
			</button>
		</div>
	{/if}

	<!-- 데스크톱 마우스 호버 툴팁 (GPU transform 합성) -->
	{#if uiState.hoveredSeat && uiState.mode === 'section'}
		{@const h = uiState.hoveredSeat}
		<div
			class="seat-hover-tooltip"
			style:transform="translate3d({h.screenX}px, {h.screenY}px, 0) translate(-50%, calc(-100% - 12px))"
			aria-hidden="true"
		>
			<span class="tooltip-pos">{h.sectionName} {h.row}열 {h.number}번</span>
			<span class="tooltip-meta">
				{h.status === 'AVAILABLE' ? formatBookingPrice(h.price) : '예매 불가'}
			</span>
		</div>
	{/if}

	{#if isLoadingSeats || isSwitchingFloor}
		<div
			class="seat-panel-loading"
			role="status"
			aria-live="polite"
			transition:fade={{ duration: 140 }}
		>
			<LoadingSpinner size={24} />
			<p class="state-text">
				{isSwitchingFloor ? '층 배치도를 불러오는 중입니다...' : '좌석 배치도를 불러오는 중입니다...'}
			</p>
		</div>
	{/if}
</section>

<style>
	.seat-panel-stage {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
		background: var(--bg);
		overflow: hidden;
		user-select: none;
		-webkit-user-select: none;
	}

	.seat-panel-top {
		position: absolute;
		left: 0.9rem;
		right: 0.9rem;
		top: 0.9rem;
		z-index: 4;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
		pointer-events: none;
	}

	.seat-top-left {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
		min-width: 0;
	}

	.panel-avail-badge,
	.panel-guide-pill {
		margin: 0;
		padding: 0.38rem 0.72rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 84%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		font-size: 0.76rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.panel-avail-badge strong,
	.badge-section-name {
		color: var(--white);
		font-weight: var(--fw-bold);
	}

	.badge-sep {
		margin: 0 0.25rem;
		opacity: 0.5;
	}

	.seat-legend {
		display: inline-flex;
		align-items: center;
		gap: 0.62rem;
		padding: 0.4rem 0.76rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 82%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		font-size: 0.72rem;
		color: var(--muted);
		white-space: nowrap;
		flex-shrink: 0;
	}

	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.swatch {
		width: 9px;
		height: 9px;
		border-radius: 2.5px;
		display: inline-block;
        transition: background-color 1s ease;
	}

	.swatch.is-avail {
		background: #ffffff;
	}

	.swatch.is-picked {
		background: #4ade80;
	}

	.swatch.is-sold {
		background: #52525b;
	}

	.seat-panel-body {
		width: 100%;
		height: 100%;
	}

	.seat-canvas {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
	}

	/* 우측 하단 반투명 무대 방향 나침반 */
	.stage-compass {
		position: absolute;
		right: 0.9rem;
		bottom: 1rem;
		z-index: 4;
		pointer-events: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.26rem;
		padding: 0.5rem 0.44rem 0.42rem;
		border-radius: 999px;
		opacity: 0.88;
	}

    @container booking-flow (max-width: 820px) {
		.stage-compass {
			right: 0.45rem;
			bottom: 0.35rem;
		}
	}

	.compass-dial {
		width: 30px;
		height: 30px;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.342);
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--white);
	}

	.compass-arrow {
		display: block;
		will-change: transform;
	}

	.compass-label {
		font-size: 0.58rem;
		font-weight: var(--fw-medium);
		letter-spacing: 0.06em;
		color: var(--white);
		line-height: 1;
	}

	.seat-bottom-bar {
		position: absolute;
		left: 50%;
		bottom: 1rem;
		transform: translateX(-50%);
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.overview-back-btn {
		height: 36px;
		padding: 0 1.05rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface-2) 90%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		color: var(--white);
		font: inherit;
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		white-space: nowrap;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			transform 0.15s ease;
	}

	.overview-back-btn:hover {
		background: var(--surface-3);
	}

	.overview-back-btn:active {
		transform: scale(0.96);
	}

	.seat-hover-tooltip {
		position: absolute;
		left: 0;
		top: 0;
		z-index: 6;
		will-change: transform;
		padding: 0.38rem 0.65rem;
		border-radius: 9px;
		border: var(--thin-border);
		background: color-mix(in srgb, var(--surface) 94%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		pointer-events: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.1rem;
		white-space: nowrap;
	}

	.tooltip-pos {
		font-size: 0.74rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.tooltip-meta {
		font-size: 0.7rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.seat-panel-state,
	.seat-panel-loading {
		position: absolute;
		inset: 0;
		z-index: 5;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 1.5rem;
		box-sizing: border-box;
		text-align: center;
	}

	.seat-panel-loading {
		background: color-mix(in srgb, var(--bg) 78%, transparent);
		-webkit-backdrop-filter: blur(4px);
		backdrop-filter: blur(4px);
	}

	.state-text {
		margin: 0;
		font-size: 0.88rem;
		color: var(--muted);
	}

	@container booking-flow (max-width: 820px) {
		.seat-panel-top {
			left: 0.65rem;
			right: 0.65rem;
			top: 0.65rem;
			flex-wrap: wrap;
		}

		.seat-legend {
			margin-left: auto;
			gap: 0.48rem;
			padding: 0.34rem 0.62rem;
			font-size: 0.68rem;
		}

		.stage-compass {
			right: 0.65rem;
		}
	}
</style>