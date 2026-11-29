<script lang="ts">
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import DetailTopNav from '#lib/common/design/DetailTopNav.svelte';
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
	import BookingPaymentStep from './part/BookingPaymentStep.svelte';
	import BookingQueueStep from './BookingQueueStep.svelte';
	import BookingSeatStep from './part/BookingSeatStep.svelte';
	import BookingTimer from './part/BookingTimer.svelte';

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
	const isScrollablePhase = $derived(phase === 'payment');
	const selectedSessionLabel = $derived.by(() => {
		const dateText = formatBookingSessionDate(selectedSession?.startsAt || concert?.startsAt);
		if (!concert || concert.sessions.length <= 1 || selectedSessionId === null) {
			return dateText;
		}
		const idx = concert.sessions.findIndex((s) => s.id === selectedSessionId);
		return idx >= 0 ? `${idx + 1}회차 · ${dateText}` : dateText;
	});
	const canSubmitSeats = $derived(selectedSeats.length > 0 && !isCreatingBooking);
	const canSubmitPayment = $derived(
		Boolean(pendingBooking) && isWidgetReady && !isRequestingPayment && remainingSec !== 0
	);
	let reducedMotion = $state(false);
	let isScrolled = $state(false);

	function handleOverlayScroll(e: Event) {
		const el = e.currentTarget as HTMLElement;
		isScrolled = el.scrollTop > 2;
	}

	// 풀스크린 예매 오버레이가 떠 있는 동안 뒤쪽 배경 문서의 스크롤바 및 gutter 영역을 잠금
	onMount(() => {
		if (typeof window !== 'undefined') {
			reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		}
		if (typeof document === 'undefined') return;
		const html = document.documentElement;
		html.classList.add('no-scrollbar-gutter');
		return () => {
			html.classList.remove('no-scrollbar-gutter');
		};
	});
</script>

<!-- 콘서트 예매 전용 풀스크린 오버레이 (화면 크기 동적 반응형 · 좌석 단계 무스크롤 100dvh 맞춤 · 순수 렌더링) -->
<div
	class="booking-overlay"
	class:is-glass={isGlassPhase}
	class:is-scrollable={isScrollablePhase}
	onscroll={handleOverlayScroll}
	in:fade={{ duration: reducedMotion ? 0 : 260, easing: cubicOut }}
	out:fade={{ duration: reducedMotion ? 0 : 220, easing: cubicOut }}
	role="dialog"
	aria-modal="true"
	aria-label={concert?.title ? `${concert.title} 예매` : '공연 예매'}
>
	<!-- 상단 고정 바: 좌측 이전 화살표 · (좁은 화면) 공연 요약 · 우측 시계 -->
	<div
		class="booking-top-bar"
		class:has-blur={!isGlassPhase && isScrollablePhase}
		class:is-scrolled={!isGlassPhase && isScrollablePhase && isScrolled}
	>
		<div class="booking-top-bar-inner">
			<DetailTopNav {mobile} backLabel="이전" returnToPage={false} onBack={onGoBack}>
				{#snippet center()}
					{#if !isGlassPhase && phase !== 'error' && concert}
						<div class="top-compact-meta">
							<p class="top-compact-title">{concert.title}</p>
							<p class="top-compact-sub">
								<span>{selectedSessionLabel}</span>
								{#if concert.venueName}
									<span class="top-compact-venue-wrap">
										<span class="dot-sep" aria-hidden="true">·</span>
										<span class="top-compact-venue">{concert.venueName}</span>
									</span>
								{/if}
							</p>
						</div>
					{/if}
				{/snippet}

				{#snippet actions()}
					{#if remainingSec !== null && (phase === 'seats' || phase === 'payment')}
						<BookingTimer seconds={remainingSec} urgent={remainingSec <= 60} />
					{/if}
				{/snippet}
			</DetailTopNav>
		</div>
	</div>

	<div class="booking-container" class:is-seats={phase === 'seats'}>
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
			{:else if phase === 'seats'}
				<BookingSeatStep
					{concert}
					{selectedSessionId}
					{seatMap}
					{isLoadingSeats}
					{activeFloorId}
					{selectedSeats}
					{selectedSeatIds}
					{maxSeats}
					{totalPrice}
					{isCreatingBooking}
					{canSubmitSeats}
					primaryBtnSetting={PRIMARY_BTN_SETTING}
					disabledBtnSetting={DISABLED_BTN_SETTING}
					{onSelectFloor}
					{onChangeSession}
					{onToggleSeat}
					{onRemoveSeat}
					{onRefreshSeats}
					{onCreateBooking}
				/>
			{:else if phase === 'payment'}
				<BookingPaymentStep
					{mobile}
					{selectedSeats}
					{totalPrice}
					{isCancellingHold}
					{isMountingWidget}
					{widgetError}
					{isRequestingPayment}
					{canSubmitPayment}
					primaryBtnSetting={PRIMARY_BTN_SETTING}
					disabledBtnSetting={DISABLED_BTN_SETTING}
					{onReturnToSeats}
					{onRetryWidget}
					{onRequestPayment}
				/>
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

	.booking-overlay.is-scrollable {
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.booking-top-bar {
		flex-shrink: 0;
		position: sticky;
		top: 0;
		z-index: 20;
		width: 100%;
		border-bottom: var(--thin-border);
		border-bottom-color: transparent;
		transition:
			border-bottom-color 0.24s ease,
			background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			-webkit-backdrop-filter 0.36s ease,
			backdrop-filter 0.36s ease;
	}

	.booking-top-bar.has-blur {
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
	}

	.booking-top-bar.is-scrolled {
		border-bottom: var(--thin-border);
	}

	.booking-top-bar-inner {
		width: 100%;
		max-width: var(--content-max-width);
		margin: 0 auto;
		padding: max(0.85rem, env(safe-area-inset-top, 0px)) var(--content-padding-x) 0.6rem;
		box-sizing: border-box;
	}

	.booking-top-bar :global(.detail-top-nav) {
		margin-bottom: 0;
	}

	/* 상단 바 중앙 공연 정보 (큰 화면·작은 화면 공통 표시, 작은 화면에서는 공연장 숨김) */
	.top-compact-meta {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}

	.top-compact-title {
		margin: 0;
		font-size: 1.04rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.top-compact-sub {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
		display: flex;
		align-items: center;
		gap: 0.28rem;
		white-space: nowrap;
		overflow: hidden;
	}

	.top-compact-venue-wrap {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		min-width: 0;
	}

	.top-compact-venue {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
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

	.booking-container.is-seats {
		max-width: none;
		padding: 0;
		gap: 0;
	}

	.booking-overlay.is-scrollable .booking-container {
		flex: 0 0 auto;
		padding-bottom: max(4rem, calc(2rem + env(safe-area-inset-bottom, 0px)));
	}

	.dot-sep {
		opacity: 0.5;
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

	/* 좁은 화면(화면 폭 동적 반응): 상단 바 텍스트 축소 및 공연장명 숨김 */
	@container booking-flow (max-width: 820px) {
		.booking-top-bar-inner {
			padding: max(0.65rem, env(safe-area-inset-top, 0px)) var(--content-padding-x-mobile) 0.5rem;
		}

		.booking-container {
			padding: 0.25rem var(--content-padding-x-mobile)
				max(1rem, calc(0.65rem + env(safe-area-inset-bottom, 0px)));
			gap: 0.75rem;
		}

		.booking-container.is-seats {
			padding: 0;
			gap: 0;
		}

		.top-compact-title {
			font-size: 0.88rem;
		}

		.top-compact-sub {
			font-size: 0.72rem;
		}

		.top-compact-venue-wrap {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.booking-overlay {
			transition: none;
		}
	}
</style>
