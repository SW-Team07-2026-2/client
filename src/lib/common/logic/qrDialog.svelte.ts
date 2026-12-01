import { pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import { api } from '#lib/auth/auth.svelte';
import { CONCERT_API } from '#lib/config/endpoints';

export type QrDialogEntryStatus =
	| 'NOT_OPEN'
	| 'AVAILABLE'
	| 'CHECKED_IN'
	| 'CLOSED'
	| 'UNAVAILABLE';

export interface QrDialogOpenOptions {
	bookingId: number;
	concertTitle: string;
	sessionLabel?: string | null;
	venueName?: string | null;
	seatSummary?: string | null;
}

export interface QrDialogPreviewOptions {
	concertTitle: string;
	sessionLabel?: string | null;
	venueName?: string | null;
	seatSummary?: string | null;
	seatMetrics?: QrSeatMetric[];
	entryStatus: QrDialogEntryStatus;
	qrToken?: string | null;
	opensInMs?: number;
	closesInMs?: number;
	checkedInAt?: string | null;
}

export interface QrSeatMetric {
	label: string;
	value: string;
}

interface BookingSeatItem {
	floor?: string | number | null;
	section?: string | number | null;
	row?: string | number | null;
	number?: string | number | null;
	price?: number | null;
}

interface BookingDetailResponse {
	bookingId: number;
	status: string;
	concert?: {
		id?: number;
		title?: string | null;
		startsAt?: string | null;
		venueName?: string | null;
	} | null;
	seats?: BookingSeatItem[] | null;
	entryStatus?: QrDialogEntryStatus | null;
	entryQrOpensAt?: string | null;
	entryQrClosesAt?: string | null;
	entryOpensAt?: string | null;
	entryClosesAt?: string | null;
	checkedInAt?: string | null;
	serverTime?: string | null;
}

interface EntryQrResponse {
	token: string;
	expiresAt: string;
	serverTime?: string | null;
}

export interface QrDialogState {
	id: number;
	bookingId: number;
	concertTitle: string;
	sessionLabel: string;
	venueName: string;
	seatSummary: string;
	/** 참고 이미지 스타일의 하단 컬럼형 좌석 지표 (예: 구역 · 열 · 번호) */
	seatMetrics: QrSeatMetric[];
	phase: 'entering' | 'open' | 'exiting';
	isLoadingDetail: boolean;
	entryStatus: QrDialogEntryStatus | null;
	entryOpensAt: string | null;
	entryClosesAt: string | null;
	checkedInAt: string | null;
	qrToken: string | null;
	qrExpiresAt: string | null;
	qrLoading: boolean;
	qrError: string | null;
}

const EXIT_DURATION_MS = 220;
const QR_REFRESH_LEAD_MS = 10_000;
const QR_REFRESH_MAX_INTERVAL_MS = 20_000;
const QR_REFRESH_MIN_DELAY_MS = 2_000;
const QR_REFRESH_RETRY_DELAY_MS = 5_000;
const QR_HISTORY_SESSION_ID = Date.now();

function formatKstSession(iso?: string | null): string {
	if (!iso) return '';
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
	const y = kst.getUTCFullYear();
	const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
	const day = String(kst.getUTCDate()).padStart(2, '0');
	const days = ['일', '월', '화', '수', '목', '금', '토'];
	const dow = days[kst.getUTCDay()];
	const hh = String(kst.getUTCHours()).padStart(2, '0');
	const mm = String(kst.getUTCMinutes()).padStart(2, '0');
	return `${y}.${m}.${day} (${dow}) ${hh}:${mm}`;
}

function formatSeatsSummary(seats?: BookingSeatItem[] | null): string {
	if (!Array.isArray(seats) || seats.length === 0) return '';
	return seats
		.map((s) => {
			const parts: string[] = [];
			const section = String(s.section ?? '').trim();
			const row = String(s.row ?? '').trim();
			const num = String(s.number ?? '').trim();
			if (section) parts.push(section);
			if (row) parts.push(`${row}열`);
			if (num) parts.push(`${num}번`);
			return parts.join(' ');
		})
		.filter(Boolean)
		.join(', ');
}

function buildSeatMetrics(seats?: BookingSeatItem[] | null): QrSeatMetric[] {
	if (!Array.isArray(seats) || seats.length === 0) return [];
	if (seats.length === 1) {
		const s = seats[0];
		const metrics: QrSeatMetric[] = [];
		const floor = String(s.floor ?? '').trim();
		const section = String(s.section ?? '').trim();
		const row = String(s.row ?? '').trim();
		const num = String(s.number ?? '').trim();
		if (floor) metrics.push({ label: 'Floor', value: floor });
		if (section) metrics.push({ label: 'Section', value: section });
		if (row) metrics.push({ label: 'Row', value: row });
		if (num) metrics.push({ label: 'Seat', value: num });
		return metrics;
	}
	return [
		{ label: '좌석', value: formatSeatsSummary(seats) },
		{ label: '매수', value: `${seats.length}매` }
	];
}

export function formatQrCountdown(ms: number): string {
	const totalSec = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(totalSec / 3600);
	if (h >= 24) {
		const days = Math.floor(h / 24);
		return `${days}day`;
	}
	const m = Math.floor((totalSec % 3600) / 60);
	const s = totalSec % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * 전역 입장 QR 다이얼로그 매니저 (Svelte 5 Runes · alertDialog와 동일한 명령형 패턴)
 * - 서버 시각(serverTime) 기준 카운트다운 · 메모리 전용 QR 토큰 · 동적 주기 갱신 · 백그라운드 일시정지
 *
 * 사용 예시:
 *   import { qrDialog } from '#lib/common/logic';
 *   qrDialog.open({ bookingId: 42, concertTitle: '잔나비 단독 콘서트' });
 */
class QrDialogManager {
	current = $state<QrDialogState | null>(null);
	serverNowMs = $state(Date.now());

	private nextId = 0;
	private serverOffsetMs = 0;
	private tickTimer: ReturnType<typeof setInterval> | null = null;
	private refreshTimer: ReturnType<typeof setTimeout> | null = null;
	private exitTimer: ReturnType<typeof setTimeout> | null = null;
	private visibilityBound = false;
	private historySynced = false;
	private closingViaHistory = false;

	private pushHistoryEntry(): void {
		if (typeof window === 'undefined') return;
		if (page.state.qrDialogOpen === QR_HISTORY_SESSION_ID) {
			this.historySynced = true;
			return;
		}
		this.historySynced = false;
		try {
			pushState('', { ...page.state, qrDialogOpen: QR_HISTORY_SESSION_ID });
		} catch {
			// 무시
		}
	}

	open(options: QrDialogOpenOptions): void {
		this.clearAllTimers();
		this.closingViaHistory = false;

		const id = ++this.nextId;
		this.serverNowMs = Date.now() + this.serverOffsetMs;
		this.current = {
			id,
			bookingId: options.bookingId,
			concertTitle: options.concertTitle.trim(),
			sessionLabel: options.sessionLabel?.trim() ?? '',
			venueName: options.venueName?.trim() ?? '',
			seatSummary: options.seatSummary?.trim() ?? '',
			seatMetrics: [],
			phase: 'entering',
			isLoadingDetail: true,
			entryStatus: null,
			entryOpensAt: null,
			entryClosesAt: null,
			checkedInAt: null,
			qrToken: null,
			qrExpiresAt: null,
			qrLoading: false,
			qrError: null
		};

		// 브라우저 뒤로가기 시 QR 다이얼로그만 닫히도록 SvelteKit shallow state 1건 추가
		this.pushHistoryEntry();

		if (typeof requestAnimationFrame === 'function') {
			requestAnimationFrame(() => {
				if (this.current && this.current.id === id && this.current.phase === 'entering') {
					this.current = { ...this.current, phase: 'open' };
				}
			});
		} else {
			this.current = { ...this.current, phase: 'open' };
		}

		this.startTicker();
		this.attachVisibilityListener();
		void this.loadBookingAndQr(id, options.bookingId);
	}

	/** 테스트/프리뷰 전용: 백엔드 호출 없이 지정한 상태로 실제 QrDialog를 열어 확인 */
	openPreview(options: QrDialogPreviewOptions): void {
		this.clearAllTimers();
		this.closingViaHistory = false;

		const id = ++this.nextId;
		const now = Date.now();
		this.serverOffsetMs = 0;
		this.serverNowMs = now;

		const isAvailable = options.entryStatus === 'AVAILABLE';
		const opensAt =
			options.opensInMs !== undefined ? new Date(now + options.opensInMs).toISOString() : null;
		const closesAt =
			options.closesInMs !== undefined ? new Date(now + options.closesInMs).toISOString() : null;

		this.current = {
			id,
			bookingId: 0,
			concertTitle: options.concertTitle.trim(),
			sessionLabel: options.sessionLabel?.trim() ?? '',
			venueName: options.venueName?.trim() ?? '',
			seatSummary: options.seatSummary?.trim() ?? '',
			seatMetrics: options.seatMetrics ?? [],
			phase: 'entering',
			isLoadingDetail: false,
			entryStatus: options.entryStatus,
			entryOpensAt: opensAt,
			entryClosesAt: closesAt,
			checkedInAt: options.checkedInAt ?? null,
			qrToken: isAvailable ? (options.qrToken ?? 'INDIG-PREVIEW-QR-TOKEN-2026') : null,
			qrExpiresAt: isAvailable ? new Date(now + 60 * 60 * 1000).toISOString() : null,
			qrLoading: false,
			qrError: null
		};

		this.pushHistoryEntry();

		if (typeof requestAnimationFrame === 'function') {
			requestAnimationFrame(() => {
				if (this.current && this.current.id === id && this.current.phase === 'entering') {
					this.current = { ...this.current, phase: 'open' };
				}
			});
		} else {
			this.current = { ...this.current, phase: 'open' };
		}

		this.startTicker();
	}

	close(fromHistoryPop = false): void {
		if (!this.current || this.current.phase === 'exiting') return;
		this.stopQrRefresh();
		this.stopTicker();
		this.detachVisibilityListener();

		const shouldPopHistory =
			!fromHistoryPop &&
			typeof window !== 'undefined' &&
			page.state.qrDialogOpen === QR_HISTORY_SESSION_ID;

		this.historySynced = false;
		const closingId = this.current.id;
		this.current = { ...this.current, phase: 'exiting', qrToken: null };

		if (shouldPopHistory) {
			this.closingViaHistory = true;
			window.history.back();
		}

		this.exitTimer = setTimeout(() => {
			this.exitTimer = null;
			if (this.current && this.current.id === closingId) {
				this.current = null;
			}
		}, EXIT_DURATION_MS);
	}

	/**
	 * SvelteKit `page.state.qrDialogOpen` 변화에 맞춰 QR 다이얼로그 상태 동기화
	 * - 브라우저 뒤로가기: 다이얼로그만 닫기 (historySynced가 true로 안착된 뒤에만 반응)
	 * - 브라우저 앞으로 가기로 이미 닫힌 QR 유령 엔트리에 진입: 즉시 1칸 뒤로 정리해 이력 꼬임 차단
	 * - 새로고침 후 이전 세션의 잔여 플래그: replaceState로 정리
	 */
	syncFromPageState(stateSession: number | undefined): void {
		if (stateSession === QR_HISTORY_SESSION_ID) {
			if (this.current && this.current.phase !== 'exiting') {
				this.historySynced = true;
				return;
			}
			if (!this.closingViaHistory && typeof window !== 'undefined') {
				this.closingViaHistory = true;
				window.history.back();
			}
			return;
		}

		const wasSynced = this.historySynced;
		this.historySynced = false;
		this.closingViaHistory = false;

		if (stateSession !== undefined && typeof window !== 'undefined') {
			try {
				replaceState('', { ...page.state, qrDialogOpen: undefined });
			} catch {
				// 무시
			}
		}

		if (wasSynced && this.current && this.current.phase !== 'exiting') {
			this.close(true);
		}
	}

	retry(): void {
		const cur = this.current;
		if (!cur || cur.phase === 'exiting') return;
		void this.loadBookingAndQr(cur.id, cur.bookingId);
	}

	getRemainingMs = (iso?: string | null): number => {
		if (!iso) return 0;
		const target = Date.parse(iso);
		if (Number.isNaN(target)) return 0;
		return Math.max(0, target - this.serverNowMs);
	};

	isQrValid = (): boolean => {
		const cur = this.current;
		if (!cur || !cur.qrToken || !cur.qrExpiresAt) return false;
		const exp = Date.parse(cur.qrExpiresAt);
		if (Number.isNaN(exp)) return false;
		return this.serverNowMs < exp;
	};

	private syncServerClock(serverTime?: string | null): void {
		if (!serverTime) return;
		const parsed = Date.parse(serverTime);
		if (Number.isNaN(parsed)) return;
		this.serverOffsetMs = parsed - Date.now();
		this.serverNowMs = Date.now() + this.serverOffsetMs;
	}

	private async loadBookingAndQr(entryId: number, bookingId: number): Promise<void> {
		if (!this.current || this.current.id !== entryId) return;
		this.current = { ...this.current, isLoadingDetail: true, qrError: null };

		try {
			const detail = await api<BookingDetailResponse>(CONCERT_API.booking(bookingId));
			if (!this.current || this.current.id !== entryId) return;

			this.syncServerClock(detail.serverTime);

			const concertTitle = detail.concert?.title?.trim() || this.current.concertTitle;
			const sessionLabel =
				formatKstSession(detail.concert?.startsAt) || this.current.sessionLabel;
			const venueName = detail.concert?.venueName?.trim() || this.current.venueName;
			const seatSummary = formatSeatsSummary(detail.seats) || this.current.seatSummary;
			const seatMetrics = buildSeatMetrics(detail.seats);
			const entryStatus = detail.entryStatus ?? 'UNAVAILABLE';

			this.current = {
				...this.current,
				isLoadingDetail: false,
				concertTitle,
				sessionLabel,
				venueName,
				seatSummary,
				seatMetrics,
				entryStatus,
				entryOpensAt: detail.entryQrOpensAt ?? detail.entryOpensAt ?? null,
				entryClosesAt: detail.entryQrClosesAt ?? detail.entryClosesAt ?? null,
				checkedInAt: detail.checkedInAt ?? null
			};

			if (entryStatus === 'AVAILABLE') {
				await this.fetchQr(entryId, bookingId);
			} else {
				this.stopQrRefresh();
			}
		} catch (err) {
			if (!this.current || this.current.id !== entryId) return;
			console.error('Failed to load booking for QR dialog:', err);
			this.current = {
				...this.current,
				isLoadingDetail: false,
				qrError: '예매 정보를 불러오지 못했습니다.'
			};
		}
	}

	private async fetchQr(entryId: number, bookingId: number): Promise<void> {
		if (!this.current || this.current.id !== entryId) return;
		this.stopQrRefresh();
		this.current = { ...this.current, qrLoading: true, qrError: null };

		try {
			const res = await api<EntryQrResponse>(CONCERT_API.bookingQr(bookingId));
			if (!this.current || this.current.id !== entryId) return;

			this.syncServerClock(res.serverTime);
			this.current = {
				...this.current,
				entryStatus: 'AVAILABLE',
				qrToken: res.token,
				qrExpiresAt: res.expiresAt,
				qrLoading: false,
				qrError: null
			};
			this.scheduleNextQrRefresh(entryId, bookingId, res.expiresAt);
		} catch (err) {
			if (!this.current || this.current.id !== entryId) return;
			const apiErr = err as { status?: number; code?: string; message?: string } | null;
			const code = apiErr?.code;

			if (apiErr?.status === 409) {
				if (code === 'ENTRY_NOT_OPEN') {
					this.current = { ...this.current, entryStatus: 'NOT_OPEN', qrLoading: false, qrToken: null };
					void this.refreshBookingDetailOnly(entryId, bookingId);
					return;
				}
				if (code === 'ENTRY_CLOSED') {
					this.current = { ...this.current, entryStatus: 'CLOSED', qrLoading: false, qrToken: null };
					void this.refreshBookingDetailOnly(entryId, bookingId);
					return;
				}
				if (code === 'ALREADY_CHECKED_IN') {
					this.current = { ...this.current, entryStatus: 'CHECKED_IN', qrLoading: false, qrToken: null };
					void this.refreshBookingDetailOnly(entryId, bookingId);
					return;
				}
				if (code === 'ENTRY_NOT_AVAILABLE') {
					this.current = { ...this.current, entryStatus: 'UNAVAILABLE', qrLoading: false, qrToken: null };
					void this.refreshBookingDetailOnly(entryId, bookingId);
					return;
				}
			}

			if (apiErr?.status === 404 || code === 'NOT_FOUND') {
				this.stopQrRefresh();
				this.current = {
					...this.current,
					entryStatus: 'UNAVAILABLE',
					qrLoading: false,
					qrToken: null,
					qrError: '예매 정보를 찾을 수 없습니다.'
				};
				return;
			}

			// 일시 오류(네트워크 / 5xx 등): 현재 유효한 QR은 유지하고 재시도 타이머를 계속 예약 (QA 2-6)
			this.current = {
				...this.current,
				qrLoading: false,
				qrError: apiErr?.message || '입장 QR을 불러오지 못했습니다.'
			};
			this.scheduleQrRetry(entryId, bookingId);
		}
	}

	private async refreshBookingDetailOnly(entryId: number, bookingId: number): Promise<void> {
		if (bookingId <= 0) return;
		try {
			const detail = await api<BookingDetailResponse>(CONCERT_API.booking(bookingId));
			if (!this.current || this.current.id !== entryId || !detail) return;
			this.syncServerClock(detail.serverTime);
			this.current = {
				...this.current,
				entryStatus: detail.entryStatus ?? this.current.entryStatus,
				entryOpensAt: detail.entryQrOpensAt ?? detail.entryOpensAt ?? this.current.entryOpensAt,
				entryClosesAt: detail.entryQrClosesAt ?? detail.entryClosesAt ?? this.current.entryClosesAt,
				checkedInAt: detail.checkedInAt ?? this.current.checkedInAt
			};
		} catch {
			// 무시
		}
	}

	private scheduleQrRetry(entryId: number, bookingId: number): void {
		this.stopQrRefresh();
		if (typeof document !== 'undefined' && document.hidden) return;
		this.refreshTimer = setTimeout(() => {
			this.refreshTimer = null;
			if (!this.current || this.current.id !== entryId) return;
			if (this.current.entryStatus !== 'AVAILABLE') return;
			if (typeof document !== 'undefined' && document.hidden) return;
			void this.fetchQr(entryId, bookingId);
		}, QR_REFRESH_RETRY_DELAY_MS);
	}

	private scheduleNextQrRefresh(entryId: number, bookingId: number, expiresAt: string): void {
		this.stopQrRefresh();
		if (typeof document !== 'undefined' && document.hidden) return;
		const expMs = Date.parse(expiresAt);
		if (Number.isNaN(expMs)) return;

		const nowMs = Date.now() + this.serverOffsetMs;
		const leadDelay = expMs - QR_REFRESH_LEAD_MS - nowMs;
		const delay = Math.max(QR_REFRESH_MIN_DELAY_MS, Math.min(leadDelay, QR_REFRESH_MAX_INTERVAL_MS));

		this.refreshTimer = setTimeout(() => {
			this.refreshTimer = null;
			if (!this.current || this.current.id !== entryId) return;
			if (typeof document !== 'undefined' && document.hidden) return;
			void this.fetchQr(entryId, bookingId);
		}, delay);
	}

	private startTicker(): void {
		this.stopTicker();
		this.tickTimer = setInterval(() => {
			this.serverNowMs = Date.now() + this.serverOffsetMs;
			const cur = this.current;
			if (!cur || cur.phase === 'exiting') return;

			// NOT_OPEN 카운트다운이 0에 도달하면 자동으로 QR 발급 시도
			if (cur.entryStatus === 'NOT_OPEN' && cur.entryOpensAt) {
				const openMs = Date.parse(cur.entryOpensAt);
				if (!Number.isNaN(openMs) && this.serverNowMs >= openMs && !cur.qrLoading) {
					void this.fetchQr(cur.id, cur.bookingId);
				}
			}
		}, 1000);
	}

	private stopTicker(): void {
		if (this.tickTimer !== null) {
			clearInterval(this.tickTimer);
			this.tickTimer = null;
		}
	}

	private stopQrRefresh(): void {
		if (this.refreshTimer !== null) {
			clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
	}

	private clearAllTimers(): void {
		this.stopTicker();
		this.stopQrRefresh();
		if (this.exitTimer !== null) {
			clearTimeout(this.exitTimer);
			this.exitTimer = null;
		}
	}

	private onVisibilityChange = (): void => {
		const cur = this.current;
		if (!cur || cur.phase === 'exiting') return;
		if (document.hidden) {
			this.stopQrRefresh();
		} else if (cur.bookingId > 0) {
			void this.loadBookingAndQr(cur.id, cur.bookingId);
		}
	};

	private attachVisibilityListener(): void {
		if (typeof document === 'undefined' || this.visibilityBound) return;
		document.addEventListener('visibilitychange', this.onVisibilityChange);
		this.visibilityBound = true;
	}

	private detachVisibilityListener(): void {
		if (typeof document === 'undefined' || !this.visibilityBound) return;
		document.removeEventListener('visibilitychange', this.onVisibilityChange);
		this.visibilityBound = false;
	}
}

export const qrDialog = new QrDialogManager();
