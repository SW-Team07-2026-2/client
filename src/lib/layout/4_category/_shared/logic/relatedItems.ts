import { goto } from '$app/navigation';
import { api } from '#lib/auth/auth.svelte';
import {
	CATALOG_API,
	CONCERT_API,
	RECOMMENDER_API,
	type RecommenderTargetType
} from '#lib/config/endpoints';
import { track } from '#lib/common/logic/analytics';
import {
	mapPhysicalItem,
	resolveAlbumCoverUrl,
	resolveAlbumMediaKind,
	type CatalogAlbum,
	type PhysicalItemDto
} from '#lib/common/catalog/albums';
import { mapArtistItem, type ArtistItemDto, type CatalogArtist } from '#lib/common/catalog/artists';
import { CATALOG_ENDPOINTS, type CatalogCategoryKey } from '#lib/common/catalog/catalogFeed';
import {
	mapConcertSummary,
	type CatalogConcert,
	type ConcertSummaryDto
} from '#lib/common/catalog/concerts';
import { mapGoodsItem, type CatalogGoods, type GoodsItemDto } from '#lib/common/catalog/goods';
import { navigateDetailToDetail } from '#lib/common/logic/detailNavigation';
import { buildCategoryListUrl } from '#lib/layout/3_content_section/logic/contentSection.svelte';
import type { ArtistSelectPayload } from '../../4-1_artist/logic/artistCategory.svelte';
import { artistDetailState } from '../../4-1_artist/logic/artistDetailState.svelte';
import type { ConcertSelectPayload } from '../../4-2_concert/logic/concertCategory.svelte';
import { concertDetailState } from '../../4-2_concert/logic/concertDetailState.svelte';
import type {
	AlbumCardGroup,
	AlbumFormatPrice,
	AlbumSelectPayload
} from '../../4-3_album/logic/albumCategory.svelte';
import { albumDetailState, type AlbumMediaItem } from '../../4-3_album/logic/albumDetailState.svelte';
import type { GoodsSelectPayload } from '../../4-4_merch/logic/goodsCategory.svelte';
import { goodsDetailState } from '../../4-4_merch/logic/goodsDetailState.svelte';

interface PageItemsResponse<T> {
	items?: T[] | null;
	hasNext?: boolean | null;
	totalElements?: number | null;
}

export interface RelatedRailResult<T> {
	items: T[];
	hasMore: boolean;
}

const FORMAT_ORDER: Record<string, number> = {
	LP: 0,
	CD: 1,
	카세트: 2
};

function toMediaItem(album: CatalogAlbum): AlbumMediaItem {
	return {
		id: album.id,
		kind: resolveAlbumMediaKind(album),
		formatLabel: album.format || album.rawFormat || '',
		imageUrl: album.mediaImageUrl?.trim() ?? '',
		price: album.price ?? null,
		soldOut: album.stockStatus === '품절',
		label: album.title || album.format || undefined
	};
}

/** 피지컬 음반 배열을 4-3_album과 동일한 AlbumCardGroup 목록으로 그룹화 */
export async function buildAlbumCardGroups(
	albums: readonly CatalogAlbum[],
	excludeAlbumId?: number | null
): Promise<AlbumCardGroup[]> {
	if (albums.length === 0) return [];

	const albumIds = Array.from(
		new Set(
			albums
				.map((a) => a.albumId)
				.filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
		)
	);
	if (albumIds.length > 0) {
		await albumDetailState.ensureAlbumCovers(albumIds);
	}

	const groupMap = new Map<string, CatalogAlbum[]>();
	const order: string[] = [];

	for (const album of albums) {
		if (
			excludeAlbumId != null &&
			(album.albumId === excludeAlbumId || album.id === excludeAlbumId)
		) {
			continue;
		}
		const key =
			typeof album.albumId === 'number' && Number.isFinite(album.albumId)
				? `album:${album.albumId}`
				: `item:${album.id}`;
		const bucket = groupMap.get(key);
		if (bucket) {
			bucket.push(album);
		} else {
			groupMap.set(key, [album]);
			order.push(key);
		}
	}

	const result: AlbumCardGroup[] = [];
	for (const key of order) {
		const list = groupMap.get(key);
		if (!list || list.length === 0) continue;

		const primary = list[0];
		const albumId = primary.albumId ?? null;
		const cachedCover = albumId !== null ? albumDetailState.getAlbumMeta(albumId)?.coverUrl : null;
		const frontCoverUrl = cachedCover || resolveAlbumCoverUrl(primary);

		const mediaItems = list.map(toMediaItem);
		const priceByFormat = new Map<string, AlbumFormatPrice>();

		for (const item of list) {
			const fmt = item.format || item.rawFormat || 'LP';
			const soldOut = item.stockStatus === '품절';
			const existing = priceByFormat.get(fmt);
			if (!existing) {
				priceByFormat.set(fmt, {
					format: fmt,
					minPrice: item.price ?? null,
					soldOut
				});
			} else {
				const nextSoldOut = existing.soldOut && soldOut;
				const nextPrice =
					item.price !== null && item.price !== undefined
						? existing.minPrice !== null
							? Math.min(existing.minPrice, item.price)
							: item.price
						: existing.minPrice;
				priceByFormat.set(fmt, { format: fmt, minPrice: nextPrice, soldOut: nextSoldOut });
			}
		}

		const formatPrices = Array.from(priceByFormat.values()).sort(
			(a, b) => (FORMAT_ORDER[a.format] ?? 99) - (FORMAT_ORDER[b.format] ?? 99)
		);

		result.push({
			key,
			routeId: primary.id,
			albumId,
			title: primary.albumTitle?.trim() || primary.title,
			artistName: primary.artistName,
			frontCoverUrl,
			mediaItems,
			formatPrices,
			isSoldOut: list.every((it) => it.stockStatus === '품절'),
			primaryItem: primary
		});
	}

	return result;
}

/* ── 1) 아티스트 소속 아이템 조회 (실제 API 연동 · 최대 10개 + 10개 초과 여부) ── */

export const RELATED_RAIL_LIMIT = 10;

export async function fetchArtistConcerts(
	artistId: number,
	size = RELATED_RAIL_LIMIT
): Promise<RelatedRailResult<CatalogConcert>> {
	try {
		const res = await api<PageItemsResponse<ConcertSummaryDto>>(
			`${CONCERT_API.list}?artistId=${artistId}&size=${size + 1}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		const owned = items
			.filter((c) => !c.artists?.length || c.artists.some((a) => a.id === artistId))
			.map(mapConcertSummary);
		return {
			items: owned.slice(0, size),
			hasMore: owned.length > size || Boolean(res?.hasNext)
		};
	} catch (err) {
		console.error(`Failed to fetch concerts for artist #${artistId}:`, err);
		return { items: [], hasMore: false };
	}
}

/**
 * 아티스트 상세(GET /api/catalog/artists/{id}) 응답의 physicalAlbums/lps에서
 * 해당 아티스트의 음반만 추려 AlbumCardGroup(최대 10개)과 10개 초과 여부를 반환한다.
 * (검색 API /api/catalog/search/physical-albums는 artistId 필터를 지원하지 않음)
 */
export async function fetchArtistAlbums(
	artistId: number,
	artistPhysicalAlbums?: readonly CatalogAlbum[],
	size = RELATED_RAIL_LIMIT
): Promise<RelatedRailResult<AlbumCardGroup>> {
	const source = artistPhysicalAlbums ?? [];
	if (source.length === 0) return { items: [], hasMore: false };
	try {
		const owned = source.filter((a) => a.artistId == null || a.artistId === artistId);
		const groups = await buildAlbumCardGroups(owned);
		return {
			items: groups.slice(0, size),
			hasMore: groups.length > size
		};
	} catch (err) {
		console.error(`Failed to build albums for artist #${artistId}:`, err);
		return { items: [], hasMore: false };
	}
}

export async function fetchArtistGoods(
	artistId: number,
	fallbackGoods?: readonly CatalogGoods[],
	size = RELATED_RAIL_LIMIT
): Promise<RelatedRailResult<CatalogGoods>> {
	try {
		const res = await api<PageItemsResponse<GoodsItemDto>>(
			`${CATALOG_API.goods}?artistId=${artistId}&size=${size + 1}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		const list = items.length > 0 ? items.map(mapGoodsItem) : [...(fallbackGoods ?? [])];
		const owned = list.filter((g) => g.artistId == null || g.artistId === artistId);
		return {
			items: owned.slice(0, size),
			hasMore: owned.length > size || Boolean(res?.hasNext)
		};
	} catch (err) {
		console.error(`Failed to fetch goods for artist #${artistId}:`, err);
		const owned = (fallbackGoods ?? []).filter(
			(g) => g.artistId == null || g.artistId === artistId
		);
		return {
			items: owned.slice(0, size),
			hasMore: owned.length > size
		};
	}
}

/* ── 2) 비슷한 추천 아이템 조회 (AI 추천 /api/recommender/similar 우선 + 기본 목록 폴백) ── */

interface SimilarEnvelope<T> {
	data?: T;
}

async function fetchSimilarFromRecommender<T>(
	targetType: RecommenderTargetType,
	itemId: number,
	size: number
): Promise<T[] | null> {
	try {
		const res = await api<PageItemsResponse<SimilarEnvelope<T> | T>>(
			`${RECOMMENDER_API.similar(targetType, itemId)}?size=${Math.min(30, Math.max(1, size))}`
		);
		const raw = Array.isArray(res?.items) ? res.items : [];
		const unwrapped = raw
			.map((entry) => {
				if (entry && typeof entry === 'object' && 'data' in entry && entry.data !== undefined) {
					return entry.data as T;
				}
				return entry as T;
			})
			.filter((item): item is T => item !== null && item !== undefined);
		return unwrapped.length > 0 ? unwrapped : null;
	} catch {
		return null;
	}
}

export async function fetchSimilarArtists(
	excludeArtistId: number,
	size = RELATED_RAIL_LIMIT
): Promise<CatalogArtist[]> {
	try {
		const recItems = await fetchSimilarFromRecommender<ArtistItemDto>(
			'ARTIST',
			excludeArtistId,
			size + 2
		);
		if (recItems) {
			return recItems
				.map(mapArtistItem)
				.filter((a) => a.id !== excludeArtistId)
				.slice(0, size);
		}
		const res = await api<PageItemsResponse<ArtistItemDto>>(
			`${CATALOG_ENDPOINTS.artist.search}?size=${size + 2}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		return items
			.map(mapArtistItem)
			.filter((a) => a.id !== excludeArtistId)
			.slice(0, size);
	} catch (err) {
		console.error('Failed to fetch similar artists:', err);
		return [];
	}
}

export async function fetchSimilarConcerts(
	excludeConcertId: number,
	size = RELATED_RAIL_LIMIT
): Promise<CatalogConcert[]> {
	try {
		const recItems = await fetchSimilarFromRecommender<ConcertSummaryDto>(
			'CONCERT',
			excludeConcertId,
			size + 2
		);
		if (recItems) {
			return recItems
				.map(mapConcertSummary)
				.filter((c) => c.id !== excludeConcertId)
				.slice(0, size);
		}
		const res = await api<PageItemsResponse<ConcertSummaryDto>>(
			`${CATALOG_ENDPOINTS.concert.search}?size=${size + 2}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		return items
			.map(mapConcertSummary)
			.filter((c) => c.id !== excludeConcertId)
			.slice(0, size);
	} catch (err) {
		console.error('Failed to fetch similar concerts:', err);
		return [];
	}
}

export async function fetchSimilarAlbums(
	excludeAlbumId: number,
	size = RELATED_RAIL_LIMIT
): Promise<AlbumCardGroup[]> {
	try {
		const recItems = await fetchSimilarFromRecommender<PhysicalItemDto>(
			'PHYSICAL_ALBUM',
			excludeAlbumId,
			size + 8
		);
		if (recItems) {
			const groups = await buildAlbumCardGroups(recItems.map(mapPhysicalItem), excludeAlbumId);
			if (groups.length > 0) return groups.slice(0, size);
		}
		const res = await api<PageItemsResponse<PhysicalItemDto>>(
			`${CATALOG_ENDPOINTS.album.search}?size=${size + 8}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		const groups = await buildAlbumCardGroups(items.map(mapPhysicalItem), excludeAlbumId);
		return groups.slice(0, size);
	} catch (err) {
		console.error('Failed to fetch similar albums:', err);
		return [];
	}
}

export async function fetchSimilarGoods(
	excludeGoodsId: number,
	size = RELATED_RAIL_LIMIT
): Promise<CatalogGoods[]> {
	try {
		const recItems = await fetchSimilarFromRecommender<GoodsItemDto>(
			'GOODS',
			excludeGoodsId,
			size + 2
		);
		if (recItems) {
			return recItems
				.map(mapGoodsItem)
				.filter((g) => g.id !== excludeGoodsId)
				.slice(0, size);
		}
		const res = await api<PageItemsResponse<GoodsItemDto>>(
			`${CATALOG_ENDPOINTS.goods.search}?size=${size + 2}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		return items
			.map(mapGoodsItem)
			.filter((g) => g.id !== excludeGoodsId)
			.slice(0, size);
	} catch (err) {
		console.error('Failed to fetch similar goods:', err);
		return [];
	}
}

/* ── 3) 상세 내 추천 아이템 클릭 시 캐시 저장 + 추천 클릭 메트릭 + 상세 이동 공용 핸들러 ── */

export function openRelatedArtist(payload: ArtistSelectPayload): void {
	track('RECOMMEND_CLICK', 'ARTIST', payload.artist.id, 1, { source: 'similar_rail' });
	artistDetailState.cacheArtist(payload.artist, payload.waveColor);
	navigateDetailToDetail(`/artist/${payload.artist.id}`);
}

export function openRelatedConcert(payload: ConcertSelectPayload): void {
	track('RECOMMEND_CLICK', 'CONCERT', payload.concert.id, 1, { source: 'similar_rail' });
	concertDetailState.cacheConcert(payload.concert);
	navigateDetailToDetail(`/concert/${payload.concert.id}`);
}

export function openRelatedAlbum(payload: AlbumSelectPayload): void {
	const { group } = payload;
	track('RECOMMEND_CLICK', 'PHYSICAL_ALBUM', group.routeId, 1, { source: 'similar_rail' });
	albumDetailState.cacheAlbum({
		...group.primaryItem,
		title: group.title,
		coverUrl: group.frontCoverUrl || group.primaryItem.coverUrl
	});
	navigateDetailToDetail(`/album/${group.routeId}`);
}

export function openRelatedGoods(payload: GoodsSelectPayload): void {
	track('RECOMMEND_CLICK', 'GOODS', payload.goods.id, 1, { source: 'similar_rail' });
	goodsDetailState.cacheGoods(payload.goods);
	navigateDetailToDetail(`/goods/${payload.goods.id}`);
}

/**
 * 레일 "더 보기" 클릭 시 대상 카테고리 목록으로 이동하며
 * 검색어(q)에 아티스트명을 채우고 피드 모드를 전체(mode=all)로 전환한다.
 */
export function openCategorySearchMore(category: CatalogCategoryKey, query: string): void {
	const targetUrl = buildCategoryListUrl(`/${category}`, {
		q: query,
		mode: 'all'
	});
	void goto(targetUrl, { reset: false });
}
