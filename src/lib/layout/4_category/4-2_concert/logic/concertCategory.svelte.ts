import { goto } from '$app/navigation';
import {
	mapConcertSummary,
	type CatalogConcert,
	type ConcertSummaryDto
} from '#lib/common/catalog/concerts';
import { countActiveFilters } from '#lib/common/type/filterOptions';
import { catalogFeed, isCatalogCategoryReady } from '#lib/common/logic';
import { trackFeedItemClick } from '#lib/common/logic/analytics';
import { prewarmFdImages } from '#lib/common/design/fluid/FdImage.svelte';
import { CatalogFeedController } from '../../_shared/logic/catalogFeedController.svelte';
import { concertDetailState } from './concertDetailState.svelte';

export interface ConcertSelectPayload {
	concert: CatalogConcert;
}

/**
 * 4-2_concert(공연) 카테고리 전용 컨트롤러
 * - 공연 목록 피드(CatalogFeedController) 및 상세 이동 전담
 */
export class ConcertCategoryController {
	readonly feed: CatalogFeedController<CatalogConcert, ConcertSummaryDto>;

	constructor() {
		this.feed = new CatalogFeedController<CatalogConcert, ConcertSummaryDto>({
			category: 'concert',
			entityLabel: '공연',
			mapItem: mapConcertSummary,
			extractImageUrls: (items) => items.map((c) => c.posterUrl),
			onPageLoaded: (res, isFirstPage) => {
				concertDetailState.cacheConcertList(res.items);
				if (!res.degraded && res.items.length > 0) {
					prewarmFdImages(
						res.items.map((c) => c.posterUrl),
						isFirstPage ? 8 : 6
					);
				}
			}
		});
	}

	get emptyTitle(): string {
		const mode = catalogFeed.resolvedFeedMode;
		const query = catalogFeed.debouncedQuery.trim();
		const hasFilters = this.hasActiveFilters;

		if (mode === 'follow') {
			return query || hasFilters
				? '조건에 맞는 팔로우 아티스트의 공연이 없습니다'
				: '팔로우한 아티스트의 예정된 공연이 없습니다';
		}
		if (query) return `'${query}'에 대한 공연이 없습니다`;
		if (hasFilters) return '선택한 조건에 맞는 공연이 없습니다';
		return '등록된 공연이 없습니다';
	}

	get emptyDescription(): string {
		const mode = catalogFeed.resolvedFeedMode;
		const query = catalogFeed.debouncedQuery.trim();

		if (query || this.hasActiveFilters) {
			return '검색어 또는 기간·지역·장르·예매 상태 필터를 다시 확인해 보세요.';
		}
		if (mode === 'follow') {
			return '관심 있는 아티스트를 팔로우하면 공연 일정을 이곳에서 모아볼 수 있습니다.';
		}
		return '새로운 인디 공연 일정이 등록되면 이곳에서 확인하실 수 있습니다.';
	}

	private get hasActiveFilters(): boolean {
		return (
			countActiveFilters({
				genres: catalogFeed.filterState.genres,
				regions: catalogFeed.filterState.regions,
				statuses: catalogFeed.filterState.statuses,
				concertTypes: catalogFeed.filterState.concertTypes,
				forms: [],
				priceRange: null,
				dateRange: catalogFeed.filterState.dateRange,
				excludeSoldOut: false,
				sort: ''
			}) > 0
		);
	}

	/** 상위 섹션 활성 상태 및 검색/필터/피드 파라미터 동기화 */
	sync = (active: boolean): void => {
		const canSync = active && isCatalogCategoryReady('concert', true);
		this.feed.sync(canSync, {
			feedMode: catalogFeed.resolvedFeedMode,
			query: catalogFeed.debouncedQuery,
			filterState: catalogFeed.filterState,
			refreshTick: catalogFeed.refreshTick
		});
	};

	selectConcert = (payload: ConcertSelectPayload): void => {
		const idx = this.feed.items.findIndex((c) => c.id === payload.concert.id);
		trackFeedItemClick('CONCERT', payload.concert.id, {
			feedMode: catalogFeed.resolvedFeedMode,
			query: catalogFeed.debouncedQuery,
			rank: idx >= 0 ? idx + 1 : 1
		});
		concertDetailState.cacheConcert(payload.concert);
		void goto(`/concert/${payload.concert.id}`, { reset: false });
	};
}
