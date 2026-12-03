import {
	CATALOG_DEFAULT_PAGE_SIZE,
	CATALOG_TRANSITION_TIMING,
	resolveCatalogErrorMessage
} from '#lib/common/catalog/catalogFeed';
import { prewarmFdImages } from '#lib/common/design/fluid/FdImage.svelte';
import { prefersReducedMotion } from '#lib/common/type/spring';
import type { CatalogFeedViewModel } from '#lib/layout/4_category/_shared/design/CatalogFeedView.svelte';
import type { CatalogViewStage } from '#lib/layout/4_category/_shared/logic/catalogFeedController.svelte';
import {
	checkCatalogSearchAvailable,
	loadCatalogArtists,
	type ArtistItem
} from '../welcome';

const SEARCH_DEBOUNCE_MS = 320;

export interface ArtistInsertionEvent {
	token: number;
	originId: string;
	addedIds: string[];
}

function waitMs(ms: number): Promise<void> {
	if (ms <= 0) return Promise.resolve();
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function mergeUniqueArtists(
	existing: readonly ArtistItem[],
	incoming: readonly ArtistItem[]
): { merged: ArtistItem[]; addedCount: number } {
	const seen = new Set<string>();
	const merged: ArtistItem[] = [];

	for (const item of existing) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		merged.push(item);
	}

	let addedCount = 0;
	for (const item of incoming) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		merged.push(item);
		addedCount += 1;
	}

	return { merged, addedCount };
}

/**
 * 웰컴 온보딩 아티스트 피드 컨트롤러
 * - /artist 카테고리(CatalogFeedController)와 동일한 5단계 전환(퇴장 → 스켈레톤 → 등장),
 *   디바운스 서버 검색, 무한 스크롤 페이지네이션, 클릭 위치 유사 아티스트 삽입(FLIP 트리거),
 *   검색 중 선택·발견한 아티스트의 미검색 목록 유지를 전담합니다.
 */
export class WelcomeArtistFeedController implements CatalogFeedViewModel {
	items = $state<ArtistItem[]>([]);
	page = $state(0);
	hasNext = $state(false);
	isLoading = $state(false);
	isLoadingMore = $state(false);
	errorMessage = $state<string | null>(null);
	hasLoadedOnce = $state(false);
	stage = $state<CatalogViewStage>('idle');
	contentRevision = $state(0);

	searchQuery = $state('');
	debouncedQuery = $state('');

	/** 추천 API 장애지만 카탈로그 검색 API는 정상 작동하는 상태 (검색 안내 문구 노출용) */
	recommenderUnavailable = $state(false);

	/** 클릭한 아티스트 바로 옆에 유사 아티스트가 삽입되었을 때 FLIP 트리거용 이벤트 */
	lastInsertion = $state<ArtistInsertionEvent | null>(null);

	private readonly pageSize: number;
	private requestToken = 0;
	private insertionToken = 0;
	private lastCompletedQuery: string | null = null;
	private lastRequestedQuery: string | null = null;
	private debounceTimer: ReturnType<typeof setTimeout> | undefined;

	/** 검색 중 선택한 아티스트 + 그때 발견된 유사 아티스트 보존 버퍼 (검색 해제 시 미검색 목록에 병합) */
	private searchCarriedArtists: ArtistItem[] = [];

	constructor(pageSize = CATALOG_DEFAULT_PAGE_SIZE) {
		this.pageSize = pageSize;
	}

	get isSearching(): boolean {
		return this.debouncedQuery.trim().length > 0;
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

	get emptyTitle(): string {
		const q = this.debouncedQuery.trim();
		if (q) return `'${q}'에 대한 아티스트가 없습니다`;
		if (this.recommenderUnavailable) {
			return '현재 추천 서비스가 일시적으로 원활하지 않습니다.';
		}
		return '등록된 아티스트가 없습니다';
	}

	get emptyDescription(): string {
		const q = this.debouncedQuery.trim();
		if (q) return '검색어를 다시 확인하거나 다른 아티스트를 찾아보세요.';
		if (this.recommenderUnavailable) {
			return '이용에 불편을 드려 죄송합니다. 상단 검색창에서 좋아하시는 아티스트를 직접 검색해 선택해 주세요.';
		}
		return '잠시 후 다시 시도해 주세요.';
	}

	/** 초기 1페이지 로드 */
	loadInitial = async (): Promise<void> => {
		const normalized = this.debouncedQuery.trim();
		if (this.lastCompletedQuery === normalized || this.lastRequestedQuery === normalized) {
			return;
		}
		await this.fetchFirstPage(normalized);
	};

	/** 검색어 입력 시 디바운스 후 퇴장 -> 스켈레톤 -> 재등장 전환으로 1페이지 재조회 */
	setSearchQuery = (nextQuery: string): void => {
		this.searchQuery = nextQuery;
		clearTimeout(this.debounceTimer);

		const trimmed = nextQuery.trim();
		if (trimmed === this.debouncedQuery.trim() && this.hasLoadedOnce) {
			return;
		}

		this.debounceTimer = setTimeout(() => {
			this.debouncedQuery = nextQuery;
			const normalized = nextQuery.trim();
			if (normalized === this.lastCompletedQuery || normalized === this.lastRequestedQuery) {
				return;
			}
			void this.fetchFirstPage(normalized);
		}, SEARCH_DEBOUNCE_MS);
	};

	/** 오류 발생 시 현재 검색어 기준 1페이지 재시도 */
	retry = (): void => {
		this.lastCompletedQuery = null;
		this.lastRequestedQuery = null;
		void this.fetchFirstPage(this.debouncedQuery.trim());
	};

	/** 무한 스크롤 다음 페이지 로드 */
	loadMore = async (): Promise<void> => {
		if (!this.hasNext || this.isLoading || this.isLoadingMore || this.stage !== 'content') {
			return;
		}

		const token = this.requestToken;
		const nextPage = this.page + 1;
		const activeQuery = this.debouncedQuery.trim();
		this.isLoadingMore = true;

		try {
			const res = await loadCatalogArtists({
				page: nextPage,
				size: this.pageSize,
				q: activeQuery || undefined
			});
			if (token !== this.requestToken) return;

			const { merged, addedCount } = mergeUniqueArtists(this.items, res.items);
			this.items = merged;
			this.page = res.page;
			this.hasNext = addedCount > 0 && res.hasNext;
		} catch (err) {
			if (token !== this.requestToken) return;
			if (this.items.length === 0) {
				this.errorMessage = resolveCatalogErrorMessage(err, '아티스트');
			}
		} finally {
			if (token === this.requestToken) {
				this.isLoadingMore = false;
			}
		}
	};

	/** 검색 중 선택한 아티스트를 미검색 복귀 시 유지되도록 보존 버퍼에 기록 */
	recordSearchSelection = (artist: ArtistItem): void => {
		this.pushCarriedArtists([artist]);
	};

	/**
	 * 클릭한 아티스트 바로 옆(originIdx + 1)에 유사 아티스트를 중복 없이 삽입하고 FLIP 이벤트를 발행합니다.
	 * - 검색 상태에서 선택된 경우 보존 버퍼에도 함께 기록해 검색창을 지워도 미검색 목록에 자연스럽게 유지됩니다.
	 */
	insertSimilarArtistsAfter = (
		originArtist: ArtistItem,
		similar: readonly ArtistItem[],
		fromSearch: boolean
	): void => {
		if (fromSearch) {
			this.pushCarriedArtists([originArtist, ...similar]);
		}

		if (similar.length === 0) return;

		const existingIds = new Set(this.items.map((a) => a.id));
		const fresh = similar.filter((item) => !existingIds.has(item.id));
		if (fresh.length === 0) return;

		const originIdx = this.items.findIndex((a) => a.id === originArtist.id);
		const nextItems = [...this.items];
		if (originIdx >= 0) {
			nextItems.splice(originIdx + 1, 0, ...fresh);
		} else {
			nextItems.push(...fresh);
		}

		this.items = nextItems;
		this.lastInsertion = {
			token: ++this.insertionToken,
			originId: originArtist.id,
			addedIds: fresh.map((a) => a.id)
		};
	};

	dispose = (): void => {
		clearTimeout(this.debounceTimer);
		this.requestToken += 1;
	};

	private pushCarriedArtists(incoming: readonly ArtistItem[]): void {
		const { merged } = mergeUniqueArtists(this.searchCarriedArtists, incoming);
		this.searchCarriedArtists = merged;
	}

	private async fetchFirstPage(query: string): Promise<void> {
		const token = ++this.requestToken;
		this.lastRequestedQuery = query;
		this.isLoading = true;
		this.isLoadingMore = false;

		const reduced = prefersReducedMotion();
		const hadVisibleContent =
			this.stage === 'content' && this.items.length > 0 && !this.errorMessage;
		const wasShowingSkeleton = this.stage === 'skeleton';

		this.errorMessage = null;

		const fetchPromise = loadCatalogArtists({
			page: 0,
			size: this.pageSize,
			q: query || undefined
		}).then(
			(res) => ({ ok: true as const, res }),
			(err) => ({ ok: false as const, err })
		);

		let settled = false;
		void fetchPromise.finally(() => {
			settled = true;
		});

		// 1) 기존 목록이 있으면 부드럽게 퇴장
		if (hadVisibleContent && !reduced) {
			this.stage = 'exiting-content';
			await waitMs(CATALOG_TRANSITION_TIMING.contentExitMs);
			if (token !== this.requestToken) return;
		}

		// 2) 응답 대기 중이거나 초기 로드면 스켈레톤 표시
		let skeletonEnteredAt = 0;
		if (!settled || !hadVisibleContent) {
			this.stage = 'skeleton';
			skeletonEnteredAt = performance.now();
		} else if (wasShowingSkeleton) {
			skeletonEnteredAt = performance.now();
		}

		const outcome = await fetchPromise;
		if (token !== this.requestToken) return;

		// 3) 스켈레톤 최소 유지 시간 후 부드럽게 퇴장
		if (this.stage === 'skeleton' && !reduced) {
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

		// 4) 결과 반영 및 새 콘텐츠 등장
		if (outcome.ok) {
			this.recommenderUnavailable = false;
			// 검색어를 지우고 미검색 목록으로 돌아올 때 검색 중 선택·발견된 아티스트들을 상단에 자연스럽게 병합 유지
			const baseItems = !query && this.searchCarriedArtists.length > 0
				? this.searchCarriedArtists
				: [];
			const { merged } = mergeUniqueArtists(baseItems, outcome.res.items);

			this.items = merged;
			this.page = outcome.res.page;
			this.hasNext = outcome.res.hasNext;
			this.hasLoadedOnce = true;
			this.lastCompletedQuery = query;

			if (merged.length > 0) {
				prewarmFdImages(
					merged.map((a) => a.image),
					8
				);
			}
		} else if (!query) {
			// 추천 API 실패 시 기존 검색 API 가용 여부 테스트
			const searchAlive = await checkCatalogSearchAvailable();
			if (token !== this.requestToken) return;

			if (searchAlive) {
				this.recommenderUnavailable = true;
				this.errorMessage = null;
				this.items = [...this.searchCarriedArtists];
				this.page = 0;
				this.hasNext = false;
				this.hasLoadedOnce = true;
				this.lastCompletedQuery = query;
			} else {
				this.recommenderUnavailable = false;
				this.errorMessage = resolveCatalogErrorMessage(outcome.err, '아티스트');
				this.hasLoadedOnce = true;
				this.lastCompletedQuery = null;
				this.lastRequestedQuery = null;
			}
		} else {
			this.recommenderUnavailable = false;
			this.errorMessage = resolveCatalogErrorMessage(outcome.err, '아티스트');
			this.hasLoadedOnce = true;
			this.lastCompletedQuery = null;
			this.lastRequestedQuery = null;
		}

		this.isLoading = false;
		this.stage = 'content';
		this.contentRevision += 1;
	}
}
