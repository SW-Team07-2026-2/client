import { api, auth } from '#lib/auth/auth.svelte';
import type { CatalogArtist } from '#lib/common/catalog/artists';
import type { CatalogGoods } from '#lib/common/catalog/goods';
import { toast } from '#lib/common/logic/toast.svelte';
import { CATALOG_API, MEMBER_API } from '#lib/config/endpoints';
import { artistDetailState } from '../../4-1_artist/logic/artistDetailState.svelte';
import { addOptionToCart } from './productCart';

interface QuickCartProductDto {
	options?: Array<{ id: number; soldOut?: boolean }> | null;
}

/**
 * 상세 페이지 하단 굿즈 레일용 빠른 장바구니 담기 공용 컨트롤러
 * - 목록(GoodsCategoryController)과 동일한 API·로딩/완료 피드백을 재사용합니다.
 */
export class RelatedGoodsCartController {
	private addingMap = $state<Record<number, boolean>>({});
	private addedMap = $state<Record<number, boolean>>({});
	private addedTimers = new Map<number, ReturnType<typeof setTimeout>>();

	private static readonly MIN_LOADING_MS = 340;
	private static readonly ADDED_FEEDBACK_MS = 2000;

	isAdding = (goodsId: number): boolean => Boolean(this.addingMap[goodsId]);
	isAdded = (goodsId: number): boolean => Boolean(this.addedMap[goodsId]);

	quickAddToCart = async (goods: CatalogGoods): Promise<void> => {
		if (goods.badge === '품절' || this.addingMap[goods.id] || this.addedMap[goods.id]) {
			return;
		}

		if (!auth.isLoggedIn) {
			toast.info('로그인 후 장바구니에 담을 수 있습니다.');
			return;
		}

		this.addingMap = { ...this.addingMap, [goods.id]: true };
		const startedAt = performance.now();
		let succeeded = false;

		try {
			const dto = await api<QuickCartProductDto>(CATALOG_API.product(goods.id));
			const opts = Array.isArray(dto?.options) ? dto.options : [];
			const firstAvail = opts.find((o) => !o.soldOut);

			if (!firstAvail) {
				toast.info('현재 구매 가능한 옵션이 없습니다.');
				return;
			}

			await addOptionToCart(firstAvail.id, 1);
			succeeded = true;

			const elapsed = performance.now() - startedAt;
			if (elapsed < RelatedGoodsCartController.MIN_LOADING_MS) {
				await new Promise((r) =>
					setTimeout(r, RelatedGoodsCartController.MIN_LOADING_MS - elapsed)
				);
			}
		} catch (err) {
			console.error('Related goods quick add to cart failed:', err);
			toast.error('장바구니에 담지 못했습니다. 잠시 후 다시 시도해 주세요.');
		} finally {
			const next = { ...this.addingMap };
			delete next[goods.id];
			this.addingMap = next;

			if (succeeded) {
				const prevTimer = this.addedTimers.get(goods.id);
				if (prevTimer) clearTimeout(prevTimer);
				this.addedMap = { ...this.addedMap, [goods.id]: true };
				const timer = setTimeout(() => {
					this.addedTimers.delete(goods.id);
					const cleared = { ...this.addedMap };
					delete cleared[goods.id];
					this.addedMap = cleared;
				}, RelatedGoodsCartController.ADDED_FEEDBACK_MS);
				this.addedTimers.set(goods.id, timer);
			}
		}
	};
}

/**
 * 상세 페이지 하단 아티스트 레일용 팔로우 토글 공용 컨트롤러
 * - artistDetailState 전역 캐시와 양방향 동기화되어 목록·상세·레일 간 팔로우 상태가 일치합니다.
 */
export class RelatedArtistFollowController {
	private pendingMap = $state<Record<number, boolean>>({});
	private localFollowed = $state<Record<number, boolean>>({});

	private static readonly MIN_LOADING_MS = 340;

	isFollowing = (artistId: number): boolean => {
		return artistDetailState.getFollowing(artistId) ?? Boolean(this.localFollowed[artistId]);
	};

	isFollowPending = (artistId: number): boolean => Boolean(this.pendingMap[artistId]);

	toggleFollow = async (artist: CatalogArtist, nextFollowing: boolean): Promise<void> => {
		if (this.pendingMap[artist.id]) return;

		if (!auth.isLoggedIn) {
			toast.info('로그인 후 아티스트를 팔로우할 수 있습니다.');
			return;
		}

		const prev = this.isFollowing(artist.id);
		this.pendingMap = { ...this.pendingMap, [artist.id]: true };
		this.localFollowed = { ...this.localFollowed, [artist.id]: nextFollowing };
		artistDetailState.setFollowing(artist.id, nextFollowing);

		const startedAt = performance.now();
		try {
			if (nextFollowing) {
				await api<{ artistId: number; following: boolean }>(MEMBER_API.follow(artist.id), {
					method: 'POST'
				});
			} else {
				await api<void>(MEMBER_API.follow(artist.id), {
					method: 'DELETE'
				});
			}
			const elapsed = performance.now() - startedAt;
			if (elapsed < RelatedArtistFollowController.MIN_LOADING_MS) {
				await new Promise((r) =>
					setTimeout(r, RelatedArtistFollowController.MIN_LOADING_MS - elapsed)
				);
			}
		} catch (err) {
			console.error('Related artist follow toggle failed:', err);
			this.localFollowed = { ...this.localFollowed, [artist.id]: prev };
			artistDetailState.setFollowing(artist.id, prev);
			toast.error('팔로우 상태를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.');
		} finally {
			const next = { ...this.pendingMap };
			delete next[artist.id];
			this.pendingMap = next;
		}
	};
}
