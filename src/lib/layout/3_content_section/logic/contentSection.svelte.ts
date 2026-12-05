import { getContext, setContext } from 'svelte';
import { pushState, replaceState } from '$app/navigation';
import { page } from '$app/state';
import type { CatalogFeedMode } from '#lib/common/catalog/catalogFeed';
import {
	ALBUM_FORM_OPTIONS,
	ARTIST_GENDER_OPTIONS,
	ARTIST_TYPE_OPTIONS,
	CONCERT_ACTIVE_STATUS_OPTIONS,
	CONCERT_REGION_OPTIONS,
	CONCERT_TYPE_OPTIONS,
	DEFAULT_FOLLOW_SORT,
	FOLLOW_SORT_OPTIONS,
	GENRES,
	GOODS_FORM_OPTIONS,
	cloneContentFilterState,
	countActiveFilters,
	createEmptyFilterSlice,
	type ContentFilterState,
	type FilterOption
} from '#lib/common/type/filterOptions';
import {
	clearSavedCategoryFilter,
	getSavedCategorySlice,
	getSavedFollowSort,
	saveCategoryFilter,
	saveFollowSort
} from '#lib/common/logic/contentFilterStorage';
import { catalogFeed, isMobile } from '#lib/common/logic';
import type { SegmentOption } from '#lib/common/design/fluid/FdSegmentedControl.svelte';
import type { MainSectionKey } from '../../2_main_section/logic/sectionRegistry';

export type FilterableCategoryKey = Exclude<MainSectionKey, 'mypage'>;

export const SEARCH_QUERY_MAX_LENGTH = 50;

export const FEED_SEGMENT_ITEMS: SegmentOption[] = [
	{ value: 'recommend', label: '추천' },
	{ value: 'popular', label: '인기' },
	{ value: 'follow', label: '팔로우' }
];

export const FEED_MERGE_OPTION: SegmentOption = {
	value: 'all',
	label: '전체'
};

export const LIST_QUERY_PARAM = 'q';
export const LIST_MODE_PARAM = 'mode';

const VALID_FEED_MODES = new Set<CatalogFeedMode>(['recommend', 'popular', 'follow', 'all']);

export function parseFeedModeParam(raw: string | null): CatalogFeedMode | null {
	if (!raw) return null;
	const normalized = raw.trim().toLowerCase() as CatalogFeedMode;
	return VALID_FEED_MODES.has(normalized) ? normalized : null;
}

export function buildCategoryListUrl(
	basePath: string,
	params: { q?: string | null; mode?: CatalogFeedMode | string | null }
): string {
	const search = new URLSearchParams();
	const q = (params.q ?? '').trim().slice(0, SEARCH_QUERY_MAX_LENGTH);
	if (q) {
		search.set(LIST_QUERY_PARAM, q);
	}
	const parsedMode = parseFeedModeParam(params.mode ?? null);
	if (parsedMode && parsedMode !== 'recommend') {
		search.set(LIST_MODE_PARAM, parsedMode);
	}
	const qs = search.toString();
	return qs ? `${basePath}?${qs}` : basePath;
}

export const FILTER_STORAGE_KEY_MAP: Record<
	FilterableCategoryKey,
	'Artist' | 'Concert' | 'Album' | 'Merchandise'
> = {
	artist: 'Artist',
	concert: 'Concert',
	album: 'Album',
	goods: 'Merchandise'
};

export const CATEGORY_FILTER_OPTIONS = {
	genres: GENRES as readonly FilterOption[],
	artistGenders: ARTIST_GENDER_OPTIONS,
	artistTypes: ARTIST_TYPE_OPTIONS,
	concertRegions: CONCERT_REGION_OPTIONS,
	concertStatuses: CONCERT_ACTIVE_STATUS_OPTIONS,
	concertTypes: CONCERT_TYPE_OPTIONS,
	albumForms: ALBUM_FORM_OPTIONS,
	goodsForms: GOODS_FORM_OPTIONS,
	followSorts: FOLLOW_SORT_OPTIONS
} as const;

export function isFilterableCategory(key: MainSectionKey | null): key is FilterableCategoryKey {
	return key === 'artist' || key === 'concert' || key === 'album' || key === 'goods';
}

function loadInitialFilter(key: FilterableCategoryKey, sort: string): ContentFilterState {
	return {
		...getSavedCategorySlice(FILTER_STORAGE_KEY_MAP[key]),
		sort
	};
}

/**
 * 3_content_section 통합 로직 컨트롤러
 * - PC/모바일 공통으로 검색어, 피드 탭, 카테고리별 필터 상태 + localStorage 영속화,
 *   필터 열림/닫힘, 새로고침 트리거를 관리합니다.
 * - design/ 컴포넌트들은 이 컨트롤러가 내려주는 순수 데이터와 콜백만 받아 렌더링합니다.
 */
const FILTER_HISTORY_SESSION_ID = Date.now();

export class ContentSectionController {
	feedMode = $state<string>(catalogFeed.feedMode);
	filterOpen = $state(false);
	refreshTick = $state(0);

	private activeCategory = $state<FilterableCategoryKey | null>(null);
	private searchQueries = $state<Record<FilterableCategoryKey, string>>({
		artist: '',
		concert: '',
		album: '',
		goods: ''
	});

	private filterHistorySynced = false;
	private closingFilterViaHistory = false;

	private lastStandardFeedMode: 'recommend' | 'popular' =
		catalogFeed.feedMode === 'popular' ? 'popular' : 'recommend';

	private filters = $state<Record<FilterableCategoryKey, ContentFilterState>>({
		artist: loadInitialFilter('artist', catalogFeed.filterState.sort),
		concert: loadInitialFilter('concert', catalogFeed.filterState.sort),
		album: loadInitialFilter('album', catalogFeed.filterState.sort),
		goods: loadInitialFilter('goods', catalogFeed.filterState.sort)
	});

	get searchQuery(): string {
		return this.activeCategory ? this.searchQueries[this.activeCategory] : '';
	}

	getSearchQuery(key: MainSectionKey | null): string {
		if (!isFilterableCategory(key)) return '';
		return this.searchQueries[key];
	}

	get isSearchActive(): boolean {
		return this.searchQuery.trim().length > 0;
	}

	get isFollowMode(): boolean {
		return this.feedMode === 'follow';
	}

	isFilterOpen(key: MainSectionKey | null): boolean {
		if (!isFilterableCategory(key)) return false;
		return this.filterOpen;
	}

	getFilterState(key: MainSectionKey | null): ContentFilterState {
		if (!isFilterableCategory(key)) {
			return { ...createEmptyFilterSlice(), sort: '' };
		}
		return this.filters[key];
	}

	getActiveFilterCount(key: MainSectionKey | null): number {
		if (!isFilterableCategory(key)) return 0;
		return countActiveFilters(this.filters[key]);
	}

	hasActiveFilters(key: MainSectionKey | null): boolean {
		return this.getActiveFilterCount(key) > 0;
	}

	toggleFilter = (key: MainSectionKey | null): void => {
		if (!isFilterableCategory(key)) return;
		this.setFilterOpen(key, !this.filterOpen);
	};

	setFilterOpen = (key: MainSectionKey | null, open: boolean): void => {
		if (!isFilterableCategory(key)) return;
		if (this.filterOpen === open) return;

		if (open) {
			this.closingFilterViaHistory = false;
			this.filterOpen = true;
			if (isMobile.current && typeof window !== 'undefined') {
				if (page.state.mobileFilterOpen === FILTER_HISTORY_SESSION_ID) {
					this.filterHistorySynced = true;
				} else {
					this.filterHistorySynced = false;
					try {
						pushState('', { ...page.state, mobileFilterOpen: FILTER_HISTORY_SESSION_ID });
					} catch {
						// 무시
					}
				}
			}
			return;
		}

		this.filterHistorySynced = false;
		this.filterOpen = false;
		if (
			typeof window !== 'undefined' &&
			page.state.mobileFilterOpen === FILTER_HISTORY_SESSION_ID
		) {
			this.closingFilterViaHistory = true;
			window.history.back();
		}
	};

	/**
	 * 모바일 필터 시트의 `page.state.mobileFilterOpen` 동기화
	 * - 브라우저 뒤로가기 시 페이지 이동 대신 필터만 닫힘 (filterHistorySynced 안착 이후에만 반응)
	 * - 앞으로 가기로 닫힌 필터 유령 엔트리에 진입 시 즉시 복귀해 히스토리 꼬임 방지
	 */
	syncMobileFilterFromPageState = (stateSession: number | undefined, mobile: boolean): void => {
		if (stateSession === FILTER_HISTORY_SESSION_ID) {
			if (!mobile) {
				if (typeof window !== 'undefined') {
					try {
						replaceState('', { ...page.state, mobileFilterOpen: undefined });
					} catch {
						// 무시
					}
				}
				return;
			}
			if (this.filterOpen) {
				this.filterHistorySynced = true;
				return;
			}
			if (!this.closingFilterViaHistory && typeof window !== 'undefined') {
				this.closingFilterViaHistory = true;
				window.history.back();
			}
			return;
		}

		const wasSynced = this.filterHistorySynced;
		this.filterHistorySynced = false;
		this.closingFilterViaHistory = false;

		if (stateSession !== undefined && typeof window !== 'undefined') {
			try {
				replaceState('', { ...page.state, mobileFilterOpen: undefined });
			} catch {
				// 무시
			}
		}

		if (wasSynced && mobile && this.filterOpen) {
			this.filterOpen = false;
		}
	};

	private resolveTargetCategory(key?: MainSectionKey | null): FilterableCategoryKey | null {
		if (isFilterableCategory(key ?? null)) return key as FilterableCategoryKey;
		return this.activeCategory;
	}

	private reconcileFeedModeForQuery(query: string): void {
		if (query.trim().length > 0) {
			if (this.feedMode === 'recommend' || this.feedMode === 'popular') {
				this.lastStandardFeedMode = this.feedMode;
				catalogFeed.lastStandardFeedMode = this.feedMode;
				this.setFeedMode(FEED_MERGE_OPTION.value);
			}
		} else if (this.feedMode === 'all') {
			this.setFeedMode(this.lastStandardFeedMode);
		}
	}

	setSearchQuery = (next: string, key?: MainSectionKey | null): void => {
		const target = this.resolveTargetCategory(key);
		const clamped = next.slice(0, SEARCH_QUERY_MAX_LENGTH);
		if (target) {
			this.searchQueries[target] = clamped;
		}
		catalogFeed.syncSearchQuery(clamped, target);
		this.reconcileFeedModeForQuery(clamped);
	};

	submitSearch = (value: string | number, key?: MainSectionKey | null): void => {
		const target = this.resolveTargetCategory(key);
		const text = String(value ?? '').slice(0, SEARCH_QUERY_MAX_LENGTH);
		if (target) {
			this.searchQueries[target] = text;
		}
		catalogFeed.commitSearch(text, target);
		this.reconcileFeedModeForQuery(text);
	};

	setFeedMode = (nextMode: string): void => {
		if (nextMode === 'recommend' || nextMode === 'popular') {
			this.lastStandardFeedMode = nextMode;
			catalogFeed.lastStandardFeedMode = nextMode;
		}
		this.feedMode = nextMode;
		catalogFeed.feedMode = nextMode;

		const nextSort =
			nextMode === 'follow'
				? catalogFeed.filterState.sort || getSavedFollowSort() || DEFAULT_FOLLOW_SORT
				: '';

		for (const key of ['artist', 'concert', 'album', 'goods'] as const) {
			if (this.filters[key].sort !== nextSort) {
				this.filters[key] = { ...this.filters[key], sort: nextSort };
			}
		}
		catalogFeed.filterState = { ...catalogFeed.filterState, sort: nextSort };
	};

	/** URL 쿼리 파라미터(q, mode)를 현재 카테고리의 검색어·피드 모드 상태에 즉시 반영 (URL이 단일 진실 공급원) */
	applyUrlParams = (searchParams: Pick<URLSearchParams, 'get'>, key?: MainSectionKey | null): void => {
		const target = this.resolveTargetCategory(key);
		const urlQ = (searchParams.get(LIST_QUERY_PARAM) ?? '').slice(0, SEARCH_QUERY_MAX_LENGTH);
		const hasQuery = urlQ.trim().length > 0;
		const urlMode = parseFeedModeParam(searchParams.get(LIST_MODE_PARAM));

		const currentQ = target ? this.searchQueries[target] : this.searchQuery;
		if (currentQ !== urlQ || catalogFeed.debouncedQuery !== urlQ) {
			if (target) {
				this.searchQueries[target] = urlQ;
			}
			catalogFeed.commitSearch(urlQ, target);
		}

		// q가 없을 때 mode=all로 들어오면 기본 모드(recommend)로 보정, mode 미지정 시 q 유무에 따라 all / recommend 결정
		const resolvedMode: CatalogFeedMode = hasQuery
			? urlMode === 'follow'
				? 'follow'
				: (FEED_MERGE_OPTION.value as CatalogFeedMode)
			: urlMode === 'popular' || urlMode === 'follow'
				? urlMode
				: 'recommend';

		if (this.feedMode !== resolvedMode) {
			this.setFeedMode(resolvedMode);
		}
	};

	/** 현재 카테고리의 검색어·피드 모드를 반영한 목록 URL 생성 (기본값은 생략) */
	buildSyncedListUrl = (currentUrl: Pick<URL, 'href'>, key?: MainSectionKey | null): string => {
		const target = this.resolveTargetCategory(key);
		const next = new URL(currentUrl.href);
		const trimmedQ = (target ? this.searchQueries[target] : this.searchQuery).trim();
		if (trimmedQ) {
			next.searchParams.set(LIST_QUERY_PARAM, trimmedQ);
		} else {
			next.searchParams.delete(LIST_QUERY_PARAM);
		}

		const mode = parseFeedModeParam(this.feedMode);
		if (mode && mode !== 'recommend') {
			next.searchParams.set(LIST_MODE_PARAM, mode);
		} else {
			next.searchParams.delete(LIST_MODE_PARAM);
		}

		return `${next.pathname}${next.search}${next.hash}`;
	};

		updateCategoryFilter = (key: MainSectionKey | null, next: ContentFilterState): void => {
			if (!isFilterableCategory(key)) return;
			const cloned = cloneContentFilterState(next);
			this.filters[key] = cloned;
			saveCategoryFilter(FILTER_STORAGE_KEY_MAP[key], cloned);
			if (cloned.sort) {
				saveFollowSort(cloned.sort);
				for (const other of ['artist', 'concert', 'album', 'goods'] as const) {
					if (other !== key && this.filters[other].sort !== cloned.sort) {
						this.filters[other] = { ...this.filters[other], sort: cloned.sort };
					}
				}
			}
			catalogFeed.filterState = cloneContentFilterState(cloned);
		};

		resetCategoryFilter = (key: MainSectionKey | null): void => {
			if (!isFilterableCategory(key)) return;
			clearSavedCategoryFilter(FILTER_STORAGE_KEY_MAP[key]);
			const keepSort = this.isFollowMode ? this.filters[key].sort || DEFAULT_FOLLOW_SORT : '';
			const resetState: ContentFilterState = {
				...createEmptyFilterSlice(),
				sort: keepSort
			};
			this.filters[key] = resetState;
			catalogFeed.filterState = cloneContentFilterState(resetState);
		};

		syncActiveCategoryToFeed = (key: MainSectionKey | null): void => {
			if (!isFilterableCategory(key)) return;
			const changed = this.activeCategory !== key;
			this.activeCategory = key;
			catalogFeed.activeCategory = key;
			catalogFeed.headerCategory = key;
			catalogFeed.filterState = cloneContentFilterState(this.filters[key]);
			if (changed) {
				const savedQuery = this.searchQueries[key];
				catalogFeed.syncActiveCategoryQuery(key, savedQuery);
				this.reconcileFeedModeForQuery(savedQuery);
			}
		};

		triggerRefresh = (): void => {
			this.refreshTick += 1;
			catalogFeed.triggerRefresh();
		};
	}

	const CONTENT_SECTION_CTX_KEY = Symbol('indig.contentSection');
	let activeContentSectionCtrl: ContentSectionController | null = null;

export function setContentSectionContext(ctrl: ContentSectionController): void {
	activeContentSectionCtrl = ctrl;
	setContext(CONTENT_SECTION_CTX_KEY, ctrl);
}

export function getContentSectionContext(): ContentSectionController | undefined {
	return getContext<ContentSectionController | undefined>(CONTENT_SECTION_CTX_KEY);
}

export function getActiveContentSectionController(): ContentSectionController | null {
	return activeContentSectionCtrl;
}
