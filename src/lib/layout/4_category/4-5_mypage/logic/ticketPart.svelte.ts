import { goto } from '$app/navigation';
import { api } from '#lib/auth/auth.svelte';
import { alertDialog } from '#lib/common/logic/alertDialog.svelte';
import { qrDialog } from '#lib/common/logic/qrDialog.svelte';
import { toast } from '#lib/common/logic/toast.svelte';
import { formatWon } from '#lib/common/utils/format';
import { CONCERT_API } from '#lib/config/endpoints';
import { prefetchDetailApi } from '../../_shared/logic/detailPrefetch';
import { concertDetailState } from '../../4-2_concert/logic/concertDetailState.svelte';

export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | string;

export type EntryStatus =
	| 'NOT_OPEN'
	| 'AVAILABLE'
	| 'CHECKED_IN'
	| 'CLOSED'
	| 'UNAVAILABLE'
	| string;

export type TicketFilterKey = 'ALL' | 'CONFIRMED' | 'PENDING' | 'CANCELLED';

export interface BookingSummaryDto {
	bookingId: number;
	status: BookingStatus;
	totalPrice: number;
	createdAt: string;
	concertId: number;
	concertTitle: string;
	startsAt: string;
	sessionId?: number | null;
	entryStatus: EntryStatus;
	serverTime?: string | null;
	entryQrOpensAt?: string | null;
	entryQrClosesAt?: string | null;
	checkedInAt?: string | null;
}

export interface BookingSeatDto {
	id: number;
	floor?: string | number | null;
	section?: string | number | null;
	row?: string | number | null;
	number?: string | number | null;
	price: number;
}

export interface BookingConcertDto {
	id: number;
	title: string;
	startsAt: string;
	venueName?: string | null;
	sessionId?: number | null;
}

export interface BookingDetailDto {
	bookingId: number;
	status: BookingStatus;
	totalPrice: number;
	pgOrderId?: string | null;
	createdAt: string;
	expiresAt?: string | null;
	expiresIn?: number | null;
	entryStatus: EntryStatus;
	serverTime?: string | null;
	entryQrOpensAt?: string | null;
	entryQrClosesAt?: string | null;
	checkedInAt?: string | null;
	concert: BookingConcertDto;
	seats?: BookingSeatDto[] | null;
}

export interface TicketFilterTab {
	key: TicketFilterKey;
	label: string;
	count: number;
}

interface BookingCursorResponse {
	items?: BookingSummaryDto[] | null;
	nextCursor?: string | null;
	hasNext?: boolean;
}

const PAGE_SIZE = 20;
const CANCEL_DEADLINE_MS = 24 * 60 * 60 * 1000;
const DETAIL_FRESH_MS = 15_000;
const ISO_CACHE_MAX = 512;
const isoMsCache = new Map<string, number>();

export function parseIsoMsCached(iso?: string | null): number {
	if (!iso) return Number.NaN;
	const cached = isoMsCache.get(iso);
	if (cached !== undefined) return cached;
	const ms = Date.parse(iso);
	if (isoMsCache.size >= ISO_CACHE_MAX) {
		const oldest = isoMsCache.keys().next().value;
		if (oldest !== undefined) isoMsCache.delete(oldest);
	}
	isoMsCache.set(iso, ms);
	return ms;
}

const KST_DATE_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
	timeZone: 'Asia/Seoul',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	weekday: 'short'
});

const KST_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
	timeZone: 'Asia/Seoul',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false
});

const KST_DATETIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
	timeZone: 'Asia/Seoul',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hour12: false
});

export function formatTicketPrice(price: number): string {
	return formatWon(Math.max(0, Math.round(price))) || '0원';
}

export function formatKstSessionDateTime(iso?: string | null): string {
	if (!iso) return '-';
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) return iso;
	const date = new Date(ms);
	return `${KST_DATE_FORMATTER.format(date)} ${KST_TIME_FORMATTER.format(date)}`;
}

export function formatKstDateTime(iso?: string | null): string {
	if (!iso) return '-';
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) return iso;
	return KST_DATETIME_FORMATTER.format(new Date(ms));
}

export function formatKstTime(iso?: string | null): string {
	if (!iso) return '-';
	const ms = Date.parse(iso);
	if (Number.isNaN(ms)) return iso;
	return KST_TIME_FORMATTER.format(new Date(ms));
}

export function formatCountdown(remainingMs: number): string {
	const safeSec = Math.max(0, Math.ceil(remainingMs / 1000));
	const days = Math.floor(safeSec / 86400);
	const hours = Math.floor((safeSec % 86400) / 3600);
	const mins = Math.floor((safeSec % 3600) / 60);
	const secs = safeSec % 60;

	const hh = String(hours).padStart(2, '0');
	const mm = String(mins).padStart(2, '0');
	const ss = String(secs).padStart(2, '0');

	if (days > 0) return `${days}일 ${hh}:${mm}:${ss}`;
	if (hours > 0) return `${hh}:${mm}:${ss}`;
	return `${mm}:${ss}`;
}

export function formatSeatLabel(seat: BookingSeatDto): string {
	const parts: string[] = [];
	const floor = String(seat.floor ?? '').trim();
	const section = String(seat.section ?? '').trim();
	const row = String(seat.row ?? '').trim();
	const num = String(seat.number ?? '').trim();
	if (floor) parts.push(floor);
	if (section) parts.push(`${section}구역`);
	if (row) parts.push(`${row}열`);
	if (num) parts.push(`${num}번`);
	return parts.length > 0 ? parts.join(' ') : `좌석 #${seat.id}`;
}

export function getBookingStatusMeta(status: BookingStatus): {
	label: string;
	tone: 'confirmed' | 'pending' | 'cancelled';
} {
	switch (status) {
		case 'CONFIRMED':
			return { label: '예매 확정', tone: 'confirmed' };
		case 'PENDING':
			return { label: '결제 대기', tone: 'pending' };
		case 'CANCELLED':
			return { label: '예매 취소', tone: 'cancelled' };
		case 'EXPIRED':
			return { label: '만료됨', tone: 'cancelled' };
		default:
			return { label: status || '상태 확인 중', tone: 'pending' };
	}
}

export function getEntryStatusBadge(
	entryStatus: EntryStatus,
	bookingStatus: BookingStatus
): { label: string; tone: 'available' | 'waiting' | 'checked' | 'closed' | 'muted' } | null {
	switch (entryStatus) {
		case 'AVAILABLE':
			return { label: 'QR 입장 가능', tone: 'available' };
		case 'NOT_OPEN':
			return { label: 'QR 공개 예정', tone: 'waiting' };
		case 'CHECKED_IN':
			return { label: '입장 완료 · 관람중', tone: 'checked' };
		case 'CLOSED':
			return { label: '입장 마감', tone: 'closed' };
		case 'UNAVAILABLE':
			if (bookingStatus === 'PENDING') return { label: '결제 전', tone: 'muted' };
			return null;
		default:
			return null;
	}
}

export function canCancelBooking(booking: BookingSummaryDto, serverNowMs: number): boolean {
	if (booking.status === 'PENDING') return true;
	if (booking.status !== 'CONFIRMED') return false;
	if (booking.entryStatus === 'CHECKED_IN' || booking.entryStatus === 'CLOSED') return false;
	const startsMs = parseIsoMsCached(booking.startsAt);
	if (Number.isNaN(startsMs)) return true;
	return startsMs - serverNowMs > CANCEL_DEADLINE_MS;
}

/**
 * 마이페이지 > 공연 예매 내역 컨트롤러 (v3 회차 · 검표 명세 준수)
 * - GET /api/concerts/bookings (열 때 한 번만 커서 조회)
 * - GET /api/concerts/bookings/{id} (티켓 펼칠 때 상세 조회)
 * - 입장 QR 표시는 공용 `qrDialog`에 위임
 * - POST /api/concerts/bookings/{id}/cancel (예매 취소 · 환불)
 */
export class TicketPartController {
	bookings = $state<BookingSummaryDto[]>([]);
	detailsById = $state<Record<number, BookingDetailDto>>({});
	loadingDetailIds = $state<Record<number, boolean>>({});

	activeFilter = $state<TicketFilterKey>('ALL');
	expandedBookingId = $state<number | null>(null);
	highlightedBookingId = $state<number | null>(null);

	isLoading = $state(false);
	isLoadingMore = $state(false);
	cancellingBookingId = $state<number | null>(null);
	errorMessage = $state<string | null>(null);
	nextCursor = $state<string | null>(null);
	hasNext = $state(false);

	// ── 서버 시각 보정 및 1초 카운트다운 시계 ──
	serverOffsetMs = $state(0);
	nowMs = $state(Date.now());

	private loaded = false;
	private active = false;
	private clockTimer: ReturnType<typeof setInterval> | null = null;
	private visibilityBound = false;
	private highlightTimer: ReturnType<typeof setTimeout> | null = null;
	private detailFetchedAt = new Map<number, number>();

	private triggerHighlight(bookingId: number): void {
		if (this.highlightTimer !== null) {
			clearTimeout(this.highlightTimer);
		}
		this.highlightedBookingId = bookingId;
		this.highlightTimer = setTimeout(() => {
			this.highlightTimer = null;
			if (this.highlightedBookingId === bookingId) {
				this.highlightedBookingId = null;
			}
		}, 2600);
	}

	/**
	 * `/mypage/ticket?bookingId={id}` 진입 시 해당 예매를 찾아 자동 펼침 + 하이라이트
	 * - 첫 페이지 목록에 없는 오래된 예매라면 단건 상세(GET /api/concerts/bookings/{id})로 직접 조회해 상단에 고정
	 */
	focusBooking = async (bookingId: number): Promise<void> => {
		if (!Number.isFinite(bookingId) || bookingId <= 0) return;

		this.activeFilter = 'ALL';
		if (!this.loaded) {
			await this.load();
		}

		const exists = this.bookings.some((b) => b.bookingId === bookingId);
		if (!exists) {
			try {
				const detail = await api<BookingDetailDto>(CONCERT_API.booking(bookingId));
				if (detail && typeof detail.bookingId === 'number') {
					this.syncServerClock(detail.serverTime);
					this.detailsById = { ...this.detailsById, [bookingId]: detail };
					this.detailFetchedAt.set(bookingId, Date.now());
					const summary: BookingSummaryDto = {
						bookingId: detail.bookingId,
						status: detail.status,
						totalPrice: detail.totalPrice,
						createdAt: detail.createdAt,
						concertId: detail.concert?.id ?? 0,
						concertTitle: detail.concert?.title ?? '공연 예매',
						startsAt: detail.concert?.startsAt ?? detail.createdAt,
						sessionId: detail.concert?.sessionId ?? null,
						entryStatus: detail.entryStatus,
						serverTime: detail.serverTime ?? null,
						entryQrOpensAt: detail.entryQrOpensAt ?? null,
						entryQrClosesAt: detail.entryQrClosesAt ?? null,
						checkedInAt: detail.checkedInAt ?? null
					};
					if (!this.bookings.some((b) => b.bookingId === bookingId)) {
						this.bookings = [summary, ...this.bookings];
					}
				}
			} catch (err) {
				console.error(`Failed to focus booking #${bookingId}:`, err);
				return;
			}
		}

		this.expandedBookingId = bookingId;
		this.triggerHighlight(bookingId);
		this.syncClockState();
		void this.fetchDetail(bookingId, !exists);
	};

	get serverNowMs(): number {
		return this.nowMs + this.serverOffsetMs;
	}

	getServerNowMs(): number {
		return Date.now() + this.serverOffsetMs;
	}

	readonly filterTabs = $derived.by<readonly TicketFilterTab[]>(() => {
		let confirmed = 0;
		let pending = 0;
		let cancelled = 0;
		for (const b of this.bookings) {
			if (b.status === 'CONFIRMED') confirmed++;
			else if (b.status === 'PENDING') pending++;
			else if (b.status === 'CANCELLED' || b.status === 'EXPIRED') cancelled++;
		}
		return [
			{ key: 'ALL', label: '전체', count: this.bookings.length },
			{ key: 'CONFIRMED', label: '예매 확정', count: confirmed },
			{ key: 'PENDING', label: '결제 대기', count: pending },
			{ key: 'CANCELLED', label: '취소 · 만료', count: cancelled }
		];
	});

	private syncServerClock(serverTime?: string | null): void {
		if (!serverTime) return;
		const parsed = Date.parse(serverTime);
		if (!Number.isNaN(parsed)) {
			this.serverOffsetMs = parsed - Date.now();
		}
	}

	/** 화면에 실제로 1초 카운트다운을 표시 중인 예매가 있는지 판별 */
	private hasLiveCountdown(): boolean {
		const nowServer = this.getServerNowMs();
		for (const b of this.bookings) {
			const d = this.detailsById[b.bookingId];
			const entryStatus = d?.entryStatus ?? b.entryStatus;
			if (entryStatus === 'NOT_OPEN') {
				const opensMs = parseIsoMsCached(d?.entryQrOpensAt ?? b.entryQrOpensAt);
				if (!Number.isNaN(opensMs) && opensMs > nowServer - 2000) return true;
			} else if (entryStatus === 'AVAILABLE') {
				const closesMs = parseIsoMsCached(d?.entryQrClosesAt ?? b.entryQrClosesAt);
				if (!Number.isNaN(closesMs) && closesMs > nowServer - 2000) return true;
			}
		}
		return false;
	}

	private syncClockState(): void {
		const visible =
			typeof document === 'undefined' || document.visibilityState === 'visible';
		if (this.active && visible && this.hasLiveCountdown()) {
			this.startClock();
		} else {
			this.stopClock();
		}
	}

	private startClock(): void {
		if (this.clockTimer !== null) return;
		this.nowMs = Date.now();
		this.clockTimer = setInterval(() => {
			this.nowMs = Date.now();
			if (!this.hasLiveCountdown()) {
				this.stopClock();
			}
		}, 1000);
	}

	private stopClock(): void {
		if (this.clockTimer !== null) {
			clearInterval(this.clockTimer);
			this.clockTimer = null;
		}
	}

	private isTerminalBooking(bookingId: number): boolean {
		const detail = this.detailsById[bookingId];
		const summary = this.bookings.find((b) => b.bookingId === bookingId);
		const status = detail?.status ?? summary?.status;
		const entryStatus = detail?.entryStatus ?? summary?.entryStatus;
		return (
			status === 'CANCELLED' ||
			status === 'EXPIRED' ||
			entryStatus === 'CHECKED_IN' ||
			entryStatus === 'CLOSED'
		);
	}

	private handleVisibilityChange = (): void => {
		if (typeof document === 'undefined' || !this.active) return;

		if (document.visibilityState === 'hidden') {
			this.stopClock();
		} else if (document.visibilityState === 'visible') {
			this.nowMs = Date.now();
			this.syncClockState();
			if (this.expandedBookingId !== null) {
				void this.fetchDetail(this.expandedBookingId);
			}
		}
	};

	/** 공연 예매 내역 화면 활성화 (타이머 · visibilitychange 리스너 등록) */
	activate = (): void => {
		if (this.active) return;
		this.active = true;
		this.nowMs = Date.now();
		this.syncClockState();

		if (typeof document !== 'undefined' && !this.visibilityBound) {
			document.addEventListener('visibilitychange', this.handleVisibilityChange);
			this.visibilityBound = true;
		}

		if (this.expandedBookingId !== null) {
			void this.fetchDetail(this.expandedBookingId);
		}
	};

	/** 다른 파트나 화면으로 이동 시 타이머 즉시 중단 */
	deactivate = (): void => {
		if (!this.active) return;
		this.active = false;
		this.stopClock();

		if (typeof document !== 'undefined' && this.visibilityBound) {
			document.removeEventListener('visibilitychange', this.handleVisibilityChange);
			this.visibilityBound = false;
		}
	};

	setFilter = (filter: TicketFilterKey): void => {
		this.activeFilter = filter;
	};

	/** 목록 조회 (열 때 한 번만) */
	load = async (force = false): Promise<void> => {
		if (this.isLoading) return;
		if (this.loaded && !force) return;

		this.isLoading = true;
		this.errorMessage = null;
		try {
			const qs = new URLSearchParams({ size: String(PAGE_SIZE) });
			const res = await api<BookingCursorResponse>(`${CONCERT_API.bookings}?${qs.toString()}`);
			const items = Array.isArray(res?.items) ? res.items : [];
			const firstServerTime = items.find((b) => b.serverTime)?.serverTime;
			this.syncServerClock(firstServerTime);

			this.bookings = items;
			this.nextCursor = res?.nextCursor ?? null;
			this.hasNext = Boolean(res?.hasNext && this.nextCursor);
			this.loaded = true;
			this.nowMs = Date.now();
			this.syncClockState();
		} catch (err) {
			console.error('Failed to load concert bookings:', err);
			this.errorMessage = '공연 예매 내역을 불러오지 못했습니다.';
		} finally {
			this.isLoading = false;
		}
	};

	/** 커서 기반 추가 불러오기 */
	loadMore = async (): Promise<void> => {
		if (this.isLoading || this.isLoadingMore || !this.hasNext || !this.nextCursor) return;

		this.isLoadingMore = true;
		try {
			const qs = new URLSearchParams({
				cursor: this.nextCursor,
				size: String(PAGE_SIZE)
			});
			const res = await api<BookingCursorResponse>(`${CONCERT_API.bookings}?${qs.toString()}`);
			const nextItems = Array.isArray(res?.items) ? res.items : [];
			const firstServerTime = nextItems.find((b) => b.serverTime)?.serverTime;
			this.syncServerClock(firstServerTime);

			const seen = new Set(this.bookings.map((b) => b.bookingId));
			const appended = nextItems.filter((b) => !seen.has(b.bookingId));

			this.bookings = [...this.bookings, ...appended];
			this.nextCursor = res?.nextCursor ?? null;
			this.hasNext = Boolean(res?.hasNext && this.nextCursor);
			this.syncClockState();
		} catch (err) {
			console.error('Failed to load more concert bookings:', err);
			toast.error('추가 예매 내역을 불러오지 못했습니다.');
		} finally {
			this.isLoadingMore = false;
		}
	};

	private syncSummaryFromDetail(detail: BookingDetailDto): void {
		this.bookings = this.bookings.map((b) =>
			b.bookingId === detail.bookingId
				? {
						...b,
						status: detail.status,
						entryStatus: detail.entryStatus,
						serverTime: detail.serverTime ?? b.serverTime,
						entryQrOpensAt: detail.entryQrOpensAt ?? b.entryQrOpensAt,
						entryQrClosesAt: detail.entryQrClosesAt ?? b.entryQrClosesAt,
						checkedInAt: detail.checkedInAt ?? b.checkedInAt,
						startsAt: detail.concert?.startsAt ?? b.startsAt,
						sessionId: detail.concert?.sessionId ?? b.sessionId
					}
				: b
		);
	}

	/** 티켓 상세 조회 (종료 상태 또는 15초 이내 최신 캐시는 중복 호출 생략) */
	fetchDetail = async (bookingId: number, force = false): Promise<void> => {
		if (this.loadingDetailIds[bookingId]) return;
		if (!force && this.detailsById[bookingId]) {
			if (this.isTerminalBooking(bookingId)) return;
			const fetchedAt = this.detailFetchedAt.get(bookingId) ?? 0;
			if (Date.now() - fetchedAt < DETAIL_FRESH_MS) return;
		}

		this.loadingDetailIds = { ...this.loadingDetailIds, [bookingId]: true };
		try {
			const detail = await api<BookingDetailDto>(CONCERT_API.booking(bookingId));
			if (!detail) return;

			this.syncServerClock(detail.serverTime);
			this.detailsById = { ...this.detailsById, [bookingId]: detail };
			this.detailFetchedAt.set(bookingId, Date.now());
			this.syncSummaryFromDetail(detail);
			this.syncClockState();
		} catch (err) {
			console.error(`Failed to load booking detail #${bookingId}:`, err);
			toast.error('예매 상세 정보를 불러오지 못했습니다.');
		} finally {
			const next = { ...this.loadingDetailIds };
			delete next[bookingId];
			this.loadingDetailIds = next;
		}
	};

	/** 공용 입장 QR 다이얼로그 열기 */
	openEntryQr = (booking: BookingSummaryDto): void => {
		const detail = this.detailsById[booking.bookingId];
		qrDialog.open({
			bookingId: booking.bookingId,
			concertTitle: detail?.concert?.title || booking.concertTitle || '공연',
			sessionLabel: formatKstSessionDateTime(detail?.concert?.startsAt ?? booking.startsAt),
			venueName: detail?.concert?.venueName ?? ''
		});
	};

	toggleExpand = (bookingId: number): void => {
		if (this.expandedBookingId === bookingId) {
			this.expandedBookingId = null;
			return;
		}

		this.expandedBookingId = bookingId;
		void this.fetchDetail(bookingId);
	};

	confirmCancel = (booking: BookingSummaryDto): void => {
		if (this.cancellingBookingId !== null) return;
		if (!canCancelBooking(booking, this.getServerNowMs())) {
			toast.error('취소 가능 기한이 지났거나 취소할 수 없는 예매입니다.');
			return;
		}

		const isConfirmed = booking.status === 'CONFIRMED';

		void alertDialog.danger({
			title: isConfirmed ? '예매를 취소하고 환불할까요?' : '좌석 선점을 취소할까요?',
			description: isConfirmed
				? `${booking.concertTitle} (${formatKstSessionDateTime(booking.startsAt)})\n결제 금액 ${formatTicketPrice(booking.totalPrice)}이 환불 처리되며 취소 후에는 되돌릴 수 없습니다.`
				: `${booking.concertTitle}\n결제 대기 중인 예매가 취소되며 선점된 좌석이 해제됩니다.`,
			confirmText: isConfirmed ? '취소 · 환불' : '예매 취소',
			cancelText: '유지하기',
			closeOnOverlay: true,
			onConfirm: async () => {
				this.cancellingBookingId = booking.bookingId;
				try {
					const updated = await api<BookingDetailDto>(
						CONCERT_API.bookingCancel(booking.bookingId),
						{ method: 'POST' }
					);

					if (updated) {
						this.syncServerClock(updated.serverTime);
						this.detailsById = { ...this.detailsById, [booking.bookingId]: updated };
						this.detailFetchedAt.set(booking.bookingId, Date.now());
						this.syncSummaryFromDetail(updated);
					} else {
						this.bookings = this.bookings.map((b) =>
							b.bookingId === booking.bookingId
								? { ...b, status: 'CANCELLED', entryStatus: 'UNAVAILABLE' }
								: b
						);
					}
					this.syncClockState();

					toast.success(
						isConfirmed
							? '예매 취소 및 환불이 완료되었습니다.'
							: '예매가 취소되었습니다.'
					);
					concertDetailState.bumpBookingRevision();
				} catch (err) {
					console.error(`Failed to cancel booking #${booking.bookingId}:`, err);
					const status = (err as { status?: number })?.status;
					const code = (err as { code?: string })?.code;

					// v2 명세 §5: 503 PG_UNAVAILABLE / PG_PROCESSING은 실패가 아니라 환불 처리 중 안내 + 상세 재조회
					if (status === 503 || code === 'PG_UNAVAILABLE' || code === 'PG_PROCESSING') {
						toast.info('환불 처리 중입니다. 잠시 후 상태가 자동으로 반영됩니다.');
						void this.fetchDetail(booking.bookingId, true);
						return;
					}

					const msg =
						code === 'BOOKING_NOT_CANCELLABLE'
							? '회차 시작 24시간 전이 지나 취소할 수 없는 예매입니다.'
							: code === 'PG_CANCEL_REJECTED'
								? '결제사에서 환불이 거절되었습니다. 고객센터로 문의해 주세요.'
								: err instanceof Error && err.message
									? err.message
									: '예매 취소에 실패했습니다.';
					toast.error(msg);
					throw err;
				} finally {
					this.cancellingBookingId = null;
				}
			}
		});
	};

	prefetchConcert = (concertId: number): void => {
		if (concertId > 0) {
			prefetchDetailApi(CONCERT_API.detail(concertId));
		}
	};

	openConcert = (concertId: number): void => {
		void goto(`/concert/${concertId}`, { reset: false });
	};

	browseConcerts = (): void => {
		void goto('/concert', { reset: false });
	};
}
