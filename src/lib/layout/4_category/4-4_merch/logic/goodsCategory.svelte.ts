import { SvelteSet } from 'svelte/reactivity';
import { goto } from '$app/navigation';
import { auth } from '#lib/auth/auth.svelte';
import {
	mapGoodsItem,
	resolveGoodsImageUrl,
	type CatalogGoods,
	type GoodsItemDto
} from '#lib/common/catalog/goods';
import { countActiveFilters } from '#lib/common/type/filterOptions';
import { catalogFeed, isCatalogCategoryReady, toast } from '#lib/common/logic';
import { trackFeedItemClick } from '#lib/common/logic/analytics';
import { prewarmFdImages } from '#lib/common/design/fluid/FdImage.svelte';
import { CATALOG_API } from '#lib/config/endpoints';
import { CatalogFeedController } from '../../_shared/logic/catalogFeedController.svelte';
import { fetchDetailWithPrefetch } from '../../_shared/logic/detailPrefetch';
import { addOptionToCart } from '../../_shared/logic/productCart';
import { goodsDetailState } from './goodsDetailState.svelte';

interface QuickCartOptionDto {
	id: number;
	name?: string | null;
	size?: string | null;
	soldOut: boolean;
}

interface QuickCartProductDto {
	id: number;
	options?: QuickCartOptionDto[] | null;
}

export interface GoodsSelectPayload {
	goods: CatalogGoods;
}

/**
 * 4-4_merch(굿즈) 카테고리 전용 컨트롤러
 * - 굿즈 목록 페이지네이션(CatalogFeedController), 캐시 동기화, 상세 진입 이동,
 *   카드 빠른 장바구니 담기를 전담합니다.
 */
export class GoodsCategoryController {
	readonly feed: CatalogFeedController<CatalogGoods, GoodsItemDto>;
	private addingCartIds = new SvelteSet<number>();

	constructor() {
		this.feed = new CatalogFeedController<CatalogGoods, GoodsItemDto>({
			category: 'goods',
			entityLabel: '굿즈',
			mapItem: mapGoodsItem,
			extractImageUrls: (items) => items.map(resolveGoodsImageUrl),
			onPageLoaded: (res, isFirstPage) => {
				goodsDetailState.cacheGoodsList(res.items);
				if (!res.degraded && res.items.length > 0) {
					prewarmFdImages(res.items.map(resolveGoodsImageUrl), isFirstPage ? 8 : 6);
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
				? '조건에 맞는 팔로우 아티스트의 굿즈가 없습니다'
				: '팔로우한 아티스트의 굿즈가 없습니다';
		}
		if (query) return `'${query}'에 대한 굿즈가 없습니다`;
		if (hasFilters) return '선택한 조건에 맞는 굿즈가 없습니다';
		return '등록된 굿즈가 없습니다';
	}

	get emptyDescription(): string {
		const mode = catalogFeed.resolvedFeedMode;
		const query = catalogFeed.debouncedQuery.trim();

		if (query || this.hasActiveFilters) {
			return '검색어 또는 필터 조건을 다시 확인해 보세요.';
		}
		if (mode === 'follow') {
			return '관심 있는 아티스트를 팔로우하면 공식 굿즈를 이곳에서 모아볼 수 있습니다.';
		}
		return '새로운 공식 굿즈가 등록되면 이곳에서 만나보실 수 있습니다.';
	}

	private get hasActiveFilters(): boolean {
		return (
			countActiveFilters({
				genres: [],
				regions: [],
				statuses: [],
				concertTypes: [],
				forms: catalogFeed.filterState.forms,
				priceRange: catalogFeed.filterState.priceRange,
				excludeSoldOut: catalogFeed.filterState.excludeSoldOut,
				sort: ''
			}) > 0
		);
	}

	/** 상위 섹션 활성 상태 및 검색/필터/피드 파라미터 동기화 */
	sync = (active: boolean): void => {
		const canSync = active && isCatalogCategoryReady('goods', true);
		this.feed.sync(canSync, {
			feedMode: catalogFeed.resolvedFeedMode,
			query: catalogFeed.debouncedQuery,
			filterState: catalogFeed.filterState,
			refreshTick: catalogFeed.refreshTick
		});
	};

	/** 굿즈 카드 선택 시 캐시 저장 후 상세 라우트 이동 */
	selectGoods = (payload: GoodsSelectPayload): void => {
		const idx = this.feed.items.findIndex((g) => g.id === payload.goods.id);
		trackFeedItemClick('GOODS', payload.goods.id, {
			feedMode: catalogFeed.resolvedFeedMode,
			query: catalogFeed.debouncedQuery,
			rank: idx >= 0 ? idx + 1 : 1
		});
		goodsDetailState.cacheGoods(payload.goods);
		void goto(`/goods/${payload.goods.id}`, { reset: false });
	};

	isAddingToCart = (goodsId: number): boolean => {
		return this.addingCartIds.has(goodsId);
	};

	private addedCartIds = new SvelteSet<number>();
	private addedCartTimers = new Map<number, ReturnType<typeof setTimeout>>();
	private static readonly ADDED_FEEDBACK_MS = 2000;
	private static readonly MIN_LOADING_MS = 340;

	isAddedToCart = (goodsId: number): boolean => {
		return this.addedCartIds.has(goodsId);
	};

	/** 목록 카드에서 첫 번째 구매 가능 옵션으로 즉시 장바구니 담기 */
	quickAddToCart = async (goods: CatalogGoods): Promise<void> => {
		if (goods.badge === '품절' || this.addingCartIds.has(goods.id) || this.addedCartIds.has(goods.id)) {
			return;
		}

		if (!auth.isLoggedIn) {
			toast.info('로그인 후 장바구니에 담을 수 있습니다.');
			return;
		}

		this.addingCartIds.add(goods.id);
		const startedAt = performance.now();
		let succeeded = false;
		try {
			const dto = await fetchDetailWithPrefetch<QuickCartProductDto>(
				CATALOG_API.product(goods.id)
			);
			const opts = Array.isArray(dto?.options) ? dto.options : [];
			const firstAvail = opts.find((o) => !o.soldOut);

			if (!firstAvail) {
				toast.info('현재 구매 가능한 옵션이 없습니다.');
				return;
			}

			await addOptionToCart(firstAvail.id, 1);
			succeeded = true;

			const elapsed = performance.now() - startedAt;
			if (elapsed < GoodsCategoryController.MIN_LOADING_MS) {
				await new Promise((r) => setTimeout(r, GoodsCategoryController.MIN_LOADING_MS - elapsed));
			}
		} catch (err) {
			console.error('Quick add goods to cart failed:', err);
			toast.error('장바구니에 담지 못했습니다. 잠시 후 다시 시도해 주세요.');
		} finally {
			this.addingCartIds.delete(goods.id);

			if (succeeded) {
				const prevTimer = this.addedCartTimers.get(goods.id);
				if (prevTimer) clearTimeout(prevTimer);
				this.addedCartIds.add(goods.id);
				const timer = setTimeout(() => {
					this.addedCartTimers.delete(goods.id);
					this.addedCartIds.delete(goods.id);
				}, GoodsCategoryController.ADDED_FEEDBACK_MS);
				this.addedCartTimers.set(goods.id, timer);
			}
		}
	};
}
