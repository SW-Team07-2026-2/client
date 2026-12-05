import { tick } from 'svelte';
import { auth } from '#lib/auth';
import {
	isInitialSplashBackdropOpaque,
	markCategoryInitialRendered
} from '#lib/dedicated/loading/logic/rootSplash';
import {
	CATALOG_DEFAULT_PAGE_SIZE,
	CATALOG_TRANSITION_TIMING,
	fetchCatalogPage,
	peekCatalogPageCached,
	prefetchCatalogPage,
	resolveCatalogErrorMessage,
	type CatalogCategoryKey,
	type CatalogFeedMode,
	type CatalogPageResult
} from '#lib/common/catalog/catalogFeed';
import {
	cloneContentFilterState,
	createDefaultFilterState,
	type ContentFilterState
} from '#lib/common/type/filterOptions';
import { prefersReducedMotion } from '#lib/common/type/spring';
import { buildCatalogRequestKey, catalogFeed, isCatalogCategoryReady } from '#lib/common/logic';
import { getActiveContentSectionController } from '../../../3_content_section/logic/contentSection.svelte';
import { prewarmFdImages } from '#lib/common/design/fluid/FdImage.svelte';

export type CatalogViewStage =
	| 'idle'
	| 'exiting-content'
	| 'skeleton'
	| 'exiting-skeleton'
	| 'content';

export interface CatalogQueryParams {
	feedMode: CatalogFeedMode;
	query: string;
	filterState: ContentFilterState;
	refreshTick: number;
}

export interface CatalogSnapshotSeed<TItem> {
	items: TItem[];
	page: number;
	hasNext: boolean;
	requestKey?: string;
}

export interface CatalogFeedControllerOptions<TItem, TDto> {
	category: CatalogCategoryKey;
	entityLabel: string;
	pageSize?: number;
	mapItem: (dto: TDto) => TItem;
	/** 첫 진입 시 프리페치 스냅샷이 있으면 소비 (예: Artist 스플래시 프리페치) */
	consumeInitialSnapshot?: (requestKey: string) => CatalogSnapshotSeed<TItem> | null;
	/** 페이지 로드 완료 후 카테고리별 후처리 훅 (예: 이미지 프리워밍) */
	onPageLoaded?: (result: CatalogPageResult<TItem>, isFirstPage: boolean) => void;
	/** 다음 페이지 유휴 프리페치 시 이미지도 함께 워밍할 URL 추출기 */
	extractImageUrls?: (items: readonly TItem[]) => Array<string | null | undefined>;
}

const SIBLING_CATEGORIES: readonly CatalogCategoryKey[] = ['artist', 'concert', 'album', 'goods'];
let siblingWarmupTriggeredKey = '';

function scheduleSiblingCategoryWarmup(currentCategory: CatalogCategoryKey, feedMode: CatalogFeedMode): void {
	if (typeof window === 'undefined' || !auth.isLoggedIn) return;
	const mode: CatalogFeedMode = feedMode === 'popular' ? 'popular' : 'recommend';
	const sessionKey = `${auth.user?.userId ?? 'in'}:${mode}`;
	if (siblingWarmupTriggeredKey === sessionKey) return;
	siblingWarmupTriggeredKey = sessionKey;

	const targets = SIBLING_CATEGORIES.filter((cat) => cat !== currentCategory);
	const defaultFilter = createDefaultFilterState();
	let cursor = 0;

	const warmNext = () => {
		if (cursor >= targets.length) return;
		const cat = targets[cursor++];
		const run = () => {
			void prefetchCatalogPage({
				category: cat,
				feedMode: mode,
				page: 0,
				pageSize: CATALOG_DEFAULT_PAGE_SIZE,
				filterState: defaultFilter
			}).finally(() => {
				if (cursor < targets.length) {
					setTimeout(warmNext, 500);
				}
			});
		};
		if (typeof window.requestIdleCallback === 'function') {
			window.requestIdleCallback(run, { timeout: 2500 });
		} else {
			setTimeout(run, 400);
		}
	};

	setTimeout(warmNext, 900);
}

function waitMs(ms: number): Promise<void> {
	if (ms <= 0) return Promise.resolve();
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function getItemKey(item: unknown): string | number | null {
	if (!item || typeof item !== 'object') return null;
	const id = (item as { id?: unknown }).id;
	return typeof id === 'number' || typeof id === 'string' ? id : null;
}

function mergeUniqueItems<T>(existing: readonly T[], incoming: readonly T[]): {
	merged: T[];
	addedCount: number;
} {
	const seen = new Set<string | number>();
	const merged: T[] = [];
	for (const item of existing) {
		const key = getItemKey(item);
		if (key !== null) {
			if (seen.has(key)) continue;
			seen.add(key);
		}
		merged.push(item);
	}
	let addedCount = 0;
	for (const item of incoming) {
		const key = getItemKey(item);
		if (key !== null) {
			if (seen.has(key)) continue;
			seen.add(key);
		}
		merged.push(item);
		addedCount += 1;
	}
	return { merged, addedCount };
}

/**
 * 4_category 카탈로그(artist · concert · album · goods) 공용 피드 컨트롤러 기반
 * - 검색어·필터·피드모드·새로고침 변화를 단일 requestKey로 추적해 중복 요청과 경쟁 조건을 차단합니다.
 * - 기존 아이템 퇴장 -> 스켈레톤 등장/유지/퇴장 -> 새 아이템 등장 단계를 관리해 부드러운 전환을 제공합니다.
 * - 비활성(Keep-Alive 백그라운드) 상태에서는 즉시 API를 호출하지 않고, 활성화 시점에 변경분이 있으면 동기화합니다.
 */
export class CatalogFeedController<TItem, TDto = unknown> {
	items = $state.raw<TItem[]>([]);
	page = $state(0);
	hasNext = $state(false);
	degraded = $state(false);
	isLoading = $state(false);
	isLoadingMore = $state(false);
	errorMessage = $state<string | null>(null);
	hasLoadedOnce = $state(false);
	stage = $state<CatalogViewStage>('idle');
	contentRevision = $state(0);

	private readonly opts: CatalogFeedControllerOptions<TItem, TDto>;
	private readonly pageSize: number;
	private lastCompletedKey = '';
	private lastRequestedKey = '';
	private lastRefreshTick = 0;
	private initialRenderReported = false;
	private requestToken = 0;
	private latestParams: CatalogQueryParams | null = null;
	private nextPagePrefetchTimer: ReturnType<typeof setTimeout> | undefined;
	private nextPagePrefetchIdleId = 0;

	constructor(options: CatalogFeedControllerOptions<TItem, TDto>) {
		this.opts = options;
		this.pageSize = options.pageSize ?? CATALOG_DEFAULT_PAGE_SIZE;
	}

	get isEmpty(): boolean {
		return (
			this.hasLoadedOnce &&
			this.stage === 'content' &&
			!this.isLoading &&
			!this.errorMessage &&
			this.items.length === 0
		);
	}

	get showContent(): boolean {
		return (
			(this.stage === 'content' || this.stage === 'exiting-content') &&
			!this.errorMessage &&
			this.items.length > 0
		);
	}

	get showSkeleton(): boolean {
		return this.stage === 'skeleton' || this.stage === 'exiting-skeleton';
	}

	private reportInitialRendered(): void {
		if (this.initialRenderReported) return;
		this.initialRenderReported = true;
		const category = this.opts.category;
		if (typeof window === 'undefined') {
			markCategoryInitialRendered(category);
			return;
		}
		void tick().then(() => {
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					markCategoryInitialRendered(category);
				});
			});
		});
	}

	/**
	 * 카테고리 섹션 공용 동기화 진입점
	 * - active=true: 전역 catalogFeed 스토어의 현재 검색/필터/피드 파라미터로 동기화
	 * - active=false && !hasLoadedOnce: 비활성 카테고리도 각자의 저장된 필터·검색어로 최초 1페이지 카드 DOM을 선행 렌더링
	 */
	syncForSection = (active: boolean): void => {
		if (active) {
			const canSync = isCatalogCategoryReady(this.opts.category, true);
			this.sync(canSync, {
				feedMode: catalogFeed.resolvedFeedMode,
				query: catalogFeed.debouncedQuery,
				filterState: catalogFeed.filterState,
				refreshTick: catalogFeed.refreshTick
			});
			return;
		}

		if (!this.hasLoadedOnce) {
			const contentCtrl = getActiveContentSectionController();
			const ownFilter =
				contentCtrl?.getFilterState(this.opts.category) ?? createDefaultFilterState();
			const ownQuery = contentCtrl?.getSearchQuery(this.opts.category) ?? '';
			const resolvedMode =
				catalogFeed.resolvedFeedMode === 'all' && !ownQuery.trim()
					? 'recommend'
					: catalogFeed.resolvedFeedMode;
			this.sync(
				false,
				{
					feedMode: resolvedMode,
					query: ownQuery,
					filterState: ownFilter,
					refreshTick: catalogFeed.refreshTick
				},
				true
			);
		}
	};

	/**
	 * 현재 섹션의 활성 여부와 최신 검색/필터/피드/새로고침 파라미터를 동기화합니다.
	 * - active가 false면 요청을 보류하고, active가 true가 되는 순간 마지막 완료 키와 다를 때만 조회합니다.
	 * - backgroundPreload=true면 비활성 섹션 최초 1페이지 카드 DOM을 스플래시 구간에 미리 렌더링합니다.
	 */
	sync = (active: boolean, params: CatalogQueryParams, backgroundPreload = false): void => {
		this.latestParams = {
			feedMode: params.feedMode,
			query: params.query,
			filterState: cloneContentFilterState(params.filterState),
			refreshTick: params.refreshTick
		};

		if (!active && !(backgroundPreload && !this.hasLoadedOnce)) return;
		// 검색어 입력 직후 디바운스(0.5s) 대기 중에는 q='' 전체 검색 요청을 보내지 않음
		if (this.latestParams.feedMode === 'all' && !this.latestParams.query.trim()) return;

		const key = this.buildKey(this.latestParams);
		if (key === this.lastCompletedKey || key === this.lastRequestedKey) return;

		const isExplicitRefresh =
			this.hasLoadedOnce && this.latestParams.refreshTick !== this.lastRefreshTick;
		this.lastRefreshTick = this.latestParams.refreshTick;

		// 최초 진입 시 스플래시 프리페치 스냅샷이 있으면 네트워크 요청 없이 즉시 복원
		if (!this.hasLoadedOnce && this.opts.consumeInitialSnapshot) {
			const snapshot = this.opts.consumeInitialSnapshot(key);
			if (snapshot && snapshot.items.length > 0) {
				this.items = [...snapshot.items];
				this.page = snapshot.page;
				this.hasNext = snapshot.hasNext;
				this.degraded = false;
				this.errorMessage = null;
				this.isLoading = false;
				this.hasLoadedOnce = true;
				this.stage = 'content';
				this.contentRevision += 1;
				this.lastCompletedKey = key;
				this.lastRequestedKey = key;
				this.reportInitialRendered();
				this.scheduleNextPagePrefetch(this.latestParams, this.page, this.hasNext, false);
				scheduleSiblingCategoryWarmup(this.opts.category, this.latestParams.feedMode);
				return;
			}
		}

		void this.fetchFirstPage(this.latestParams, key, isExplicitRefresh, backgroundPreload);
	};

	/** 오류 발생 시 현재 조건으로 1페이지 재시도 */
	retry = (): void => {
		if (!this.latestParams) return;
		this.lastCompletedKey = '';
		this.lastRequestedKey = '';
		const key = this.buildKey(this.latestParams);
		void this.fetchFirstPage(this.latestParams, key, true);
	};

	/** 무한 스크롤 다음 페이지 로드 */
	loadMore = async (): Promise<void> => {
		if (
			!this.latestParams ||
			!this.hasNext ||
			this.isLoading ||
			this.isLoadingMore ||
			this.stage !== 'content'
		) {
			return;
		}

		const token = this.requestToken;
		const nextPage = this.page + 1;
		this.isLoadingMore = true;

		try {
			const res = await fetchCatalogPage<TItem, TDto>({
				category: this.opts.category,
				feedMode: this.latestParams.feedMode,
				page: nextPage,
				pageSize: this.pageSize,
				query: this.latestParams.query,
				filterState: this.latestParams.filterState,
				mapItem: this.opts.mapItem
			});
			if (token !== this.requestToken) return;

			const { merged, addedCount } = mergeUniqueItems(this.items, res.items);
			this.items = merged;
			this.page = res.page;
			this.hasNext = addedCount > 0 && res.hasNext;
			this.degraded = res.degraded;
			this.opts.onPageLoaded?.(res, false);
			this.scheduleNextPagePrefetch(this.latestParams, res.page, this.hasNext, res.degraded);
		} catch (err) {
			if (token !== this.requestToken) return;
			// 이미 1페이지 이상 로드된 상태에서 추가 페이지 로드(예: 429)가 실패하면 기존 목록을 지우지 않고 유지
			if (this.items.length === 0) {
				this.errorMessage = resolveCatalogErrorMessage(err, this.opts.entityLabel);
			}
		} finally {
			if (token === this.requestToken) {
				this.isLoadingMore = false;
			}
		}
	};

	/** 외부 상태(예: 팔로우/찜 토글) 변경 시 현재 items 배열의 특정 항목만 국소 패치 */
	patchItems = (updater: (items: TItem[]) => TItem[]): void => {
		this.items = updater(this.items);
	};

	private buildKey(params: CatalogQueryParams): string {
		return buildCatalogRequestKey(this.opts.category, {
			feedMode: params.feedMode,
			query: params.query,
			filterState: params.filterState,
			refreshTick: params.refreshTick,
			authKey: `${auth.isLoggedIn}:${auth.isVerified}`
		});
	}

	private cancelNextPagePrefetch(): void {
		if (this.nextPagePrefetchTimer !== undefined) {
			clearTimeout(this.nextPagePrefetchTimer);
			this.nextPagePrefetchTimer = undefined;
		}
		if (
			this.nextPagePrefetchIdleId &&
			typeof window !== 'undefined' &&
			typeof window.cancelIdleCallback === 'function'
		) {
			window.cancelIdleCallback(this.nextPagePrefetchIdleId);
		}
		this.nextPagePrefetchIdleId = 0;
	}

	private scheduleNextPagePrefetch(
		params: CatalogQueryParams,
		currentPage: number,
		hasNext: boolean,
		degraded: boolean
	): void {
		this.cancelNextPagePrefetch();
		if (typeof window === 'undefined' || !hasNext || degraded) return;
		const token = this.requestToken;
		const nextPage = currentPage + 1;

		const runPrefetch = () => {
			this.nextPagePrefetchIdleId = 0;
			if (token !== this.requestToken) return;
			void prefetchCatalogPage<TItem, TDto>({
				category: this.opts.category,
				feedMode: params.feedMode,
				page: nextPage,
				pageSize: this.pageSize,
				query: params.query,
				filterState: params.filterState,
				mapItem: this.opts.mapItem
			}).then((res) => {
				if (!res || token !== this.requestToken) return;
				if (this.opts.extractImageUrls && res.items.length > 0) {
					prewarmFdImages(this.opts.extractImageUrls(res.items), 8);
				}
			});
		};

		this.nextPagePrefetchTimer = setTimeout(() => {
			this.nextPagePrefetchTimer = undefined;
			if (token !== this.requestToken) return;
			if (typeof window.requestIdleCallback === 'function') {
				this.nextPagePrefetchIdleId = window.requestIdleCallback(runPrefetch, { timeout: 1800 });
			} else {
				runPrefetch();
			}
		}, 420);
	}

	private async fetchFirstPage(
		params: CatalogQueryParams,
		key: string,
		forceRefresh = false,
		backgroundPreload = false
	): Promise<void> {
		this.cancelNextPagePrefetch();
		const token = ++this.requestToken;
		this.lastRequestedKey = key;
		this.isLoading = true;
		this.isLoadingMore = false;

		const reduced = prefersReducedMotion();
		const skipTransitions = reduced || backgroundPreload || isInitialSplashBackdropOpaque();
		const hadVisibleContent = this.stage === 'content' && this.items.length > 0 && !this.errorMessage;
		const wasShowingSkeleton = this.stage === 'skeleton';

		this.errorMessage = null;

		const fetchOpts = {
			category: this.opts.category,
			feedMode: params.feedMode,
			page: 0,
			pageSize: this.pageSize,
			query: params.query,
			filterState: params.filterState,
			mapItem: this.opts.mapItem,
			forceRefresh
		};

		// 동기 RAM 캐시 히트 시 불필요한 310ms 스켈레톤 단계를 건너뛰어 즉각 전환 (SWR 지원)
		const cachedHit = !forceRefresh ? peekCatalogPageCached<TItem, TDto>(fetchOpts) : null;
		if (cachedHit) {
			if (hadVisibleContent && !reduced) {
				this.stage = 'exiting-content';
				await waitMs(CATALOG_TRANSITION_TIMING.contentExitMs);
				if (token !== this.requestToken) return;
			}

			const res = cachedHit.result;
			this.items = mergeUniqueItems([], res.items).merged;
			this.page = res.page;
			this.hasNext = res.hasNext;
			this.degraded = res.degraded;
			this.hasLoadedOnce = true;
			this.lastCompletedKey = key;
			this.isLoading = false;
			this.stage = 'content';
			this.contentRevision += 1;
			this.opts.onPageLoaded?.(res, true);
			this.reportInitialRendered();
			this.scheduleNextPagePrefetch(params, res.page, res.hasNext, res.degraded);
			scheduleSiblingCategoryWarmup(this.opts.category, params.feedMode);

			if (cachedHit.isStale) {
				void fetchCatalogPage<TItem, TDto>({ ...fetchOpts, forceRefresh: true })
					.then((fresh) => {
						if (token !== this.requestToken || this.page !== 0) return;
						this.items = mergeUniqueItems([], fresh.items).merged;
						this.hasNext = fresh.hasNext;
						this.degraded = fresh.degraded;
						this.opts.onPageLoaded?.(fresh, true);
					})
					.catch(() => {});
			}
			return;
		}

		// 네트워크 요청은 기존 콘텐츠 퇴장 애니메이션과 병렬로 즉시 시작
		const fetchPromise: Promise<
			{ ok: true; res: CatalogPageResult<TItem> } | { ok: false; err: unknown }
		> = fetchCatalogPage<TItem, TDto>(fetchOpts).then(
			(res) => ({ ok: true as const, res }),
			(err) => ({ ok: false as const, err })
		);

		let settled = false;
		void fetchPromise.finally(() => {
			settled = true;
		});

		// 1) 기존 아이템이 있으면 먼저 부드럽게 퇴장
		if (hadVisibleContent && !skipTransitions) {
			this.stage = 'exiting-content';
			await waitMs(CATALOG_TRANSITION_TIMING.contentExitMs);
			if (token !== this.requestToken) return;
		}

		// 2) 퇴장 후에도 아직 응답이 안 왔거나 초기 진입이면 스켈레톤 표시 (백그라운드 프리로드/불투명 스플래시 중 생략)
		let skeletonEnteredAt = 0;
		if (!settled && !skipTransitions) {
			this.stage = 'skeleton';
			skeletonEnteredAt = performance.now();
		} else if (wasShowingSkeleton) {
			skeletonEnteredAt = performance.now();
		}

		const outcome = await fetchPromise;
		if (token !== this.requestToken) return;

		// 3) 스켈레톤이 표시됐다면 최소 유지 시간 후 부드럽게 퇴장
		if (this.stage === 'skeleton' && !skipTransitions) {
			const elapsed = performance.now() - skeletonEnteredAt;
			const minHold = CATALOG_TRANSITION_TIMING.skeletonMinMs;
			if (elapsed < minHold) {
				await waitMs(minHold - elapsed);
				if (token !== this.requestToken) return;
			}
			this.stage = 'exiting-skeleton';
			await waitMs(CATALOG_TRANSITION_TIMING.skeletonExitMs);
			if (token !== this.requestToken) return;
		}

		// 4) 최종 결과 반영 및 새 콘텐츠 등장
		if (outcome.ok) {
			this.items = mergeUniqueItems([], outcome.res.items).merged;
			this.page = outcome.res.page;
			this.hasNext = outcome.res.hasNext;
			this.degraded = outcome.res.degraded;
			this.hasLoadedOnce = true;
			this.lastCompletedKey = key;
			this.opts.onPageLoaded?.(outcome.res, true);
			this.scheduleNextPagePrefetch(params, outcome.res.page, outcome.res.hasNext, outcome.res.degraded);
			scheduleSiblingCategoryWarmup(this.opts.category, params.feedMode);
		} else {
			this.errorMessage = resolveCatalogErrorMessage(outcome.err, this.opts.entityLabel);
			this.hasLoadedOnce = true;
			this.lastCompletedKey = '';
			this.lastRequestedKey = '';
		}

		this.isLoading = false;
		this.stage = 'content';
		this.contentRevision += 1;
		this.reportInitialRendered();
	}
}
