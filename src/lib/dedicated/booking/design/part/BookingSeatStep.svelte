<script lang="ts">
	import { untrack } from 'svelte';
	import type { FluidSetting } from '#lib/common/type/fluid';
	import type {
		BookingConcertMeta,
		SeatMapDto,
		SelectedSeatItem
	} from '../../logic/types';
	import BookingSeatCanvas from './BookingSeatCanvas.svelte';
	import BookingSeatControlPanel from './BookingSeatControlPanel.svelte';

	interface Props {
		concert: BookingConcertMeta | null;
		selectedSessionId: number | null;
		seatMap: SeatMapDto | null;
		isLoadingSeats: boolean;
		activeFloorId: string;
		selectedSeats: readonly SelectedSeatItem[];
		selectedSeatIds: ReadonlySet<number>;
		maxSeats: number;
		totalPrice: number;
		isCreatingBooking: boolean;
		canSubmitSeats: boolean;
		primaryBtnSetting: FluidSetting;
		disabledBtnSetting: FluidSetting;
		onSelectFloor: (floorId: string) => void;
		onChangeSession: (sessionId: number) => void;
		onToggleSeat: (seat: SelectedSeatItem) => void;
		onRemoveSeat: (seatId: number) => void;
		onRefreshSeats: () => void;
		onCreateBooking: () => void;
	}

	let {
		concert,
		selectedSessionId,
		seatMap,
		isLoadingSeats,
		activeFloorId,
		selectedSeats,
		selectedSeatIds,
		maxSeats,
		totalPrice,
		isCreatingBooking,
		canSubmitSeats,
		primaryBtnSetting,
		disabledBtnSetting,
		onSelectFloor,
		onChangeSession,
		onToggleSeat,
		onRemoveSeat,
		onRefreshSeats,
		onCreateBooking
	}: Props = $props();

	let isControlExpanded = $state(false);
	let controlSlotEl = $state<HTMLDivElement | null>(null);
	let controlSlotHeight = $state<string | null>(null);

	function syncExpandedHeight() {
		if (!controlSlotEl) return;
		const panelEl = controlSlotEl.firstElementChild as HTMLElement | null;
		if (!panelEl) return;
		const maxH = Math.min(window.innerHeight * 0.68, window.innerHeight - 140);
		const prevHeight = panelEl.style.height;
		panelEl.style.height = 'auto';
		const naturalH = panelEl.scrollHeight;
		panelEl.style.height = prevHeight;
		const targetH = Math.max(168, Math.min(naturalH, maxH));
		controlSlotHeight = `${Math.round(targetH)}px`;
	}

	function handleToggleExpand() {
		if (!isControlExpanded) {
			if (controlSlotEl) {
				controlSlotHeight = `${controlSlotEl.getBoundingClientRect().height}px`;
			}
			isControlExpanded = true;
			requestAnimationFrame(() => {
				requestAnimationFrame(syncExpandedHeight);
			});
		} else {
			if (controlSlotEl) {
				controlSlotHeight = `${controlSlotEl.getBoundingClientRect().height}px`;
			}
			isControlExpanded = false;
			requestAnimationFrame(() => {
				controlSlotHeight = null;
			});
		}
	}

	$effect(() => {
		void selectedSeats.length;
		if (!isControlExpanded) return;
		untrack(() => {
			requestAnimationFrame(syncExpandedHeight);
		});
	});
</script>

<!-- 예매 2단계: 좌석 선택 통합 스테이지 (화면 크기에 따라 좌우 2열 <-> 상하 2단 동적 배치 · 스크롤 없음) -->
<div class="seats-layout" class:is-expanded={isControlExpanded}>
	<div class="seats-canvas-slot">
		<BookingSeatCanvas
			{seatMap}
			{activeFloorId}
			{selectedSeatIds}
			{isLoadingSeats}
			{onToggleSeat}
		/>
	</div>

	<div
		bind:this={controlSlotEl}
		class="seats-control-slot"
		style:--control-slot-height={controlSlotHeight}
	>
		<BookingSeatControlPanel
			{concert}
			{selectedSessionId}
			{seatMap}
			{isLoadingSeats}
			{activeFloorId}
			{selectedSeats}
			{maxSeats}
			{totalPrice}
			{isCreatingBooking}
			{canSubmitSeats}
			isExpanded={isControlExpanded}
			{primaryBtnSetting}
			{disabledBtnSetting}
			{onSelectFloor}
			{onChangeSession}
			{onRemoveSeat}
			{onRefreshSeats}
			{onCreateBooking}
			onToggleExpand={handleToggleExpand}
		/>
	</div>
</div>

<style>
	.seats-layout {
		flex: 1;
		min-height: 0;
		width: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(320px, 32cqi, 400px);
		grid-template-rows: minmax(0, 1fr);
		gap: 0;
	}

	.seats-canvas-slot,
	.seats-control-slot {
		min-width: 0;
		min-height: 0;
		height: 100%;
	}

	/* 좁은 화면: 좌석 캔버스 크기가 흔들리지 않도록 하단 컨트롤 패널 높이를 고정 (확장 시 부드러운 높이 전환) */
	@container booking-flow (max-width: 820px) {
		.seats-layout {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr) auto;
			gap: 0;
		}

		.seats-control-slot {
			height: var(--control-slot-height, calc(168px + env(safe-area-inset-bottom, 0px)));
			max-height: min(68dvh, calc(100dvh - 140px));
			overflow: hidden;
			transition: height 0.32s cubic-bezier(0.22, 1, 0.36, 1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.seats-control-slot {
			transition: none;
		}
	}
</style>
