import { goto } from '$app/navigation';
import { page } from '$app/state';
import { api } from '#lib/auth';
import { toast } from '#lib/common/logic/toast.svelte';
import { MEMBER_API } from '#lib/config/endpoints';
import { MYPAGE_SUB_ROUTES } from '#lib/config/routes';

export type AlertTargetType =
	| 'ALBUM'
	| 'PHYSICAL_ALBUM'
	| 'GOODS'
	| 'CONCERT'
	| 'ORDER'
	| 'BOOKING';

export interface AlertItem {
	id: number;
	type: string;
	target: AlertTargetType | string | null;
	targetId: number | null;
	artistId: number | null;
	message: string;
	isRead: boolean;
	createdAt: string;
}

interface AlertCursorResponse {
	items?: AlertItem[] | null;
	nextCursor?: string | null;
	hasNext?: boolean;
}

interface AlertBadgeResponse {
	count?: number | null;
}

/**
 * 전역 안 읽은 알림 배지 상태 (모바일 헤더 알림 점 표시 및 알림함 읽음 처리와 실시간 동기화)
 */
class AlertBadgeState {
	unreadCount = $state(0);
	private inflight: Promise<void> | null = null;

	get hasUnread(): boolean {
		return this.unreadCount > 0;
	}

	refresh = async (): Promise<void> => {
		if (this.inflight) return this.inflight;
		this.inflight = (async () => {
			try {
				const res = await api<AlertBadgeResponse>(MEMBER_API.notificationsBadge);
				const count = typeof res?.count === 'number' && Number.isFinite(res.count) ? res.count : 0;
				this.unreadCount = Math.max(0, Math.floor(count));
			} catch {
				// 배지 조회 실패 시 기존 상태 유지
			} finally {
				this.inflight = null;
			}
		})();
		return this.inflight;
	};

	setCount = (count: number): void => {
		this.unreadCount = Math.max(0, Math.floor(count));
	};

	decrement = (): void => {
		if (this.unreadCount > 0) {
			this.unreadCount -= 1;
		}
	};

	clear = (): void => {
		this.unreadCount = 0;
	};
}

export const alertBadge = new AlertBadgeState();

type ExternalReadListener = (id: number) => void;
const externalReadListeners = new Set<ExternalReadListener>();

/**
 * 알림 팝업 클릭 등 알림함 외부에서 특정 알림을 읽음 처리할 때 사용
 * - POST /api/members/notifications/{id}/read 호출
 * - 전역 배지 차감 및 이미 로드된 AlertController 목록의 isRead 상태 동기화
 */
export async function markAlertAsRead(id: number): Promise<void> {
	if (!Number.isFinite(id) || id <= 0) return;

	for (const listener of externalReadListeners) {
		listener(id);
	}
	alertBadge.decrement();

	try {
		await api(`${MEMBER_API.notifications}/${id}/read`, { method: 'POST' });
	} catch {
		// 읽음 처리 실패 시 배지 서버 값으로 재동기화
		void alertBadge.refresh();
	}
}

/** 알림 target/targetId를 앱 내부 경로로 매핑 */
export function resolveAlertHref(item: AlertItem): string | null {
	const id = item.targetId;
	switch (item.target) {
		case 'CONCERT':
			return id ? `/concert/${id}` : '/concert';
		case 'ALBUM':
		case 'PHYSICAL_ALBUM':
			return id ? `/album/${id}` : '/album';
		case 'GOODS':
			return id ? `/goods/${id}` : '/goods';
		case 'ORDER':
			return id ? `${MYPAGE_SUB_ROUTES.order}?orderId=${id}` : MYPAGE_SUB_ROUTES.order;
		case 'BOOKING':
			return id ? `${MYPAGE_SUB_ROUTES.ticket}?bookingId=${id}` : MYPAGE_SUB_ROUTES.ticket;
		case 'ARTIST': {
			const artistId = id ?? item.artistId;
			return artistId ? `/artist/${artistId}` : '/artist';
		}
		default:
			return item.artistId ? `/artist/${item.artistId}` : null;
	}
}

/**
 * 알림함 전용 로직 컨트롤러 (src/lib/dedicated/alert/logic)
 * - 알림 목록 커서 조회, 개별/전체 읽음 처리, 대상 화면 이동을 전담합니다.
 */
export class AlertController {
	items = $state<AlertItem[]>([]);
	isLoading = $state(false);
	isLoadingMore = $state(false);
	isMarkingAll = $state(false);
	errorMessage = $state<string | null>(null);
	nextCursor = $state<string | null>(null);
	hasNext = $state(false);

	private loaded = false;
	private lastLoadedAt = 0;

	constructor() {
		externalReadListeners.add(this.applyExternalRead);
	}

	/** 컴포넌트 언마운트 시 전역 외부 읽음 리스너 해제 (메모리 누수 방지) */
	dispose = (): void => {
		externalReadListeners.delete(this.applyExternalRead);
	};

	private applyExternalRead = (id: number): void => {
		let changed = false;
		const next = this.items.map((it) => {
			if (it.id === id && !it.isRead) {
				changed = true;
				return { ...it, isRead: true };
			}
			return it;
		});
		if (changed) {
			this.items = next;
		}
	};

	readonly unreadCount = $derived.by<number>(() => {
		let count = 0;
		for (const item of this.items) {
			if (!item.isRead) count += 1;
		}
		return count;
	});

	/** 쿨다운이 지난 경우에만 기존 목록을 유지한 채 백그라운드 최신화 */
	refreshIfStale = (maxAgeMs = 20_000): void => {
		if (!this.loaded) {
			void this.load(false);
			return;
		}
		if (Date.now() - this.lastLoadedAt >= maxAgeMs) {
			void this.load(true, true);
		}
	};

	/** 최초 1회 또는 강제 새로고침 시 알림 목록 조회 */
	load = async (force = false, silent = false): Promise<void> => {
		if (this.isLoading) return;
		if (this.loaded && !force) return;

		if (!silent || this.items.length === 0) {
			this.isLoading = true;
		}
		this.errorMessage = null;
		try {
			const res = await api<AlertCursorResponse>(`${MEMBER_API.notifications}?size=20`);
			this.items = Array.isArray(res?.items) ? res.items : [];
			this.nextCursor = res?.nextCursor ?? null;
			this.hasNext = Boolean(res?.hasNext && this.nextCursor);
			this.loaded = true;
			this.lastLoadedAt = Date.now();

			if (!this.hasNext) {
				alertBadge.setCount(this.unreadCount);
			} else if (this.unreadCount > 0) {
				alertBadge.setCount(Math.max(alertBadge.unreadCount, this.unreadCount));
			} else {
				void alertBadge.refresh();
			}
		} catch (err) {
			console.error('Failed to load notifications:', err);
			this.errorMessage = '알림을 불러오지 못했습니다.';
		} finally {
			this.isLoading = false;
		}
	};

	/** 다음 페이지 커서 추가 로드 */
	loadMore = async (): Promise<void> => {
		if (this.isLoading || this.isLoadingMore || !this.hasNext || !this.nextCursor) return;

		this.isLoadingMore = true;
		try {
			const qs = new URLSearchParams({ cursor: this.nextCursor, size: '20' });
			const res = await api<AlertCursorResponse>(`${MEMBER_API.notifications}?${qs.toString()}`);
			const nextItems = Array.isArray(res?.items) ? res.items : [];
			const seen = new Set(this.items.map((item) => item.id));
			this.items = [...this.items, ...nextItems.filter((item) => !seen.has(item.id))];
			this.nextCursor = res?.nextCursor ?? null;
			this.hasNext = Boolean(res?.hasNext && this.nextCursor);
		} catch (err) {
			console.error('Failed to load more notifications:', err);
		} finally {
			this.isLoadingMore = false;
		}
	};

	/** 개별 알림 클릭: 읽음 처리 후 대상 페이지 이동 */
	handleItemClick = async (item: AlertItem): Promise<void> => {
		if (!item.isRead) {
			this.items = this.items.map((it) => (it.id === item.id ? { ...it, isRead: true } : it));
			alertBadge.decrement();
			try {
				await api(`${MEMBER_API.notifications}/${item.id}/read`, { method: 'POST' });
			} catch (err) {
				const status = (err as { status?: number })?.status;
				if (status === 404) {
					this.items = this.items.filter((it) => it.id !== item.id);
				}
			}
		}

		const href = resolveAlertHref(item);
		if (href) {
			// 모바일 알림 오버레이(pushState '/alert')에서 이동 시 얕은 '/alert' 엔트리를 덮어써 유령 히스토리 방지
			const fromMobileAlertOverlay = page.state.mobileOverlay === 'notifications';
			await goto(href, { reset: false, replaceState: fromMobileAlertOverlay });
		}
	};

	/** 전체 읽음 처리 */
	markAllRead = async (): Promise<void> => {
		if (this.isMarkingAll || this.unreadCount === 0) return;

		this.isMarkingAll = true;
		const prev = this.items;
		const prevBadgeCount = alertBadge.unreadCount;
		this.items = this.items.map((it) => ({ ...it, isRead: true }));
		alertBadge.clear();
		try {
			await api(MEMBER_API.notificationsRead, { method: 'POST' });
		} catch (err) {
			console.error('Failed to mark all notifications read:', err);
			this.items = prev;
			alertBadge.setCount(prevBadgeCount);
			toast.error('전체 읽음 처리에 실패했습니다.');
		} finally {
			this.isMarkingAll = false;
		}
	};
}

export function formatAlertTime(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	const diffMs = Date.now() - d.getTime();
	const diffMin = Math.floor(diffMs / 60000);
	if (diffMin < 1) return '방금 전';
	if (diffMin < 60) return `${diffMin}분 전`;
	const diffHour = Math.floor(diffMin / 60);
	if (diffHour < 24) return `${diffHour}시간 전`;
	const diffDay = Math.floor(diffHour / 24);
	if (diffDay < 7) return `${diffDay}일 전`;
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}.${m}.${day}`;
}
