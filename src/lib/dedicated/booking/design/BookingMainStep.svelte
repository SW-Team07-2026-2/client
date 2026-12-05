<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { LoadingSpinner, TicketIcon } from '#lib/common/design/icon';
	import { FluidSetting } from '#lib/common/type/fluid';
	import { formatBookingSessionDate } from '../logic/bookingPage.svelte';
	import type {
		BookingConcertMeta,
		BookingCreatedDto,
		BookingFlowPhase,
		ConcertBookingSession,
		QueueStatusDto,
		SeatMapDto,
		SelectedSeatItem
	} from '../logic/types';
	import BookingQueueStep from './BookingQueueStep.svelte';
	import BookingControlPanel, { type BookingFloorOption } from './part/BookingControlPanel.svelte';
	import BookingHeader from './part/BookingHeader.svelte';
	import BookingPaymentPanel from './part/BookingPaymentPanel.svelte';
	import BookingSeatPanel from './part/BookingSeatPanel.svelte';

	interface Props {
		mobile: boolean;
		phase: BookingFlowPhase;
		errorMessage: string | null;
		concert: BookingConcertMeta | null;
		selectedSession: ConcertBookingSession | null;
		selectedSessionId: number | null;
		queueStatus: QueueStatusDto | null;
		seatMap: SeatMapDto | null;
		isLoadingSeats: boolean;
		activeFloorId: string;
		selectedSeats: readonly SelectedSeatItem[];
		selectedSeatIds: ReadonlySet<number>;
		maxSeats: number;
		totalPrice: number;
		isCreatingBooking: boolean;
		pendingBooking: BookingCreatedDto | null;
		remainingSec: number | null;
		isCancellingHold: boolean;
		isMountingWidget: boolean;
		isWidgetReady: boolean;
		widgetError: string | null;
		isRequestingPayment: boolean;
		lockDocumentScroll?: boolean;
		onSelectFloor: (floorId: string) => void;
		onChangeSession: (sessionId: number) => void;
		onToggleSeat: (seat: SelectedSeatItem) => void;
		onRemoveSeat: (seatId: number) => void;
		onRefreshSeats: () => void;
		onCreateBooking: () => void;
		onRequestPayment: () => void;
		onRetryWidget: () => void;
		onReturnToSeats: () => void;
		onGoBack: () => void;
	}

	let {
		mobile,
		phase,
		errorMessage,
		concert,
		selectedSession,
		selectedSessionId,
		queueStatus,
		seatMap,
		isLoadingSeats,
		activeFloorId,
		selectedSeats,
		selectedSeatIds,
		maxSeats,
		totalPrice,
		isCreatingBooking,
		pendingBooking,
		remainingSec,
		isCancellingHold,
		isMountingWidget,
		isWidgetReady,
		widgetError,
		isRequestingPayment,
		lockDocumentScroll = true,
		onSelectFloor,
		onChangeSession,
		onToggleSeat,
		onRemoveSeat,
		onRefreshSeats,
		onCreateBooking,
		onRequestPayment,
		onRetryWidget,
		onReturnToSeats,
		onGoBack
	}: Props = $props();

	const PRIMARY_BTN_SETTING = new FluidSetting({
		radius: 12,
		inset: 4,
		reach: 18,
		bulge: 2.4,
		bulgeWidth: 14,
		layers: 2,
		layerGap: 1.5,
		waveAmp: 1.3,
		waveLength: 42,
		spin: 1.1,
		pauseWhenIdle: true,
		color: 'var(--white-2)',
		hoverColor: 'var(--white)',
		pressColor: 'var(--white-3)',
		waveColor: 'var(--white-3)',
		hoverWaveColor: 'var(--white-3)',
		textColor: 'var(--bg)',
		borderWidth: 0
	});

	const DISABLED_BTN_SETTING = PRIMARY_BTN_SETTING.with({
		hoverReactive: false,
		bulgeReactive: false,
		clickReactive: false,
		layerGap: 0,
		waveAmp: 0,
		color: 'var(--surface-2)',
		hoverColor: 'var(--surface-2)',
		pressColor: 'var(--surface-2)',
		waveColor: 'var(--surface-2)',
		hoverWaveColor: 'var(--surface-2)',
		textColor: 'var(--muted)'
	});

	const isGlassPhase = $derived(phase === 'loading' || phase === 'queue');
	const isStagePhase = $derived(phase === 'seats' || phase === 'payment');
	let isSolidBg = $state(false);

	$effect(() => {
		if (isGlassPhase) {
			isSolidBg = false;
			return;
		}
		const timer = setTimeout(() => {
			isSolidBg = true;
		}, 400);
		return () => clearTimeout(timer);
	});
	const selectedSessionLabel = $derived.by(() => {
		const dateText = formatBookingSessionDate(selectedSession?.startsAt || concert?.startsAt);
		if (!concert || concert.sessions.length <= 1 || selectedSessionId === null) {
			return dateText;
		}
		const idx = concert.sessions.findIndex((s) => s.id === selectedSessionId);
		return idx >= 0 ? `${idx + 1}회차 · ${dateText}` : dateText;
	});
	const canSubmitSeats = $derived(
		selectedSeats.length > 0 && !isCreatingBooking && remainingSec !== 0
	);
	const canSubmitPayment = $derived(
		Boolean(pendingBooking) && isWidgetReady && !isRequestingPayment && remainingSec !== 0
	);
	const controlFloors = $derived<BookingFloorOption[]>(
		(seatMap?.floors ?? []).map((f) => ({ id: f.id, name: f.name }))
	);
	let reducedMotion = $state(false);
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
		void phase;
		if (!isControlExpanded) return;
		untrack(() => {
			requestAnimationFrame(syncExpandedHeight);
		});
	});

	// 풀스크린 예매 오버레이가 떠 있는 동안 뒤쪽 배경 문서의 스크롤바 및 gutter 영역을 잠금
	onMount(() => {
		if (typeof window !== 'undefined') {
			reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		}
		if (!lockDocumentScroll || typeof document === 'undefined') return;
		const html = document.documentElement;
		html.classList.add('no-scrollbar-gutter');
		return () => {
			html.classList.remove('no-scrollbar-gutter');
		};
	});
</script>

<!-- 콘서트 예매 메인 단계 컨테이너 (헤더 · 좌석 선택 · 결제 통합 · 순수 렌더링) -->
<div
	class="booking-overlay"
	class:is-glass={isGlassPhase}
	class:is-solid={isSolidBg}
	in:fade|global={{ duration: reducedMotion ? 0 : 260, easing: cubicOut }}
	out:fly|global={{
		y: reducedMotion ? 0 : 44,
		duration: reducedMotion ? 0 : 320,
		easing: cubicOut,
		opacity: 0
	}}
	role="dialog"
	aria-modal="true"
	aria-label={concert?.title ? `${concert.title} 예매` : '공연 예매'}
>
	<BookingHeader
		{mobile}
		title={concert?.title ?? ''}
		sessionLabel={selectedSessionLabel}
		venueName={concert?.venueName ?? ''}
		showMeta={!isGlassPhase && phase !== 'error' && Boolean(concert)}
		showTimer={isStagePhase}
		{remainingSec}
		hasBlur={false}
		isScrolled={false}
		{onGoBack}
	/>

	<div class="booking-container" class:is-stage={isStagePhase}>
		<!-- 본문 단계별 컴포넌트 렌더링 -->
		<div class="booking-body">
			{#if phase === 'loading'}
				<div class="center-loading" role="status" aria-live="polite">
					<LoadingSpinner size={24} />
					<p class="center-title">예매 정보를 준비하는 중입니다...</p>
				</div>
			{:else if phase === 'error'}
				<div class="center-card is-error" role="alert">
					<span class="center-icon" aria-hidden="true">
						<TicketIcon size={24} strokeWidth={1.7} />
					</span>
					<p class="center-title">{errorMessage || '예매를 진행할 수 없습니다.'}</p>
					<button type="button" class="soft-btn" onclick={onGoBack}>공연으로 돌아가기</button>
				</div>
			{:else if phase === 'queue'}
				<BookingQueueStep {mobile} {queueStatus} />
			{:else if isStagePhase}
				<!-- 통합 2단 스테이지: 좌석 캔버스 <-> 결제 수단 패널 교체 · 우측/하단 컨트롤 패널 고정 유지 -->
				<div class="booking-stage-layout">
					<div class="stage-primary-slot">
						{#if phase === 'seats'}
							<BookingSeatPanel
								{seatMap}
								{activeFloorId}
								{selectedSeatIds}
								{isLoadingSeats}
								{onToggleSeat}
							/>
						{/if}

						<!-- 좌석 단계에서도 DOM을 유지해 토스 결제 위젯을 비동기 프리로드 -->
						<div
							class="stage-payment-layer"
							class:is-hidden={phase !== 'payment'}
							aria-hidden={phase !== 'payment'}
						>
							<BookingPaymentPanel
								{isCancellingHold}
								{isMountingWidget}
								{widgetError}
								{onReturnToSeats}
								{onRetryWidget}
							/>
						</div>
					</div>

					<div
						bind:this={controlSlotEl}
						class="stage-control-slot"
						style:--control-slot-height={controlSlotHeight}
					>
						<BookingControlPanel
							mode={phase === 'payment' ? 'payment' : 'seats'}
							{concert}
							{selectedSessionId}
							floors={controlFloors}
							{isLoadingSeats}
							{activeFloorId}
							{selectedSeats}
							{maxSeats}
							{totalPrice}
							{isCreatingBooking}
							{canSubmitSeats}
							{isRequestingPayment}
							{canSubmitPayment}
							isExpanded={isControlExpanded}
							primaryBtnSetting={PRIMARY_BTN_SETTING}
							disabledBtnSetting={DISABLED_BTN_SETTING}
							{onSelectFloor}
							{onChangeSession}
							{onRemoveSeat}
							{onRefreshSeats}
							{onCreateBooking}
							{onRequestPayment}
							onToggleExpand={handleToggleExpand}
						/>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.booking-overlay {
		position: fixed;
		inset: 0;
		z-index: 95;
		height: 100dvh;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		color-scheme: dark;
		background: var(--bg);
		-webkit-backdrop-filter: blur(0px);
		backdrop-filter: blur(0px);
		color: var(--fg);
		box-sizing: border-box;
		container-type: inline-size;
		container-name: booking-flow;
		transition:
			background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			-webkit-backdrop-filter 0.36s ease,
			backdrop-filter 0.36s ease;
	}

	.booking-overlay.is-glass {
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter-2);
		backdrop-filter: var(--glass-filter-2);
	}

	.booking-overlay.is-solid {
		-webkit-backdrop-filter: none;
		backdrop-filter: none;
	}

	.booking-container {
		flex: 1;
		min-height: 0;
		width: 100%;
		max-width: var(--content-max-width);
		margin: 0 auto;
		padding: 0.35rem var(--content-padding-x)
			max(1.5rem, calc(0.75rem + env(safe-area-inset-bottom, 0px)));
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.booking-container.is-stage {
		max-width: none;
		padding: 0;
		gap: 0;
	}

	.booking-stage-layout {
		flex: 1;
		min-height: 0;
		width: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1fr) clamp(320px, 32cqi, 400px);
		grid-template-rows: minmax(0, 1fr);
		gap: 0;
	}

	.stage-primary-slot,
	.stage-control-slot {
		min-width: 0;
		min-height: 0;
		height: 100%;
	}

	.stage-primary-slot {
		position: relative;
	}

	.stage-payment-layer {
		width: 100%;
		height: 100%;
	}

	.stage-payment-layer.is-hidden {
		position: absolute;
		inset: 0;
		visibility: hidden;
		pointer-events: none;
		z-index: -1;
	}

	.booking-body {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}

	/* ── 중앙 상태 (로딩 · 에러) ── */
	.center-loading {
		margin: auto 0;
		padding: 2rem 1rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.85rem;
	}

	.center-card {
		margin: auto 0;
		padding: 3.25rem 1.5rem;
		border-radius: 18px;
		border: none;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.75rem;
	}

	.center-icon {
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: var(--surface-2);
		color: var(--white-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.center-title {
		margin: 0;
		font-size: 1rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.soft-btn {
		height: 38px;
		padding: 0 1rem;
		border: none;
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--white-2);
		font: inherit;
		font-size: 0.84rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
	}

	.soft-btn:hover:not(:disabled) {
		background: var(--surface-3);
		color: var(--white);
	}

	@container booking-flow (max-width: 820px) {
		.booking-container {
			padding: 0.25rem var(--content-padding-x-mobile)
				max(1rem, calc(0.65rem + env(safe-area-inset-bottom, 0px)));
			gap: 0.75rem;
		}

		.booking-container.is-stage {
			padding: 0;
			gap: 0;
		}

		.booking-stage-layout {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr) auto;
			gap: 0;
		}

		.stage-control-slot {
			height: var(--control-slot-height, calc(168px + env(safe-area-inset-bottom, 0px)));
			max-height: min(68dvh, calc(100dvh - 140px));
			overflow: hidden;
			transition: height 0.32s cubic-bezier(0.22, 1, 0.36, 1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.booking-overlay,
		.stage-control-slot {
			transition: none;
		}
	}
</style>
