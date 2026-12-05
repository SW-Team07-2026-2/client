<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { isMobile } from '#lib/common/logic';
	import { alertDialog } from '#lib/common/logic/alertDialog.svelte';
	import BookingMainStep from './design/BookingMainStep.svelte';
	import { BookingPageController } from './logic/bookingPage.svelte';

	interface Props {
		concertId: number;
	}

	let { concertId }: Props = $props();

	const ctrl = new BookingPageController();

	const TOSS_METHODS_SELECTOR = '#ticket-toss-methods';
	const TOSS_AGREEMENT_SELECTOR = '#ticket-toss-agreement';

	onMount(() => {
		const rawSession = page.url.searchParams.get('sessionId');
		const parsedSession = rawSession ? Number(rawSession) : NaN;
		const sessionId = Number.isInteger(parsedSession) && parsedSession > 0 ? parsedSession : null;
		const rawResume = page.url.searchParams.get('resumeBookingId');
		const parsedResume = rawResume ? Number(rawResume) : NaN;
		const resumeBookingId =
			Number.isInteger(parsedResume) && parsedResume > 0 ? parsedResume : null;
		void ctrl.initialize(concertId, sessionId, resumeBookingId);
	});

	$effect(() => {
		if (ctrl.phase === 'seats') {
			if (ctrl.isLoadingSeats || ctrl.isWidgetReady || ctrl.isMountingWidget) return;
			const hasPickedSeat = ctrl.selectedSeats.length > 0;
			let cancelled = false;
			let timer: ReturnType<typeof setTimeout> | null = null;
			let idleHandle: number | null = null;

			const triggerPreload = () => {
				if (cancelled) return;
				void tick().then(() => {
					if (!cancelled && ctrl.phase === 'seats' && !ctrl.isWidgetReady && !ctrl.isMountingWidget) {
						void ctrl.preloadTossWidgets(TOSS_METHODS_SELECTOR, TOSS_AGREEMENT_SELECTOR);
					}
				});
			};

			if (hasPickedSeat) {
				// 첫 좌석 선택 시 즉시 백그라운드 위젯 프리로드 시작
				triggerPreload();
			} else {
				// 좌석 맵 첫 페인트·인터랙션을 방해하지 않도록 유휴 시점에 위젯 프리로드
				timer = setTimeout(() => {
					timer = null;
					if (cancelled) return;
					if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
						idleHandle = (
							window as Window & {
								requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
							}
						).requestIdleCallback(
							() => {
								idleHandle = null;
								triggerPreload();
							},
							{ timeout: 1500 }
						);
					} else {
						triggerPreload();
					}
				}, 700);
			}

			return () => {
				cancelled = true;
				if (timer !== null) clearTimeout(timer);
				if (
					idleHandle !== null &&
					typeof window !== 'undefined' &&
					'cancelIdleCallback' in window
				) {
					(window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
						idleHandle
					);
				}
			};
		}
		if (ctrl.phase === 'payment' && ctrl.pendingBooking) {
			void tick().then(() => {
				if (ctrl.phase === 'payment' && ctrl.pendingBooking) {
					void ctrl.mountTossWidgets(TOSS_METHODS_SELECTOR, TOSS_AGREEMENT_SELECTOR);
				}
			});
		}
	});

	beforeNavigate((nav) => {
		if (nav.type === 'popstate' && alertDialog.current) {
			nav.cancel();
			if (typeof window !== 'undefined') {
				window.history.pushState(window.history.state, '', page.url.href);
			}
			alertDialog.handleCancel(true);
			return;
		}
		if (
			nav.type === 'popstate' &&
			nav.to?.url.pathname !== page.url.pathname &&
			ctrl.shouldConfirmLeave()
		) {
			nav.cancel();
			if (typeof window !== 'undefined') {
				window.history.pushState(window.history.state, '', page.url.href);
			}
			void ctrl.handlePopstateLeave();
		}
	});

	onDestroy(() => {
		ctrl.cleanup();
	});

	// 웹뷰/모바일 앱이 백그라운드에서 복귀하면 대기열 순번을 즉시 재조회
	function handleVisibilityChange() {
		if (document.visibilityState === 'visible') {
			ctrl.resumeQueuePolling();
		}
	}
</script>

<svelte:document onvisibilitychange={handleVisibilityChange} />

<!-- 콘서트 예매 전용 페이지 Shell -->
<BookingMainStep
	mobile={isMobile.current}
	phase={ctrl.phase}
	errorMessage={ctrl.errorMessage}
	concert={ctrl.concert}
	selectedSession={ctrl.selectedSession}
	selectedSessionId={ctrl.selectedSessionId}
	queueStatus={ctrl.queueStatus}
	seatMap={ctrl.seatMap}
	isLoadingSeats={ctrl.isLoadingSeats}
	activeFloorId={ctrl.activeFloorId}
	selectedSeats={ctrl.selectedSeats}
	selectedSeatIds={ctrl.selectedSeatIds}
	maxSeats={ctrl.maxSeats}
	totalPrice={ctrl.totalPrice}
	isCreatingBooking={ctrl.isCreatingBooking}
	pendingBooking={ctrl.pendingBooking}
	remainingSec={ctrl.remainingSec}
	isCancellingHold={ctrl.isCancellingHold}
	isMountingWidget={ctrl.isMountingWidget}
	isWidgetReady={ctrl.isWidgetReady}
	widgetError={ctrl.widgetError}
	isRequestingPayment={ctrl.isRequestingPayment}
	onSelectFloor={ctrl.selectFloor}
	onChangeSession={ctrl.changeSession}
	onToggleSeat={ctrl.toggleSeat}
	onRemoveSeat={ctrl.removeSelectedSeat}
	onRefreshSeats={() => void ctrl.loadSeatMap(true)}
	onCreateBooking={() => void ctrl.createBooking()}
	onRequestPayment={() => void ctrl.requestPayment()}
	onRetryWidget={() =>
		void ctrl.mountTossWidgets(TOSS_METHODS_SELECTOR, TOSS_AGREEMENT_SELECTOR, true)}
	onReturnToSeats={() => void ctrl.returnToSeats(true)}
	onGoBack={ctrl.goBackToConcert}
/>
