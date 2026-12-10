import { api, auth } from '#lib/auth/auth.svelte';
import {
	CATALOG_API,
	CONCERT_API,
	RECOMMENDER_API,
	type RecommenderTab
} from '#lib/config/endpoints';
import {
	DEFAULT_FOLLOW_SORT,
	DEFAULT_PRICE_MAX,
	DEFAULT_PRICE_MIN,
	type ContentFilterState
} from '#lib/common/type/filterOptions';
import { prefersReducedMotion } from '#lib/common/type/spring';
import { FluidSetting } from '#lib/common/type/fluid';

export type CatalogCategoryKey = 'artist' | 'concert' | 'album' | 'goods';
export type CatalogFeedMode = 'recommend' | 'popular' | 'all' | 'follow';

export const CATALOG_TRANSITION_TIMING = {
	contentExitMs: 160,
	skeletonEnterMs: 180,
	skeletonMinMs: 180,
	skeletonExitMs: 130,
	contentEnterMs: 280
} as const;

export interface CatalogPageResult<T> {
	items: T[];
	page: number;
	size: number;
	hasNext: boolean;
	degraded: boolean;
}

export const CATALOG_DEFAULT_PAGE_SIZE = 20;

interface CachedCatalogPage {
	unwrapped: unknown[];
	page: number;
	size: number;
	hasNext: boolean;
	degraded: boolean;
	timestamp: number;
	category: CatalogCategoryKey | 'custom';
	feedMode: CatalogFeedMode;
}

const CATALOG_CACHE_MAX_ENTRIES = 200;
const CATALOG_FRESH_TTL_MS = 60_000;
const CATALOG_STALE_TTL_MS = 300_000;

const catalogPageCache = new Map<string, CachedCatalogPage>();
const inFlightCatalogPages = new Map<string, Promise<CachedCatalogPage>>();
let catalogCacheEpoch = 0;

function resolveCatalogCacheScope(): string {
	return auth.isLoggedIn ? `u:${auth.user?.userId ?? 'in'}` : 'anon';
}

function pruneCatalogCache(): void {
	while (catalogPageCache.size > CATALOG_CACHE_MAX_ENTRIES) {
		const oldest = catalogPageCache.keys().next().value;
		if (oldest === undefined) break;
		catalogPageCache.delete(oldest);
	}
}

function touchCatalogCacheEntry(key: string, entry: CachedCatalogPage): void {
	catalogPageCache.delete(key);
	catalogPageCache.set(key, entry);
	pruneCatalogCache();
}

export function invalidateCatalogFeedCache(filter?: {
	category?: CatalogCategoryKey;
	feedMode?: CatalogFeedMode;
}): void {
	if (!filter || (!filter.category && !filter.feedMode)) {
		catalogCacheEpoch += 1;
		catalogPageCache.clear();
		inFlightCatalogPages.clear();
		return;
	}
	for (const [key, entry] of catalogPageCache) {
		const matchCat = !filter.category || entry.category === filter.category;
		const matchMode = !filter.feedMode || entry.feedMode === filter.feedMode;
		if (matchCat && matchMode) {
			catalogPageCache.delete(key);
		}
	}
}

const CATEGORY_TO_RECOMMENDER_TAB: Record<CatalogCategoryKey, RecommenderTab> = {
	artist: 'artists',
	concert: 'concerts',
	album: 'physical-albums',
	goods: 'goods'
};

interface RecommendedItemEnvelope<R> {
	item_id?: number;
	target_type?: string;
	score?: number;
	reason_type?: string;
	reason_text?: string | null;
	data?: R;
}

export const CATALOG_ENDPOINTS: Record<
	CatalogCategoryKey,
	{ search: string; following: string }
> = {
	artist: {
		search: CATALOG_API.artistSearch,
		following: CATALOG_API.artistFollowing
	},
	concert: {
		search: CONCERT_API.search,
		following: CONCERT_API.following
	},
	album: {
		search: CATALOG_API.albumSearch,
		following: CATALOG_API.albumFollowing
	},
	goods: {
		search: CATALOG_API.goodsSearch,
		following: CATALOG_API.goodsFollowing
	}
};

export function isCatalogAuthError(err: unknown): boolean {
	if (!err || typeof err !== 'object') return false;
	const anyErr = err as { status?: number; code?: string };
	return anyErr.status === 401 || anyErr.code === 'UNAUTHENTICATED';
}

export function resolveCatalogErrorMessage(err: unknown, entityLabel: string): string {
	if (!err) return `${entityLabel} 목록을 불러오는 중 문제가 발생했습니다.`;
	if (typeof err === 'string') return err;

	const anyErr = err as { status?: number; code?: string; message?: string };
	if (anyErr.status === 401 || anyErr.code === 'UNAUTHENTICATED') {
		return '로그인이 필요한 기능입니다. 로그인 후 이용해 주세요.';
	}
	if (
		anyErr.status === 503 ||
		anyErr.code === 'SERVICE_UNAVAILABLE' ||
		anyErr.code === 'FOLLOW_UNAVAILABLE'
	) {
		return `${entityLabel} 서비스가 일시적으로 원활하지 않습니다. 잠시 후 다시 시도해 주세요.`;
	}
	if (anyErr.status === 400 || anyErr.code === 'INVALID_REQUEST') {
		return '잘못된 요청입니다. 검색 조건을 확인해 주세요.';
	}
	if (anyErr.status === 429) {
		return '요청이 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.';
	}
	if (anyErr.status === 404) {
		return `요청하신 ${entityLabel} 정보를 찾을 수 없습니다.`;
	}

	const msg = anyErr.message ?? '';
	if (
		msg.includes('fetch') ||
		msg.includes('network') ||
		msg.includes('Failed to fetch') ||
		msg.includes('NetworkError')
	) {
		return '서버와 연결할 수 없습니다. 네트워크 연결 또는 API 서버 상태를 확인해 주세요.';
	}
	return msg || `${entityLabel} 목록을 불러오는 중 오류가 발생했습니다.`;
}

export function buildCatalogActionSetting(
	active: boolean,
	waveColor: string
): FluidSetting {
	const compactBase = {
		inset: 6,
		layers: 1,
		layerGap: 2,
		waveAmp: 1.8,
		bulge: 4,
		reach: 24
	};
	if (active) {
		return new FluidSetting({
			...compactBase,
			color: 'var(--surface-3)',
			hoverColor: 'var(--surface-4)',
			pressColor: 'var(--surface-2)',
			waveColor: 'var(--line-wave)',
			borderWidth: 1,
			borderColor: 'var(--line)',
			hoverBorderColor: 'var(--muted)',
			textColor: 'var(--white)'
		});
	}
	return new FluidSetting({
		...compactBase,
		color: 'var(--white)',
		hoverColor: 'var(--white-2)',
		pressColor: 'var(--white-3)',
		waveColor,
		textColor: 'var(--bg)'
	});
}

function appendCommaParam(params: URLSearchParams, key: string, values: string[]): void {
	const cleaned = values.map((v) => v.trim()).filter(Boolean);
	if (cleaned.length > 0) {
		params.set(key, cleaned.join(','));
	}
}

function appendPriceParams(params: URLSearchParams, priceRange: [number, number] | null): void {
	if (!priceRange) return;
	const [rawMin, rawMax] = priceRange;
	const min = Math.max(DEFAULT_PRICE_MIN, Math.round(rawMin));
	const max = Math.min(DEFAULT_PRICE_MAX, Math.round(rawMax));
	if (min <= DEFAULT_PRICE_MIN && max >= DEFAULT_PRICE_MAX) return;
	if (min > DEFAULT_PRICE_MIN) params.set('minPrice', String(min));
	if (max < DEFAULT_PRICE_MAX) params.set('maxPrice', String(max));
}

export function resolveCatalogEndpoint(
	category: CatalogCategoryKey,
	feedMode: CatalogFeedMode = 'all',
	filterState?: Partial<ContentFilterState>,
	query?: string
): string {
	const target = CATALOG_ENDPOINTS[category];
	if (feedMode === 'follow') return target.following;
	if (!query?.trim()) {
		const tab = CATEGORY_TO_RECOMMENDER_TAB[category];
		if (feedMode === 'recommend') {
			return auth.isLoggedIn ? RECOMMENDER_API.recommend(tab) : RECOMMENDER_API.popular(tab);
		}
		if (feedMode === 'popular') {
			return RECOMMENDER_API.popular(tab);
		}
	}
	// 공연 기간(from/to) 필터는 GET /api/concerts 엔드포인트에서 지원 (v2 명세서 §4-1)
	if (category === 'concert' && filterState?.dateRange) {
		return CONCERT_API.list;
	}
	return target.search;
}

export function buildCatalogQueryParams(opts: {
	category: CatalogCategoryKey;
	feedMode?: CatalogFeedMode;
	page: number;
	pageSize?: number;
	query?: string;
	genre?: string;
	filterState?: Partial<ContentFilterState>;
}): URLSearchParams {
	const safeSize = Math.min(50, Math.max(1, opts.pageSize ?? CATALOG_DEFAULT_PAGE_SIZE));
	const params = new URLSearchParams();
	params.set('page', String(Math.max(0, opts.page)));
	params.set('size', String(safeSize));

	const trimmedQuery = opts.query?.trim() ?? '';
	if (trimmedQuery) {
		params.set('q', trimmedQuery);
	}

	const fs = opts.filterState;
	const genres =
		fs?.genres && fs.genres.length > 0
			? fs.genres
			: opts.genre?.trim()
				? [opts.genre.trim()]
				: [];

	if (opts.category === 'artist') {
		appendCommaParam(params, 'genre', genres);
		appendCommaParam(params, 'gender', fs?.artistGenders ?? []);
		appendCommaParam(params, 'composition', fs?.artistTypes ?? []);
	} else if (opts.category === 'concert') {
		const rawStatuses = fs?.statuses ?? [];
		// - 'CLOSED'만 선택(= '종료된 공연 포함' 토글 ON + 예매 상태 칩 미선택)이면 전체 상태 조회
		// - 날짜 범위(from/to) 조회(/api/concerts)는 saleStatus 미전달 시 종료된 공연까지 포함하므로,
		//   상태 미선택 기본값일 때 ON_SALE,SCHEDULED를 명시해 종료된 공연을 제외
		const resolvedStatuses =
			rawStatuses.length === 1 && rawStatuses[0] === 'CLOSED'
				? ['ON_SALE', 'SCHEDULED', 'CLOSED']
				: rawStatuses.length === 0 && fs?.dateRange
					? ['ON_SALE', 'SCHEDULED']
					: rawStatuses;
		appendCommaParam(params, 'saleStatus', resolvedStatuses);
		appendCommaParam(params, 'type', fs?.concertTypes ?? []);
		appendCommaParam(params, 'region', fs?.regions ?? []);
		appendCommaParam(params, 'genre', genres);
		if (fs?.dateRange) {
			params.set('from', fs.dateRange[0]);
			params.set('to', fs.dateRange[1]);
		}
	} else if (opts.category === 'album') {
		appendCommaParam(params, 'format', fs?.forms ?? []);
		appendPriceParams(params, fs?.priceRange ?? null);
		if (fs?.excludeSoldOut) {
			params.set('excludeSoldOut', 'true');
		}
	} else if (opts.category === 'goods') {
		appendCommaParam(params, 'category', fs?.forms ?? []);
		appendPriceParams(params, fs?.priceRange ?? null);
		if (fs?.excludeSoldOut) {
			params.set('excludeSoldOut', 'true');
		}
	}

	if (opts.feedMode === 'follow') {
		const sort = fs?.sort?.trim() || DEFAULT_FOLLOW_SORT;
		params.set('sort', sort);
	}

	return params;
}

export interface FetchCatalogPageOptions<T, R = T> {
	endpoint?: string;
	category?: CatalogCategoryKey;
	feedMode?: CatalogFeedMode;
	page: number;
	pageSize?: number;
	query?: string;
	genre?: string;
	filterState?: Partial<ContentFilterState>;
	mapItem?: (raw: R) => T;
	/** true면 메모리 캐시를 우회해 최신 데이터를 강제 조회 (새로고침 · 재시도용) */
	forceRefresh?: boolean;
}

function buildCatalogFetchDescriptor<T, R>(opts: FetchCatalogPageOptions<T, R>) {
	const safeSize = Math.min(50, Math.max(1, opts.pageSize ?? CATALOG_DEFAULT_PAGE_SIZE));
	const feedMode = opts.feedMode ?? 'all';
	const endpoint =
		opts.endpoint ??
		resolveCatalogEndpoint(opts.category ?? 'artist', feedMode, opts.filterState, opts.query);

	const params = opts.category
		? buildCatalogQueryParams({
				category: opts.category,
				feedMode,
				page: opts.page,
				pageSize: safeSize,
				query: opts.query,
				genre: opts.genre,
				filterState: opts.filterState
			})
		: (() => {
				const p = new URLSearchParams();
				p.set('page', String(Math.max(0, opts.page)));
				p.set('size', String(safeSize));
				if (opts.query?.trim()) p.set('q', opts.query.trim());
				if (opts.genre?.trim()) p.set('genre', opts.genre.trim());
				return p;
			})();

	const requestPath = `${endpoint}?${params.toString()}`;
	const cacheKey = `${resolveCatalogCacheScope()}|${requestPath}`;
	return {
		safeSize,
		feedMode,
		requestPath,
		cacheKey,
		category: (opts.category ?? 'custom') as CatalogCategoryKey | 'custom'
	};
}

function materializeCatalogPage<T, R>(
	entry: CachedCatalogPage,
	mapItem?: (raw: R) => T
): CatalogPageResult<T> {
	const rawList = entry.unwrapped as R[];
	const items = mapItem ? rawList.map((item) => mapItem(item)) : (rawList as unknown as T[]);
	return {
		items,
		page: entry.page,
		size: entry.size,
		hasNext: entry.hasNext,
		degraded: entry.degraded
	};
}

function fetchCatalogPageNetwork(
	cacheKey: string,
	requestPath: string,
	page: number,
	safeSize: number,
	category: CatalogCategoryKey | 'custom',
	feedMode: CatalogFeedMode,
	forceRefresh = false
): Promise<CachedCatalogPage> {
	if (!forceRefresh) {
		const existingFlight = inFlightCatalogPages.get(cacheKey);
		if (existingFlight) return existingFlight;
	}

	const epoch = catalogCacheEpoch;
	const promise = api<{
		items?: Array<RecommendedItemEnvelope<unknown> | unknown>;
		page?: number;
		size?: number;
		hasNext?: boolean;
		degraded?: boolean;
	}>(requestPath)
		.then((res) => {
			const rawItems = Array.isArray(res?.items) ? res.items : [];
			const unwrapped: unknown[] = rawItems
				.map((entry) => {
					if (entry && typeof entry === 'object' && 'data' in entry && entry.data !== undefined) {
						return (entry as RecommendedItemEnvelope<unknown>).data;
					}
					return entry;
				})
				.filter((item) => item !== null && item !== undefined);

			const degraded = Boolean(res?.degraded);
			const cached: CachedCatalogPage = {
				unwrapped,
				page: typeof res?.page === 'number' ? res.page : page,
				size: typeof res?.size === 'number' ? res.size : safeSize,
				hasNext: degraded ? false : Boolean(res?.hasNext),
				degraded,
				timestamp: Date.now(),
				category,
				feedMode
			};
			// 장애(degraded) 응답이나 전역 무효화(epoch 변경) 이전 요청은 캐시하지 않음
			if (!degraded && epoch === catalogCacheEpoch) {
				touchCatalogCacheEntry(cacheKey, cached);
			}
			return cached;
		})
		.finally(() => {
			if (inFlightCatalogPages.get(cacheKey) === promise) {
				inFlightCatalogPages.delete(cacheKey);
			}
		});

	inFlightCatalogPages.set(cacheKey, promise);
	return promise;
}

/**
 * 현재 요청에 유효한 RAM 캐시가 있으면 동기적으로 즉시 반환 (0ms 스켈레톤 생략용)
 */
export function peekCatalogPageCached<T, R = T>(
	opts: FetchCatalogPageOptions<T, R>
): { result: CatalogPageResult<T>; isStale: boolean } | null {
	if (opts.forceRefresh) return null;
	const { cacheKey } = buildCatalogFetchDescriptor(opts);
	const cached = catalogPageCache.get(cacheKey);
	if (!cached) return null;
	const age = Date.now() - cached.timestamp;
	if (age > CATALOG_STALE_TTL_MS) {
		catalogPageCache.delete(cacheKey);
		return null;
	}
	touchCatalogCacheEntry(cacheKey, cached);
	return {
		result: materializeCatalogPage(cached, opts.mapItem),
		isStale: age > CATALOG_FRESH_TTL_MS
	};
}

/**
 * 유휴 시간에 다음 페이지 또는 인접 카테고리 1페이지를 백그라운드에서 선제 워밍합니다.
 */
export function prefetchCatalogPage<T = unknown, R = T>(
	opts: FetchCatalogPageOptions<T, R>
): Promise<CatalogPageResult<T> | null> {
	if (typeof window === 'undefined') return Promise.resolve(null);
	const { safeSize, feedMode, requestPath, cacheKey, category } = buildCatalogFetchDescriptor(opts);
	const existing = catalogPageCache.get(cacheKey);
	if (existing && Date.now() - existing.timestamp < CATALOG_FRESH_TTL_MS) {
		return Promise.resolve(materializeCatalogPage(existing, opts.mapItem));
	}
	return fetchCatalogPageNetwork(cacheKey, requestPath, opts.page, safeSize, category, feedMode)
		.then((entry) => materializeCatalogPage(entry, opts.mapItem))
		.catch(() => null);
}

export async function fetchCatalogPage<T, R = T>(
	opts: FetchCatalogPageOptions<T, R>
): Promise<CatalogPageResult<T>> {
	const { safeSize, feedMode, requestPath, cacheKey, category } = buildCatalogFetchDescriptor(opts);

	if (!opts.forceRefresh) {
		const cached = catalogPageCache.get(cacheKey);
		if (cached) {
			const age = Date.now() - cached.timestamp;
			if (age <= CATALOG_FRESH_TTL_MS) {
				touchCatalogCacheEntry(cacheKey, cached);
				return materializeCatalogPage(cached, opts.mapItem);
			}
			if (age <= CATALOG_STALE_TTL_MS) {
				touchCatalogCacheEntry(cacheKey, cached);
				// SWR: 캐시 데이터를 즉시 반환하고 백그라운드에서 조용히 최신화
				void fetchCatalogPageNetwork(
					cacheKey,
					requestPath,
					opts.page,
					safeSize,
					category,
					feedMode
				).catch(() => {});
				return materializeCatalogPage(cached, opts.mapItem);
			}
			catalogPageCache.delete(cacheKey);
		}
	}

	const entry = await fetchCatalogPageNetwork(
		cacheKey,
		requestPath,
		opts.page,
		safeSize,
		category,
		feedMode,
		Boolean(opts.forceRefresh)
	);
	return materializeCatalogPage(entry, opts.mapItem);
}

/**
 * 필터·검색 재조회 시 기존 콘텐츠가 부드럽게 퇴장하고 최소 로딩 스켈레톤이 노출되도록
 * API 요청과 전환 대기 시간을 병렬로 맞춥니다.
 */
export async function fetchCatalogPageWithTransition<T, R = T>(
	opts: Parameters<typeof fetchCatalogPage<T, R>>[0],
	shouldStageTransition: boolean
): Promise<CatalogPageResult<T>> {
	const minStageMs =
		shouldStageTransition && !prefersReducedMotion()
			? CATALOG_TRANSITION_TIMING.contentExitMs + CATALOG_TRANSITION_TIMING.skeletonMinMs
			: 0;

	if (minStageMs <= 0) {
		return fetchCatalogPage<T, R>(opts);
	}

	const waitStage = new Promise<void>((resolve) => {
		setTimeout(resolve, minStageMs);
	});

	try {
		const [res] = await Promise.all([fetchCatalogPage<T, R>(opts), waitStage]);
		return res;
	} catch (err) {
		await waitStage;
		throw err;
	}
}
