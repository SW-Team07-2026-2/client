import { api, auth } from '#lib/auth/auth.svelte';
import type { CatalogConcert } from '#lib/common/catalog/concerts';
import { CONCERT_API } from '#lib/config/endpoints';

export interface MyBookingSummaryDto {
	bookingId: number;
	status: string;
	concertId: number;
	concertTitle?: string | null;
	startsAt?: string | null;
	sessionId?: number | null;
}

interface MyBookingsPageDto {
	items?: MyBookingSummaryDto[] | null;
}

const BOOKINGS_CACHE_TTL_MS = 30_000;

/**
 * 4-2_concert 목록 <-> 상세 간 공유 캐시 스토어
 * - 목록/달력에서 클릭한 공연 요약을 즉시 캐시해 상세 진입 시 빈 화면 없이 바로 표시합니다.
 * - 로그인 사용자의 확정 예매 목록도 bookingRevision 단위로 메모리 캐싱해 공연 상세 진입마다 반복 호출을 차단합니다.
 */
class ConcertDetailStateStore {
	private cache = new Map<number, CatalogConcert>();
	bookingRevision = $state(0);

	private bookingsCacheKey = '';
	private bookingsCacheAt = 0;
	private bookingsCacheItems: MyBookingSummaryDto[] = [];
	private bookingsInFlight: { key: string; promise: Promise<MyBookingSummaryDto[]> } | null = null;

	bumpBookingRevision(): void {
		this.bookingRevision += 1;
		this.bookingsCacheKey = '';
		this.bookingsCacheAt = 0;
	}

	cacheConcert(concert: CatalogConcert): void {
		this.cache.set(concert.id, concert);
	}

	cacheConcertList(concerts: readonly CatalogConcert[]): void {
		for (const item of concerts) {
			this.cache.set(item.id, item);
		}
	}

	getCachedConcert(id: number): CatalogConcert | null {
		return this.cache.get(id) ?? null;
	}

	clearCache(): void {
		this.cache.clear();
	}

	/** 현재 사용자의 예매 요약 목록을 메모리 캐시 + single-flight로 조회 */
	async loadMyBookings(forceFresh = false): Promise<MyBookingSummaryDto[]> {
		if (!auth.isLoggedIn) return [];
		const key = `${auth.user?.userId ?? 'in'}:${this.bookingRevision}`;
		const now = Date.now();
		if (
			!forceFresh &&
			this.bookingsCacheKey === key &&
			now - this.bookingsCacheAt < BOOKINGS_CACHE_TTL_MS
		) {
			return this.bookingsCacheItems;
		}
		if (!forceFresh && this.bookingsInFlight?.key === key) {
			return this.bookingsInFlight.promise;
		}

		const promise = api<MyBookingsPageDto>(`${CONCERT_API.bookings}?size=50`)
			.then((res) => {
				const items = Array.isArray(res?.items) ? res.items : [];
				this.bookingsCacheKey = key;
				this.bookingsCacheAt = Date.now();
				this.bookingsCacheItems = items;
				return items;
			})
			.finally(() => {
				if (this.bookingsInFlight?.promise === promise) {
					this.bookingsInFlight = null;
				}
			});

		this.bookingsInFlight = { key, promise };
		return promise;
	}
}

export const concertDetailState = new ConcertDetailStateStore();
