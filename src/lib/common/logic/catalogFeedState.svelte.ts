import type { CatalogArtist } from '#lib/common/catalog/artists';
import type { CatalogCategoryKey, CatalogFeedMode } from '#lib/common/catalog/catalogFeed';

interface ArtistFeedSnapshot {
	artists: CatalogArtist[];
	currentPage: number;
	hasNext: boolean;
	query: string;
	genre: string;
	requestKey?: string;
}
import {
	createDefaultFilterState,
	DEFAULT_FOLLOW_SORT,
	DEFAULT_PRICE_MAX,
	DEFAULT_PRICE_MIN,
	type ContentFilterState
} from '#lib/common/type/filterOptions';

const SEARCH_DEBOUNCE_MS = 500;

const CATEGORY_BASE_ROUTES: Record<CatalogCategoryKey, string> = {
	artist: '/artist',
	concert: '/concert',
	album: '/album',
	goods: '/goods'
};

function normalizePathname(pathname?: string | null): string {
	if (!pathname) return '/';
	return pathname.replace(/\/+$/, '') || '/';
}

function resolveCatalogCategoryFromPath(
	pathname?: string | null
): CatalogCategoryKey | null {
	const normalized = normalizePathname(pathname);
	if (normalized === '/artist' || normalized.startsWith('/artist/')) return 'artist';
	if (normalized === '/concert' || normalized.startsWith('/concert/')) return 'concert';
	if (normalized === '/album' || normalized.startsWith('/album/')) return 'album';
	if (normalized === '/goods' || normalized.startsWith('/goods/')) return 'goods';
	return null;
}

class CatalogFeedStore {
	feedMode = $state<string>('recommend');
	lastStandardFeedMode = $state<'recommend' | 'popular'>('recommend');
	searchQuery = $state('');
	debouncedQuery = $state('');
	filterState = $state<ContentFilterState>(createDefaultFilterState());
	activeCategory = $state<CatalogCategoryKey | null>(null);
	headerCategory = $state<CatalogCategoryKey | null>(null);
	refreshTick = $state(0);
	private categoryQueries = $state<Record<CatalogCategoryKey, string>>({
		artist: '',
		concert: '',
		album: '',
		goods: ''
	});
	private categoryRoutes = $state<Record<CatalogCategoryKey, string>>({
		artist: CATEGORY_BASE_ROUTES.artist,
		concert: CATEGORY_BASE_ROUTES.concert,
		album: CATEGORY_BASE_ROUTES.album,
		goods: CATEGORY_BASE_ROUTES.goods
	});

	private debounceTimer: ReturnType<typeof setTimeout> | undefined;
	private artistSnapshot: ArtistFeedSnapshot | null = null;

	getCategorySearchQuery(category: CatalogCategoryKey): string {
		return this.categoryQueries[category] ?? '';
	}

	syncActiveCategoryQuery(category: CatalogCategoryKey, value: string): void {
		this.clearPendingDebounce();
		this.categoryQueries[category] = value;
		this.searchQuery = value;
		this.debouncedQuery = value;
	}

	rememberCategoryRoute(pathname?: string | null): void {
		const normalized = normalizePathname(pathname);
		const cat = resolveCatalogCategoryFromPath(normalized);
		if (!cat) return;
		if (this.categoryRoutes[cat] !== normalized) {
			this.categoryRoutes[cat] = normalized;
		}
	}

	buildListHrefWithParams(basePath: string, category?: CatalogCategoryKey | null): string {
		const normalizedBase = normalizePathname(basePath);
		const targetCat = category ?? resolveCatalogCategoryFromPath(normalizedBase) ?? this.activeCategory;
		const search = new URLSearchParams();
		const rawQ = targetCat ? (this.categoryQueries[targetCat] ?? '') : this.searchQuery;
		const trimmedQ = rawQ.trim();
		if (trimmedQ) {
			search.set('q', trimmedQ);
		}
		const mode = this.resolvedFeedMode;
		if (trimmedQ) {
			search.set('mode', mode === 'follow' ? 'follow' : 'all');
		} else if (mode === 'popular' || mode === 'follow') {
			search.set('mode', mode);
		} else if (mode === 'all' && this.lastStandardFeedMode === 'popular') {
			search.set('mode', 'popular');
		}
		const qs = search.toString();
		return qs ? `${normalizedBase}?${qs}` : normalizedBase;
	}

	getCategoryNavHref(baseRoute: string, currentPathname?: string | null): string {
		const normalizedBase = normalizePathname(baseRoute);
		const targetCat = resolveCatalogCategoryFromPath(normalizedBase);
		if (!targetCat) return normalizedBase;
		const currentCat = resolveCatalogCategoryFromPath(currentPathname);
		// 이미 같은 카테고리(예: 상세 페이지)에 있는 상태에서 해당 탭을 누르면 해당 카테고리의 검색/옵션을 유지한 채 목록으로 복귀
		if (currentCat === targetCat) {
			return this.buildListHrefWithParams(normalizedBase, targetCat);
		}
		const remembered = this.categoryRoutes[targetCat] || normalizedBase;
		// 상세 페이지가 아닌 목록 경로로 전환할 때는 대상 카테고리에 저장된 검색어(q)·옵션(mode) 파라미터를 적용
		return remembered === normalizedBase
			? this.buildListHrefWithParams(remembered, targetCat)
			: remembered;
	}

	get resolvedFeedMode(): CatalogFeedMode {
		const mode = this.feedMode;
		if (mode === 'follow' || mode === 'all' || mode === 'popular' || mode === 'recommend') {
			return mode;
		}
		return 'recommend';
	}

	syncSearchQuery(value: string, category?: CatalogCategoryKey | null): void {
		clearTimeout(this.debounceTimer);
		const targetCat = category ?? this.activeCategory;
		if (targetCat) {
			this.categoryQueries[targetCat] = value;
		}
		this.searchQuery = value;
		const trimmed = value.trim();
		if (!trimmed) {
			if (this.debouncedQuery !== '') {
				this.debouncedQuery = '';
			}
			return;
		}
		if (trimmed === this.debouncedQuery.trim()) return;
		this.debounceTimer = setTimeout(() => {
			if (!targetCat || this.activeCategory === targetCat) {
				this.debouncedQuery = value;
			}
		}, SEARCH_DEBOUNCE_MS);
	}

	commitSearch(value?: string | number, category?: CatalogCategoryKey | null): void {
		clearTimeout(this.debounceTimer);
		const targetCat = category ?? this.activeCategory;
		if (typeof value === 'string') {
			this.searchQuery = value;
			if (targetCat) {
				this.categoryQueries[targetCat] = value;
			}
		} else if (targetCat) {
			this.categoryQueries[targetCat] = this.searchQuery;
		}
		this.debouncedQuery = this.searchQuery;
	}

	triggerRefresh(): void {
		this.refreshTick += 1;
	}

	clearPendingDebounce(): void {
		clearTimeout(this.debounceTimer);
		this.debounceTimer = undefined;
	}

	saveArtistSnapshot(snapshot: ArtistFeedSnapshot): void {
		this.artistSnapshot = {
			...snapshot,
			artists: [...snapshot.artists]
		};
	}

	getArtistSnapshot(): ArtistFeedSnapshot | null {
		return this.artistSnapshot;
	}

	clearArtistSnapshot(): void {
		this.artistSnapshot = null;
	}
}

export const catalogFeed = new CatalogFeedStore();

function normalizePriceRangeKey(range: [number, number] | null | undefined): string {
	if (!range) return '';
	const min = Math.max(DEFAULT_PRICE_MIN, Math.round(range[0]));
	const max = Math.min(DEFAULT_PRICE_MAX, Math.round(range[1]));
	if (min <= DEFAULT_PRICE_MIN && max >= DEFAULT_PRICE_MAX) return '';
	return `${min}:${max}`;
}

export function isCatalogCategoryReady(
	category: CatalogCategoryKey,
	isUsingStore: boolean
): boolean {
	if (!isUsingStore) return true;
	return (
		catalogFeed.activeCategory === category &&
		(catalogFeed.headerCategory === null || catalogFeed.headerCategory === category)
	);
}

export function buildCatalogRequestKey(
	category: CatalogCategoryKey,
	opts: {
		feedMode: CatalogFeedMode;
		query: string;
		genre?: string;
		filterState?: Partial<ContentFilterState>;
		refreshTick?: number;
		authKey?: string;
	}
): string {
	const isFollow = opts.feedMode === 'follow';
	const fs = opts.filterState;
	const q = opts.query.trim();
	const sort = isFollow ? fs?.sort?.trim() || DEFAULT_FOLLOW_SORT : '';
	const refresh = opts.refreshTick ?? 0;
	const authKey = isFollow || opts.feedMode === 'recommend' ? (opts.authKey ?? '') : '';

	const genres =
		fs?.genres && fs.genres.length > 0
			? fs.genres.join(',')
			: opts.genre?.trim() ?? '';

	if (category === 'artist') {
		return JSON.stringify([
			category,
			opts.feedMode,
			q,
			genres,
			(fs?.artistGenders ?? []).join(','),
			(fs?.artistTypes ?? []).join(','),
			sort,
			refresh,
			authKey
		]);
	}
	if (category === 'concert') {
		const dateKey = fs?.dateRange ? `${fs.dateRange[0]}..${fs.dateRange[1]}` : '';
		return JSON.stringify([
			category,
			opts.feedMode,
			q,
			(fs?.statuses ?? []).join(','),
			(fs?.concertTypes ?? []).join(','),
			(fs?.regions ?? []).join(','),
			genres,
			dateKey,
			sort,
			refresh,
			authKey
		]);
	}
	return JSON.stringify([
		category,
		opts.feedMode,
		q,
		(fs?.forms ?? []).join(','),
		normalizePriceRangeKey(fs?.priceRange),
		Boolean(fs?.excludeSoldOut),
		sort,
		refresh,
		authKey
	]);
}
