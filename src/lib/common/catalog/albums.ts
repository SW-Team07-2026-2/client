import { ALBUM_FORM_OPTIONS } from '#lib/common/type/filterOptions';
import { formatWon, formatWonRange } from '#lib/common/utils/format';

export type AlbumFormat = 'LP' | '한정판 LP' | 'CD' | '카세트' | 'KIT' | 'USB' | string;
export type AlbumFormatCode = 'LP' | 'CD' | 'CASSETTE' | string;
export type AlbumStockStatus = '판매중' | '한정수량' | '품절';

export interface EmbeddedAlbumMetaDto {
	title?: string | null;
	type?: string | null;
	thumbnailUrl?: string | null;
	physicalAlbums?: PhysicalItemDto[] | null;
}

/** v3-3 앨범 단위 검색/팔로우 응답 항목 (GET /api/catalog/search/albums, /api/catalog/following/albums) */
export interface AlbumSearchItemDto {
	id: number;
	artistId?: number | null;
	artistName?: string | null;
	title: string;
	type?: string | null;
	genres?: string[] | null;
	releasedAt?: string | null;
	thumbnailUrl?: string | null;
	physicalAlbums?: PhysicalItemDto[] | null;
}

export interface PhysicalItemDto {
	id: number;
	albumId?: number | null;
	albumTitle?: string | null;
	artistId?: number | null;
	artistName?: string | null;
	format?: string | null;
	name?: string | null;
	releasedAt?: string | null;
	thumbnailUrl?: string | null;
	mediaImageUrl?: string | null;
	minPrice?: number | null;
	soldOut?: boolean | null;
	isDigitalOnly?: boolean | null;
	albumMeta?: EmbeddedAlbumMetaDto | null;
}

export interface CatalogAlbum {
	id: number;
	albumId?: number | null;
	albumTitle?: string | null;
	artistId?: number | null;
	title: string;
	artistName: string;
	genre?: string | null;
	releaseYear?: number | null;
	format?: AlbumFormat;
	rawFormat?: AlbumFormatCode;
	price?: number | null;
	stockStatus?: AlbumStockStatus;
	isDigitalOnly?: boolean;
	coverUrl?: string | null;
	mediaImageUrl?: string | null;
	albumMeta?: EmbeddedAlbumMetaDto | null;
}

const ALBUM_FORMAT_LABEL_MAP: Record<string, string> = Object.fromEntries(
	ALBUM_FORM_OPTIONS.map((opt) => [opt.value, opt.label])
);

function parseReleaseYear(releasedAt?: string | null): number | null {
	if (!releasedAt) return null;
	const match = releasedAt.trim().match(/^(\d{4})/);
	if (!match) return null;
	const year = Number.parseInt(match[1], 10);
	return Number.isFinite(year) ? year : null;
}

export function mapPhysicalItem(item: PhysicalItemDto): CatalogAlbum {
	const rawFormat = item.format?.trim().toUpperCase() ?? '';
	const formatLabel = rawFormat ? (ALBUM_FORMAT_LABEL_MAP[rawFormat] ?? item.format?.trim()) : undefined;
	const productThumbnail = item.thumbnailUrl?.trim() || null;
	const explicitMedia = item.mediaImageUrl?.trim() || null;

	const isDigitalOnly = Boolean(item.isDigitalOnly);

	return {
		id: item.id,
		albumId: item.albumId ?? null,
		albumTitle: item.albumTitle ?? null,
		artistId: item.artistId ?? null,
		title: item.name?.trim() || item.albumTitle?.trim() || '',
		artistName: item.artistName?.trim() ?? '',
		releaseYear: parseReleaseYear(item.releasedAt),
		format: formatLabel,
		rawFormat: rawFormat || undefined,
		price: typeof item.minPrice === 'number' ? item.minPrice : null,
		stockStatus: isDigitalOnly ? '판매중' : item.soldOut ? '품절' : '판매중',
		isDigitalOnly,
		coverUrl: item.albumMeta?.thumbnailUrl?.trim() || productThumbnail,
		mediaImageUrl: explicitMedia ?? productThumbnail,
		albumMeta: item.albumMeta ?? null
	};
}

function isAlbumSearchItemDto(
	raw: AlbumSearchItemDto | PhysicalItemDto
): raw is AlbumSearchItemDto {
	return 'physicalAlbums' in raw && Array.isArray(raw.physicalAlbums);
}

/**
 * 앨범 단위 응답(v3-3 search/following)과 피지컬 단위 응답(recommender)을 모두 CatalogAlbum으로 정규화
 * - 앨범 단위 응답은 albumMeta에 표지·제목·소속 physicalAlbums[]를 내장해 추가 상세 조회(N+1)를 제거
 */
export function mapAlbumOrPhysicalItem(
	raw: AlbumSearchItemDto | PhysicalItemDto
): CatalogAlbum {
	if (!isAlbumSearchItemDto(raw)) {
		return mapPhysicalItem(raw);
	}

	const physicals = raw.physicalAlbums ?? [];
	const embeddedMeta: EmbeddedAlbumMetaDto = {
		title: raw.title,
		type: raw.type ?? null,
		thumbnailUrl: raw.thumbnailUrl ?? null,
		physicalAlbums: physicals
	};

	if (physicals.length > 0) {
		const primary = physicals[0];
		return mapPhysicalItem({
			...primary,
			albumId: raw.id,
			albumTitle: raw.title,
			artistId: primary.artistId ?? raw.artistId ?? null,
			artistName: primary.artistName ?? raw.artistName ?? null,
			releasedAt: primary.releasedAt ?? raw.releasedAt ?? null,
			albumMeta: embeddedMeta
		});
	}

	return {
		id: raw.id,
		albumId: raw.id,
		albumTitle: raw.title?.trim() ?? '',
		artistId: raw.artistId ?? null,
		title: raw.title?.trim() ?? '',
		artistName: raw.artistName?.trim() ?? '',
		releaseYear: parseReleaseYear(raw.releasedAt),
		stockStatus: '판매중',
		isDigitalOnly: true,
		coverUrl: raw.thumbnailUrl?.trim() || null,
		mediaImageUrl: null,
		albumMeta: embeddedMeta
	};
}

export function resolveAlbumCoverUrl(album: Pick<CatalogAlbum, 'coverUrl'>): string {
	return album.coverUrl?.trim() ?? '';
}

export function resolveAlbumMediaKind(
	album: Pick<CatalogAlbum, 'rawFormat' | 'format'>
): 'lp' | 'cd' | 'cassette' {
	const raw = (album.rawFormat || album.format || '').trim().toUpperCase();
	if (raw.includes('CASSETTE') || raw.includes('카세트') || raw.includes('TAPE')) {
		return 'cassette';
	}
	if (raw.includes('CD')) {
		return 'cd';
	}
	return 'lp';
}

export const formatAlbumPrice = formatWon;
export const formatAlbumPriceRange = formatWonRange;
