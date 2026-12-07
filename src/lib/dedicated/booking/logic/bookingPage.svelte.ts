import { goto } from '$app/navigation';
import { api, auth } from '#lib/auth/auth.svelte';
import { alertDialog } from '#lib/common/logic/alertDialog.svelte';
import { goBackOrFallback, isNativeApp } from '#lib/common/logic';
import { trackGa } from '#lib/common/logic/analytics';
import { toast } from '#lib/common/logic/toast.svelte';
import { formatWon } from '#lib/common/utils/format';
import { CONCERT_API } from '#lib/config/endpoints';
import { TOSS_CLIENT_KEY } from '#lib/config/pay';
import {
	buildBookingPayHref,
	buildBookingSeatHref,
	PAYMENT_FAIL_ROUTE_PATH,
	PAYMENT_SUCCESS_ROUTE_PATH
} from '#lib/config/routes';
import {
	cleanupTossPaymentOverlays,
	loadTossPaymentsSdk,
	NATIVE_APP_SCHEME,
	type TossPaymentWidgets
} from '#lib/dedicated/pay/logic/tossSdk';
import {
	clearBookingPaymentDraft,
	loadBookingPaymentDraft,
	saveBookingPaymentDraft
} from './bookingDraft';
import type {
	BookingConcertMeta,
	BookingCreatedDto,
	BookingFlowPhase,
	ConcertBookingSession,
	QueueStatusDto,
	SeatMapDto,
	SelectedSeatItem
} from './types';

interface RawConcertDetailDto {
	id: number;
	title?: string | null;
	startsAt?: string | null;
	saleStatus?: string | null;
	queueEnabled?: boolean | null;
	maxSeatsPerUser?: number | null;
	posterUrl?: string | null;
	venue?: { name?: string | null } | null;
	sessions?: Array<{
		id: number;
		startsAt?: string | null;
		saleStatus?: string | null;
	}> | null;
}

interface MyBookingsPageDto {
	items?: Array<{
		bookingId?: number;
		concertId?: number;
		sessionId?: number | null;
		status?: string | null;
	}> | null;
}

interface ResumableBookingDetailDto {
	bookingId: number;
	status: string;
	totalPrice?: number | null;
	pgOrderId?: string | null;
	expiresAt?: string | null;
	expiresIn?: number | null;
	seats?: Array<{
		id?: number;
		floor?: string | null;
		section?: string | null;
		row?: string | number | null;
		number?: string | number | null;
		price?: number | null;
	}> | null;
}

const KST_SESSION_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
	timeZone: 'Asia/Seoul',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	weekday: 'short',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false
});

export function formatBookingSessionDate(iso?: string | null): string {
	if (!iso) return '-';
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) return iso;
	return KST_SESSION_FORMATTER.format(new Date(ms));
}

/** 대기열 이탈 시 순번 소멸 안내 문구 (PC: 창/페이지 이탈, 모바일·웹뷰: 앱 종료/전환) */
export const QUEUE_LEAVE_WARNING = {
	pc: '이 창을 닫거나 다른 페이지로 이동하면 대기 순번이 사라질 수 있습니다.',
	mobile: '앱을 닫거나 다른 앱으로 전환하면 대기 순번이 사라질 수 있습니다.'
} as const;

export function formatBookingPrice(price: number): string {
	return formatWon(Math.max(0, Math.round(price))) || '0원';
}

export function formatTimerSeconds(sec: number): string {
	const safe = Math.max(0, Math.floor(sec));
	const m = Math.floor(safe / 60);
	const s = safe % 60;
	return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatSelectedSeatLabel(seat: SelectedSeatItem): string {
	const parts: string[] = [];
	const floor = String(seat.floorName ?? '').trim();
	const section = String(seat.sectionName ?? '').trim();
	const row = String(seat.row ?? '').trim();
	const num = String(seat.number ?? '').trim();
	if (floor) parts.push(floor);
	if (section) parts.push(`${section}구역`);
	if (row) parts.push(`${row}열`);
	if (num) parts.push(`${num}번`);
	return parts.join(' ');
}

/**
 * 콘서트 예매 전용 컨트롤러 (대기열 → 좌석 선택 → 토스 결제)
 * - 대기열: POST /api/concerts/{id}/queue -> pollAfterMs 주기 폴링 -> 이탈 시 DELETE
 * - 좌석: GET /api/concerts/{id}/seats?sessionId= (+ X-Entry-Token)
 * - 예매 생성: POST /api/concerts/{id}/bookings ({ seatIds }) -> PENDING 선점
 * - 결제: 토스 위젯 -> /payments/success?flow=ticket&bookingId={id}
 */
export class BookingPageController {
	phase = $state<BookingFlowPhase>('loading');
	errorMessage = $state<string | null>(null);

	concert = $state<BookingConcertMeta | null>(null);
	selectedSessionId = $state<number | null>(null);

	// ── 대기열 상태 ──
	queueStatus = $state<QueueStatusDto | null>(null);
	entryToken = $state<string | null>(null);

	// ── 좌석 맵 상태 ──
	seatMap = $state<SeatMapDto | null>(null);
	isLoadingSeats = $state(false);
	activeFloorId = $state<string>('');
	selectedSeats = $state<SelectedSeatItem[]>([]);
	isCreatingBooking = $state(false);

	// ── 결제(선점) 상태 ──
	pendingBooking = $state<BookingCreatedDto | null>(null);
	remainingSec = $state<number | null>(null);
	isCancellingHold = $state(false);

	// ── 토스 위젯 상태 ──
	isMountingWidget = $state(false);
	isWidgetReady = $state(false);
	widgetError = $state<string | null>(null);
	isRequestingPayment = $state(false);

	private concertId: number | null = null;
	private pollTimer: ReturnType<typeof setTimeout> | null = null;
	private countdownTimer: ReturnType<typeof setInterval> | null = null;
	private widgets: TossPaymentWidgets | null = null;
	private paymentMethodsHandle: { destroy?: () => Promise<void> } | null = null;
	private agreementHandle: { destroy?: () => Promise<void> } | null = null;
	private widgetMountPromise: Promise<void> | null = null;
	private seatLoadToken = 0;
	private destroyed = false;
	private allowLeave = false;
	private isConfirmingLeave = false;
	private releasedOnLeave = false;

	readonly selectedSession = $derived.by<ConcertBookingSession | null>(() => {
		if (!this.concert) return null;
		if (this.selectedSessionId !== null) {
			return this.concert.sessions.find((s) => s.id === this.selectedSessionId) ?? null;
		}
		return this.concert.sessions[0] ?? null;
	});

	get maxSeats(): number {
		return this.seatMap?.maxSeatsPerUser ?? this.concert?.maxSeatsPerUser ?? 4;
	}

	readonly totalPrice = $derived.by<number>(() => {
		if (this.pendingBooking) return this.pendingBooking.amount;
		return this.selectedSeats.reduce((sum, s) => sum + s.price, 0);
	});

	readonly selectedSeatIds = $derived<ReadonlySet<number>>(
		new Set(this.selectedSeats.map((s) => s.id))
	);

	private clearPollTimer(): void {
		if (this.pollTimer !== null) {
			clearTimeout(this.pollTimer);
			this.pollTimer = null;
		}
	}

	private clearCountdownTimer(): void {
		if (this.countdownTimer !== null) {
			clearInterval(this.countdownTimer);
			this.countdownTimer = null;
		}
	}

	private startCountdown(seconds?: number | null): void {
		this.clearCountdownTimer();
		if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
			this.remainingSec = null;
			return;
		}
		this.remainingSec = Math.floor(seconds);
		this.countdownTimer = setInterval(() => {
			if (this.remainingSec === null) return;
			if (this.remainingSec <= 1) {
				this.remainingSec = 0;
				this.clearCountdownTimer();

				if (this.phase === 'payment') {
					toast.error('예매 가능 시간이 만료되었습니다. 좌석을 다시 선택해 주세요.');
					void this.returnToSeats(false);
				} else if (this.phase === 'seats') {
					void alertDialog.confirm({
						title: '예매 가능 시간이 만료되었습니다',
						description: this.concert?.queueEnabled
							? '대기열에 다시 입장하여 예매를 진행해 주세요.'
							: '좌석 정보를 다시 불러온 뒤 예매를 진행해 주세요.',
						confirmText: this.concert?.queueEnabled ? '대기열 다시 입장' : '다시 시도',
						cancelText: '공연으로 돌아가기',
						closeOnOverlay: false,
						onConfirm: async () => {
							this.selectedSeats = [];
							this.entryToken = null;
							if (this.concert?.queueEnabled) {
								await this.enterQueue();
							} else {
								await this.loadSeatMap(false);
							}
						},
						onCancel: async () => {
							await this.releaseSessionOnLeave();
							this.allowLeave = true;
							const fallback = this.concertId !== null ? `/concert/${this.concertId}` : '/concert';
							goBackOrFallback(fallback);
						}
					});
				}
				return;
			}
			this.remainingSec -= 1;
		}, 1000);
	}

	private getEntryHeaders(): HeadersInit | undefined {
		return this.entryToken ? { 'X-Entry-Token': this.entryToken } : undefined;
	}

	initialize = async (
		concertId: number,
		initialSessionId: number | null,
		resumeBookingId: number | null = null
	): Promise<void> => {
		this.destroyed = false;
		this.releasedOnLeave = false;
		this.concertId = concertId;
		this.phase = 'loading';
		this.errorMessage = null;
		this.selectedSeats = [];
		this.pendingBooking = null;
		this.entryToken = null;
		this.queueStatus = null;

		if (
			resumeBookingId === null &&
			typeof window !== 'undefined' &&
			window.location.pathname.startsWith('/booking/pay/')
		) {
			void goto(buildBookingSeatHref(concertId, initialSessionId), {
				replaceState: true
			});
		}

		try {
			const [dto, myBookingsPage] = await Promise.all([
				api<RawConcertDetailDto>(CONCERT_API.detail(concertId)),
				auth.isLoggedIn
					? api<MyBookingsPageDto>(`${CONCERT_API.bookings}?size=50`).catch(() => null)
					: Promise.resolve(null)
			]);
			if (this.destroyed || !dto) return;

			const confirmedForConcert = (myBookingsPage?.items ?? []).filter(
				(b) => b.concertId === concertId && b.status === 'CONFIRMED'
			);
			const bookedSessionIds = new Set<number>();
			for (const b of confirmedForConcert) {
				if (typeof b.sessionId === 'number' && b.sessionId > 0) {
					bookedSessionIds.add(b.sessionId);
				}
			}

			const sessions: ConcertBookingSession[] = Array.isArray(dto.sessions)
				? dto.sessions
						.filter((s) => typeof s?.id === 'number')
						.map((s) => {
							const st = s.saleStatus?.trim().toUpperCase() ?? '';
							return {
								id: s.id,
								startsAt: s.startsAt ?? dto.startsAt ?? '',
								saleStatus: st,
								isClosed: st === 'CLOSED',
								isBooked: bookedSessionIds.has(s.id)
							};
						})
				: [];

			this.concert = {
				id: dto.id,
				title: dto.title?.trim() || `공연 #${dto.id}`,
				venueName: dto.venue?.name?.trim() || '',
				posterUrl: dto.posterUrl?.trim() || '',
				startsAt: dto.startsAt ?? '',
				queueEnabled: Boolean(dto.queueEnabled),
				maxSeatsPerUser:
					typeof dto.maxSeatsPerUser === 'number' && dto.maxSeatsPerUser > 0
						? dto.maxSeatsPerUser
						: 4,
				saleStatus: dto.saleStatus?.trim().toUpperCase() ?? '',
				sessions
			};

			// 결제 거절 후 기존 PENDING 선점으로 재결제 복귀 (QA 2-5)
			if (resumeBookingId !== null) {
				const resumed = await this.tryResumePendingBooking(resumeBookingId, initialSessionId);
				if (resumed || this.destroyed) return;
				if (
					typeof window !== 'undefined' &&
					window.location.pathname.startsWith('/booking/pay/')
				) {
					void goto(buildBookingSeatHref(concertId, initialSessionId), {
						replaceState: true
					});
				}
			}

			// 회차 선택 결정 (이미 예매한 회차 차단 · 쿼리 파라미터 우선 -> 첫 예매 가능 회차)
			if (sessions.length > 0) {
				if (initialSessionId !== null) {
					const requestedExact = sessions.find((s) => s.id === initialSessionId);
					if (requestedExact?.isBooked) {
						this.phase = 'error';
						this.errorMessage = '이미 예매한 회차입니다. 마이페이지 예매 내역에서 확인해 주세요.';
						return;
					}
				}
				const requested =
					initialSessionId !== null
						? sessions.find((s) => s.id === initialSessionId && !s.isClosed && !s.isBooked)
						: null;
				const firstOpen = sessions.find((s) => !s.isClosed && !s.isBooked) ?? null;
				this.selectedSessionId = requested?.id ?? firstOpen?.id ?? null;
				if (this.selectedSessionId === null) {
					const hasAnyBooked = sessions.some((s) => s.isBooked);
					this.phase = 'error';
					this.errorMessage = hasAnyBooked
						? '이미 예매한 회차입니다. 마이페이지 예매 내역에서 확인해 주세요.'
						: '예매 가능한 회차가 없습니다.';
					return;
				}
			} else {
				if (confirmedForConcert.length > 0) {
					this.phase = 'error';
					this.errorMessage = '이미 예매한 공연입니다. 마이페이지 예매 내역에서 확인해 주세요.';
					return;
				}
				this.selectedSessionId = initialSessionId;
			}

			if (this.concert.queueEnabled) {
				await this.enterQueue();
			} else {
				await this.loadSeatMap();
			}
		} catch (err) {
			if (this.destroyed) return;
			console.error('Failed to initialize concert booking:', err);
			this.phase = 'error';
			this.errorMessage = '공연 정보를 불러오지 못했습니다.';
		}
	};

	private tryResumePendingBooking = async (
		bookingId: number,
		initialSessionId: number | null
	): Promise<boolean> => {
		try {
			const draft = loadBookingPaymentDraft();
			const detail = await api<ResumableBookingDetailDto>(CONCERT_API.booking(bookingId));
			if (this.destroyed) return false;

			if (!detail || detail.status !== 'PENDING') {
				clearBookingPaymentDraft();
				toast.info('좌석 선점이 만료되었습니다. 좌석을 다시 선택해 주세요.');
				return false;
			}

			const pgOrderId =
				(draft && draft.bookingId === bookingId && draft.pgOrderId) ||
				detail.pgOrderId ||
				'';
			if (!pgOrderId) {
				clearBookingPaymentDraft();
				return false;
			}

			const amount =
				typeof detail.totalPrice === 'number' && detail.totalPrice > 0
					? detail.totalPrice
					: (draft?.amount ?? 0);

			this.selectedSessionId =
				initialSessionId ??
				(draft && draft.bookingId === bookingId ? draft.sessionId : null) ??
				this.concert?.sessions[0]?.id ??
				null;

			if (Array.isArray(detail.seats) && detail.seats.length > 0) {
				this.selectedSeats = detail.seats.map((s, idx) => ({
					id: typeof s.id === 'number' ? s.id : idx + 1,
					floorName: String(s.floor ?? '').trim(),
					sectionName: String(s.section ?? '').trim(),
					row: s.row ?? '',
					number: s.number ?? '',
					price: typeof s.price === 'number' ? s.price : 0
				}));
			}

			this.pendingBooking = {
				bookingId,
				amount,
				pgOrderId,
				status: 'PENDING',
				expiresAt: detail.expiresAt ?? null,
				expiresIn: detail.expiresIn ?? null
			};

			let remain = typeof detail.expiresIn === 'number' && detail.expiresIn > 0
				? detail.expiresIn
				: null;
			if (remain === null && detail.expiresAt) {
				const diffSec = Math.floor((Date.parse(detail.expiresAt) - Date.now()) / 1000);
				if (Number.isFinite(diffSec) && diffSec > 0) {
					remain = diffSec;
				}
			}
			this.startCountdown(remain ?? 300);

			this.phase = 'payment';
			this.widgetError = null;
			this.isWidgetReady = false;
			return true;
		} catch {
			clearBookingPaymentDraft();
			toast.info('기존 선점 정보를 확인하지 못했습니다. 좌석을 다시 선택해 주세요.');
			return false;
		}
	};

	private enterQueue = async (): Promise<void> => {
		if (this.concertId === null || this.destroyed) return;
		this.clearPollTimer();
		this.phase = 'queue';
		// 대기열 중 다음 단계 전환 렉 최소화를 위해 토스 결제 SDK를 백그라운드 프리로드
		void loadTossPaymentsSdk().catch(() => { });

		try {
			const status = await api<QueueStatusDto>(CONCERT_API.queue(this.concertId), {
				method: 'POST'
			});
			trackGa('join_queue', { concert_id: this.concertId });
			if (this.destroyed) return;
			await this.handleQueueStatus(status);
		} catch (err) {
			if (this.destroyed) return;
			const code = (err as { code?: string })?.code;

			if (code === 'ALREADY_IN_QUEUE') {
				await this.pollQueueStatus();
				return;
			}
			if (code === 'QUEUE_DISABLED') {
				await this.loadSeatMap();
				return;
			}
			if (code === 'SOLD_OUT') {
				this.queueStatus = { state: 'SOLD_OUT' };
				return;
			}
			if (code === 'QUEUE_NOT_OPEN') {
				this.phase = 'error';
				this.errorMessage = '아직 예매 대기열이 열리지 않았습니다.';
				return;
			}
			if (code === 'QUEUE_CLOSED') {
				this.phase = 'error';
				this.errorMessage = '예매 대기열이 마감되었습니다.';
				return;
			}

			console.error('Queue enter failed:', err);
			this.phase = 'error';
			this.errorMessage =
				err instanceof Error && err.message
					? err.message
					: '대기열 입장에 실패했습니다. 잠시 후 다시 시도해 주세요.';
		}
	};

	private pollQueueStatus = async (): Promise<void> => {
		if (this.concertId === null || this.destroyed) return;
		this.clearPollTimer();

		try {
			const status = await api<QueueStatusDto>(
				CONCERT_API.queueStatus(this.concertId)
			);
			if (this.destroyed) return;
			await this.handleQueueStatus(status);
		} catch (err) {
			if (this.destroyed) return;
			const code = (err as { code?: string })?.code;
			if (code === 'NOT_IN_QUEUE') {
				await this.enterQueue();
				return;
			}
			if (code === 'QUEUE_CLOSED') {
				this.phase = 'error';
				this.errorMessage = '예매 대기열이 마감되었습니다.';
				return;
			}
			// 일시 오류 시 5초 뒤 재조회
			this.pollTimer = setTimeout(() => void this.pollQueueStatus(), 5_000);
		}
	};

	/**
	 * 앱/탭이 백그라운드에서 복귀했을 때 대기열 폴링 재개
	 * - 웹뷰·모바일 브라우저는 백그라운드에서 타이머가 멈추거나 지연될 수 있어 즉시 순번을 재조회
	 */
	resumeQueuePolling = (): void => {
		if (this.destroyed || this.phase !== 'queue') return;
		void this.pollQueueStatus();
	};

	private handleQueueStatus = async (status: QueueStatusDto): Promise<void> => {
		this.queueStatus = status;

		if (status.state === 'ADMITTED') {
			this.clearPollTimer();
			this.entryToken = status.entryToken ?? null;
			await this.loadSeatMap();
			return;
		}

		if (status.state === 'WAITING') {
			// v2 명세 §4-2: 반드시 pollAfterMs 주기대로 조회
			const delay =
				typeof status.pollAfterMs === 'number' && status.pollAfterMs >= 1000
					? status.pollAfterMs
					: 3000;
			this.pollTimer = setTimeout(() => void this.pollQueueStatus(), delay);
			return;
		}

		// EXPIRED / SOLD_OUT -> 폴링 중지
		this.clearPollTimer();
	};

	loadSeatMap = async (preserveSelected = false): Promise<void> => {
		if (this.concertId === null || this.destroyed) return;

		const token = ++this.seatLoadToken;
		this.isLoadingSeats = true;
		this.phase = 'seats';
		this.errorMessage = null;

		try {
			const qs =
				this.selectedSessionId !== null
					? `?sessionId=${this.selectedSessionId}`
					: '';
			const map = await api<SeatMapDto>(`${CONCERT_API.seats(this.concertId)}${qs}`, {
				headers: this.getEntryHeaders()
			});
			if (this.destroyed || token !== this.seatLoadToken) return;

			this.seatMap = map;
			if (preserveSelected && this.selectedSeats.length > 0) {
				const availableIds = new Set<number>();
				for (const floor of map.floors ?? []) {
					for (const sec of floor.sections ?? []) {
						for (const seat of sec.seats ?? []) {
							if (seat.status === 'AVAILABLE') {
								availableIds.add(seat.id);
							}
						}
					}
				}
				const prevCount = this.selectedSeats.length;
				const nextSelected = this.selectedSeats.filter((s) => availableIds.has(s.id));
				const removedCount = prevCount - nextSelected.length;
				this.selectedSeats = nextSelected;

				if (removedCount > 0) {
					toast.info(`이미 선택된 좌석 ${removedCount}매가 선택에서 제외되었습니다.`);
				}
			} else {
				this.selectedSeats = [];
			}
			if (map.floors && map.floors.length > 0) {
				const stillExists = map.floors.some((f) => String(f.id) === this.activeFloorId);
				if (!stillExists) {
					this.activeFloorId = String(map.floors[0].id);
				}
			}
			if (
				(this.remainingSec === null || this.remainingSec <= 0) &&
				typeof map.expiresIn === 'number' &&
				map.expiresIn > 0
			) {
				this.startCountdown(map.expiresIn);
			}
		} catch (err) {
			if (this.destroyed || token !== this.seatLoadToken) return;
			const code = (err as { code?: string })?.code;
			if (
				code === 'ENTRY_TOKEN_REQUIRED' ||
				code === 'ENTRY_TOKEN_INVALID' ||
				code === 'QUEUE_NOT_ADMITTED'
			) {
				this.entryToken = null;
				await this.enterQueue();
				return;
			}
			console.error('Failed to load seat map:', err);
			this.phase = 'error';
			this.errorMessage =
				code === 'SESSION_REQUIRED'
					? '예매할 회차를 선택해 주세요.'
					: code === 'SESSION_NOT_FOUND'
						? '선택한 회차 정보를 찾을 수 없습니다.'
						: '좌석 배치도를 불러오지 못했습니다.';
		} finally {
			if (token === this.seatLoadToken) {
				this.isLoadingSeats = false;
			}
		}
	};

	selectFloor = (floorId: string): void => {
		this.activeFloorId = floorId;
	};

	changeSession = async (sessionId: number): Promise<void> => {
		if (this.selectedSessionId === sessionId) return;
		const target = this.concert?.sessions.find((s) => s.id === sessionId);
		if (target?.isClosed || target?.isBooked) return;

		if (this.selectedSeats.length > 0) {
			const confirmed = await alertDialog.confirm({
				title: '회차를 변경하시겠습니까?',
				description: '회차를 변경하면 현재 선택한 좌석 기록이 모두 사라집니다.',
				confirmText: '변경하기',
				cancelText: '취소',
				closeOnOverlay: true
			});
			if (!confirmed || this.destroyed) return;
		}

		this.selectedSessionId = sessionId;
		void this.loadSeatMap();
	};

	toggleSeat = (seat: SelectedSeatItem): void => {
		const exists = this.selectedSeats.some((s) => s.id === seat.id);
		if (exists) {
			this.selectedSeats = this.selectedSeats.filter((s) => s.id !== seat.id);
			return;
		}
		if (this.selectedSeats.length >= this.maxSeats) {
			toast.info(`1인 최대 ${this.maxSeats}매까지 선택할 수 있습니다.`);
			return;
		}
		this.selectedSeats = [...this.selectedSeats, seat];
	};

	removeSelectedSeat = (seatId: number): void => {
		this.selectedSeats = this.selectedSeats.filter((s) => s.id !== seatId);
	};

	createBooking = async (): Promise<void> => {
		if (this.concertId === null || this.isCreatingBooking || this.selectedSeats.length === 0) {
			return;
		}

		this.isCreatingBooking = true;
		try {
			const created = await api<BookingCreatedDto>(
				`${CONCERT_API.detail(this.concertId)}/bookings`,
				{
					method: 'POST',
					headers: this.getEntryHeaders(),
					body: JSON.stringify({
						seatIds: this.selectedSeats.map((s) => s.id)
					})
				}
			);
			if (this.destroyed || !created) return;

			trackGa('hold_seats', {
				concert_id: this.concertId,
				value: created.amount,
				items: [{ item_id: `concert-${this.concertId}`, quantity: this.selectedSeats.length }]
			});
			this.pendingBooking = created;
			this.phase = 'payment';
			this.widgetError = null;
			this.isWidgetReady = false;
			if (this.remainingSec === null || this.remainingSec <= 0) {
				this.startCountdown(created.expiresIn ?? 420);
			}
			void goto(buildBookingPayHref(this.concertId, this.selectedSessionId), {
				replaceState: true
			});
		} catch (err) {
			if (this.destroyed) return;
			const apiErr = err as { code?: string; message?: string; result?: { bookingId?: number } };
			const code = apiErr?.code;

			if (code === 'HOLD_EXISTS') {
				const existingId = apiErr?.result?.bookingId;
				if (typeof existingId === 'number') {
					void alertDialog.danger({
						title: '진행 중인 좌석 선점이 있습니다',
						description:
							'이 공연에 결제 대기 중인 기존 선점이 남아 있습니다.\n기존 선점을 취소하고 새로 선택한 좌석으로 진행할까요?',
						confirmText: '기존 선점 취소',
						cancelText: '유지하기',
						closeOnOverlay: true,
						onConfirm: async () => {
							await api(CONCERT_API.bookingCancel(existingId), { method: 'POST' });
							toast.success('기존 선점을 취소했습니다. 다시 시도해 주세요.');
							await this.loadSeatMap();
						}
					});
				} else {
					toast.error('이미 결제 대기 중인 좌석 선점이 있습니다. 마이페이지에서 확인해 주세요.');
				}
				return;
			}

			if (code === 'SEAT_TAKEN' || code === 'SEAT_LOCKED') {
				toast.error('이미 다른 사용자가 선택한 좌석이 포함되어 있습니다. 좌석을 다시 확인해 주세요.');
				await this.loadSeatMap();
				return;
			}

			if (code === 'SEAT_LIMIT_EXCEEDED' || code === 'ALREADY_PAID') {
				toast.error('이미 이 회차에 확정된 예매가 있습니다.');
				return;
			}

			if (code === 'SESSION_CLOSED') {
				toast.error('이미 시작한 회차는 예매할 수 없습니다.');
				return;
			}

			if (code === 'SEAT_SESSION_MISMATCH') {
				toast.error('서로 다른 회차의 좌석은 함께 예매할 수 없습니다.');
				await this.loadSeatMap();
				return;
			}

			if (
				code === 'ENTRY_TOKEN_REQUIRED' ||
				code === 'ENTRY_TOKEN_INVALID' ||
				code === 'QUEUE_NOT_ADMITTED'
			) {
				toast.info('대기열 인증이 만료되어 다시 입장합니다.');
				this.entryToken = null;
				await this.enterQueue();
				return;
			}

			console.error('Failed to create booking:', err);
			toast.error(apiErr?.message || '좌석 선점에 실패했습니다.');
		} finally {
			this.isCreatingBooking = false;
		}
	};

	private async ensureTossWidgets(
		methodsSelector: string,
		agreementSelector: string,
		amount: number,
		forceRemount = false
	): Promise<void> {
		if (!TOSS_CLIENT_KEY) {
			throw new Error('결제 클라이언트 키가 설정되지 않았습니다.');
		}

		if (this.widgetMountPromise) {
			await this.widgetMountPromise;
		}

		if (!forceRemount && this.widgets && this.isWidgetReady) {
			await this.widgets.setAmount({
				currency: 'KRW',
				value: Math.max(1000, amount)
			});
			return;
		}

		const run = async () => {
			this.isMountingWidget = true;
			this.widgetError = null;
			this.isWidgetReady = false;

			await this.destroyTossWidgets();

			const TossPayments = await loadTossPaymentsSdk();
			if (this.destroyed) return;

			const customerKey = auth.user?.userId
				? `indig_member_${auth.user.userId}`
				: TossPayments.ANONYMOUS;
			const tossPayments = TossPayments(TOSS_CLIENT_KEY);
			const widgets = tossPayments.widgets({ customerKey });

			await widgets.setAmount({
				currency: 'KRW',
				value: Math.max(1000, amount)
			});

			const [methodsHandle, agreementHandle] = await Promise.all([
				widgets.renderPaymentMethods({ selector: methodsSelector }),
				widgets.renderAgreement({ selector: agreementSelector })
			]);

			if (this.destroyed) {
				await methodsHandle?.destroy?.();
				await agreementHandle?.destroy?.();
				return;
			}

			this.widgets = widgets;
			this.paymentMethodsHandle = methodsHandle;
			this.agreementHandle = agreementHandle;
			this.isWidgetReady = true;
		};

		this.widgetMountPromise = run().finally(() => {
			this.isMountingWidget = false;
			this.widgetMountPromise = null;
		});

		await this.widgetMountPromise;
	}

	/** 좌석 선택 단계에서 백그라운드로 토스 결제 위젯을 미리 마운트 */
	preloadTossWidgets = async (
		methodsSelector: string,
		agreementSelector: string
	): Promise<void> => {
		if (this.destroyed || !TOSS_CLIENT_KEY || this.isWidgetReady || this.widgetMountPromise) {
			return;
		}
		try {
			await this.ensureTossWidgets(
				methodsSelector,
				agreementSelector,
				Math.max(1000, this.totalPrice || 1000)
			);
		} catch {
			// 백그라운드 프리로드 실패 시 결제 단계 진입 시점에 재시도
		}
	};

	mountTossWidgets = async (
		methodsSelector: string,
		agreementSelector: string,
		forceRemount = false
	): Promise<void> => {
		if (!this.pendingBooking) return;

		if (!TOSS_CLIENT_KEY) {
			this.widgetError = '결제 클라이언트 키가 설정되지 않았습니다.';
			return;
		}

		this.widgetError = null;
		try {
			await this.ensureTossWidgets(
				methodsSelector,
				agreementSelector,
				this.pendingBooking.amount,
				forceRemount
			);
		} catch (err) {
			console.error('Failed to mount Toss widgets for booking:', err);
			this.widgetError = '결제 위젯을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
		}
	};

	requestPayment = async (): Promise<void> => {
		if (
			!this.pendingBooking ||
			!this.concert ||
			!this.widgets ||
			!this.isWidgetReady ||
			this.isRequestingPayment
		) {
			return;
		}

		this.isRequestingPayment = true;
		try {
			const seatLabels = this.selectedSeats.map(formatSelectedSeatLabel);
			const sessionStartsAt = this.selectedSession?.startsAt || this.concert.startsAt;
			const orderName =
				seatLabels.length > 1
					? `${this.concert.title} (${seatLabels.length}매)`
					: `${this.concert.title} 티켓`;

			saveBookingPaymentDraft({
				bookingId: this.pendingBooking.bookingId,
				concertId: this.concert.id,
				sessionId: this.selectedSessionId,
				concertTitle: this.concert.title,
				sessionStartsAt,
				venueName: this.concert.venueName,
				pgOrderId: this.pendingBooking.pgOrderId,
				amount: this.pendingBooking.amount,
				seatLabels
			});

			const origin = window.location.origin;
			const sessionParam =
				this.selectedSessionId !== null ? `&sessionId=${this.selectedSessionId}` : '';
			const successUrl = `${origin}${PAYMENT_SUCCESS_ROUTE_PATH}?flow=ticket&bookingId=${this.pendingBooking.bookingId}&concertId=${this.concert.id}${sessionParam}`;
			const failUrl = `${origin}${PAYMENT_FAIL_ROUTE_PATH}?flow=ticket&bookingId=${this.pendingBooking.bookingId}&concertId=${this.concert.id}${sessionParam}`;

			trackGa('begin_checkout', {
				order_type: 'TICKET',
				concert_id: this.concert.id,
				value: this.pendingBooking.amount,
				items: [{ item_id: `concert-${this.concert.id}`, quantity: seatLabels.length }]
			});
			await this.widgets.requestPayment({
				orderId: this.pendingBooking.pgOrderId,
				orderName,
				successUrl,
				failUrl,
				customerName: auth.user?.nickname || undefined,
				...(isNativeApp.current ? { card: { appScheme: NATIVE_APP_SCHEME } } : {})
			});
		} catch (err) {
			const code = (err as { code?: string })?.code;
			const message = (err as { message?: string })?.message?.trim();
			if (code === 'USER_CANCEL' || code === 'PAY_PROCESS_CANCELED') {
				toast.info('결제를 취소했습니다.');
			} else if (code === 'NEED_AGREEMENT_WITH_REQUIRED_TERMS') {
				toast.info('필수 약관에 동의해 주세요.');
			} else {
				console.error('Ticket payment request failed:', err);
				toast.error(message || '결제 요청 중 오류가 발생했습니다.');
			}
		} finally {
			this.isRequestingPayment = false;
		}
	};

	returnToSeats = async (cancelServerHold = true): Promise<void> => {
		if (this.isCancellingHold) return;
		const bookingId = this.pendingBooking?.bookingId;

		this.isCancellingHold = true;
		try {
			if (cancelServerHold && typeof bookingId === 'number') {
				await api(CONCERT_API.bookingCancel(bookingId), { method: 'POST' });
			}
			this.pendingBooking = null;
			await this.loadSeatMap(true);
		} catch (err) {
			console.error('Failed to release pending booking:', err);
			this.pendingBooking = null;
			await this.loadSeatMap(true);
		} finally {
			this.isCancellingHold = false;
			if (!this.destroyed && this.concertId !== null) {
				void goto(buildBookingSeatHref(this.concertId, this.selectedSessionId), {
					replaceState: true
				});
			}
		}
	};

	shouldConfirmLeave = (): boolean => {
		return (
			!this.allowLeave &&
			(this.phase === 'queue' || this.phase === 'seats' || this.phase === 'payment')
		);
	};

	private confirmLeave = async (): Promise<boolean> => {
		if (this.isConfirmingLeave) return false;
		this.isConfirmingLeave = true;
		try {
			const description =
				this.phase === 'payment'
					? '결제를 중단하고 나가면 선점 중인 좌석이 해제되며 처음부터 다시 진행해야 합니다.'
					: this.phase === 'queue'
						? '대기열에서 나가면 현재 대기 순번이 초기화됩니다.'
						: '현재 선택한 좌석 정보가 초기화됩니다.';

			return await alertDialog.confirm({
				title: '예매를 중단하고 나가시겠습니까?',
				description,
				confirmText: '나가기',
				cancelText: '계속 예매',
				closeOnOverlay: true
			});
		} finally {
			this.isConfirmingLeave = false;
		}
	};

	private releaseSessionOnLeave = async (): Promise<void> => {
		if (this.releasedOnLeave) return;
		this.releasedOnLeave = true;

		const bookingId = this.pendingBooking?.bookingId;
		this.pendingBooking = null;

		const tasks: Promise<unknown>[] = [];
		if (typeof bookingId === 'number') {
			tasks.push(
				api(CONCERT_API.bookingCancel(bookingId), { method: 'POST' }).catch(() => {})
			);
		}
		if (
			this.concertId !== null &&
			(this.concert?.queueEnabled || this.entryToken !== null || this.phase === 'queue')
		) {
			this.entryToken = null;
			tasks.push(
				api(CONCERT_API.queue(this.concertId), { method: 'DELETE' }).catch(() => {})
			);
		}
		if (tasks.length > 0) {
			await Promise.allSettled(tasks);
		}
	};

	goBackToConcert = async (): Promise<void> => {
		if (this.phase === 'payment') {
			await this.returnToSeats(true);
			return;
		}
		if (this.shouldConfirmLeave()) {
			const confirmed = await this.confirmLeave();
			if (!confirmed) return;
		}
		await this.releaseSessionOnLeave();
		this.allowLeave = true;
		const fallback = this.concertId !== null ? `/concert/${this.concertId}` : '/concert';
		goBackOrFallback(fallback);
	};

	handlePopstateLeave = async (): Promise<void> => {
		if (this.phase === 'payment') {
			await this.returnToSeats(true);
			return;
		}
		const confirmed = await this.confirmLeave();
		if (!confirmed) return;
		await this.releaseSessionOnLeave();
		this.allowLeave = true;
		const fallback = this.concertId !== null ? `/concert/${this.concertId}` : '/concert';
		goBackOrFallback(fallback);
	};

	private async destroyTossWidgets(): Promise<void> {
		cleanupTossPaymentOverlays();
		try {
			await this.paymentMethodsHandle?.destroy?.();
			await this.agreementHandle?.destroy?.();
		} catch {
			// ignore
		}
		this.paymentMethodsHandle = null;
		this.agreementHandle = null;
		this.widgets = null;
		this.isWidgetReady = false;
	}

	cleanup = (): void => {
		this.destroyed = true;
		this.clearPollTimer();
		this.clearCountdownTimer();
		void this.destroyTossWidgets();

		// 대기열 대기 중에 화면을 나가면 이탈 호출 (best-effort)
		if (
			!this.releasedOnLeave &&
			this.concertId !== null &&
			this.phase === 'queue' &&
			this.queueStatus?.state === 'WAITING'
		) {
			void api(CONCERT_API.queue(this.concertId), { method: 'DELETE' }).catch(() => {});
		}
	};
}
