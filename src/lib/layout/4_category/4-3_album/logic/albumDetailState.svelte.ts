import { SvelteMap } from 'svelte/reactivity';
import { api, auth } from '#lib/auth/auth.svelte';
import {
	mapPhysicalItem,
	resolveAlbumMediaKind,
	type CatalogAlbum,
	type PhysicalItemDto
} from '#lib/common/catalog/albums';
import { fetchDetailWithPrefetch } from '../../_shared/logic/detailPrefetch';

export interface AlbumMediaItem {
	id: number;
	kind: 'lp' | 'cd' | 'cassette';
	formatLabel: string;
	imageUrl: string;
	price: number | null;
	soldOut: boolean;
	label?: string;
}

export interface AlbumMetaCacheEntry {
	title: string | null;
	type: string | null;
	coverUrl: string | null;
	mediaItems: AlbumMediaItem[];
}

interface AlbumDetailResponseDto {
	id: number;
	title?: string | null;
	type?: string | null;
	thumbnailUrl?: string | null;
	physicalAlbums?: PhysicalItemDto[] | null;
}

interface CollectionListPageDto {
	items?: Array<{ id?: number; optionId?: number }> | null;
}

const COVER_FETCH_CONCURRENCY = 2;
const COVER_FETCH_PACING_MS = 120;
const RATE_LIMIT_COOLDOWN_MS = 5000;
const MAX_FAN_MEDIA_ITEMS = 4;
const COLLECTIONS_CACHE_TTL_MS = 60_000;

function buildAlbumMetaEntry(dto: {
	title?: string | null;
	type?: string | null;
	thumbnailUrl?: string | null;
	physicalAlbums?: PhysicalItemDto[] | null;
}): AlbumMetaCacheEntry {
	const coverUrl = dto?.thumbnailUrl?.trim() || null;
	const title = dto?.title?.trim() || null;
	const type = dto?.type?.trim() || null;
	const physicals = Array.isArray(dto?.physicalAlbums) ? dto.physicalAlbums : [];
	const mediaItems: AlbumMediaItem[] = physicals.slice(0, MAX_FAN_MEDIA_ITEMS).map((p) => {
		const mapped = mapPhysicalItem(p);
		return {
			id: mapped.id,
			kind: resolveAlbumMediaKind(mapped),
			formatLabel: mapped.format || p.format?.trim() || '',
			imageUrl: mapped.mediaImageUrl?.trim() ?? '',
			price: mapped.price ?? null,
			soldOut: mapped.stockStatus === '품절',
			label: mapped.title || mapped.format || undefined
		};
	});
	return { title, type, coverUrl, mediaItems };
}

/**
 * 앨범 목록 <-> 상세 간 앨범 데이터 캐시 및
 * albumId별 실제 앨범 메타(제목·커버) + 소속 피지컬 상품(LP/CD/카세트) 조회 캐시 스토어.
 * - SvelteMap으로 albumId 단위 세밀 반응성을 유지하고, 커버 워커 응답을 detailPrefetch와 공유합니다.
 */
class AlbumDetailStateStore {
	private cache = new Map<number, CatalogAlbum>();
	private albumMetaCache = new SvelteMap<number, AlbumMetaCacheEntry>();
	private inFlightAlbumIds = new Set<number>();
	private pendingQueue: number[] = [];
	private activeWorkers = 0;
	private rateLimitedUntil = 0;
	private visitedAlbumDetail = false;

	private collectionsCacheKey = '';
	private collectionsCacheAt = 0;
	private collectionsMap: Record<number, number> = {};
	private collectionsInFlight: { key: string; promise: Promise<Record<number, number>> } | null =
		null;

	/**
	 * 페이지 새로고침 전 세션 동안 앨범 상세 페이지 최초 진입 여부 1회 소비.
	 * 한 번이라도 앨범 상세에 들어간 뒤에는 이후 다른 앨범 상세 진입 시 항상 false 반환.
	 */
	consumeFirstDetailVisit(): boolean {
		if (this.visitedAlbumDetail) return false;
		this.visitedAlbumDetail = true;
		return true;
	}

	cacheAlbum(album: CatalogAlbum): void {
		const prev = this.cache.get(album.id);
		this.cache.set(album.id, { ...prev, ...album });
		// AI 추천/인기 응답에 albumMeta가 내장되어 있으면 추가 HTTP 호출 없이 즉시 캐시 시딩
		const albId = album.albumId;
		if (
			typeof albId === 'number' &&
			Number.isFinite(albId) &&
			album.albumMeta &&
			!this.albumMetaCache.has(albId)
		) {
			this.albumMetaCache.set(albId, buildAlbumMetaEntry(album.albumMeta));
		}
	}

	cacheAlbums(albums: readonly CatalogAlbum[]): void {
		for (const album of albums) {
			const prev = this.cache.get(album.id);
			this.cache.set(album.id, { ...prev, ...album });
			const albId = album.albumId;
			if (
				typeof albId === 'number' &&
				Number.isFinite(albId) &&
				album.albumMeta &&
				!this.albumMetaCache.has(albId)
			) {
				this.albumMetaCache.set(albId, buildAlbumMetaEntry(album.albumMeta));
			}
		}
	}

	getCachedAlbum(albumId: number): CatalogAlbum | null {
		return this.cache.get(albumId) ?? null;
	}

	/** GET /api/catalog/albums/{albumId}에서 조회해 둔 앨범 메타(커버·제목·피지컬 목록) 반환 */
	getAlbumMeta(albumId?: number | null): AlbumMetaCacheEntry | null {
		if (typeof albumId !== 'number' || !Number.isFinite(albumId)) return null;
		return this.albumMetaCache.get(albumId) ?? null;
	}

	clearCatalogCache(): void {
		this.cache.clear();
		this.albumMetaCache.clear();
		this.pendingQueue.length = 0;
	}

	/**
	 * 목록에 등장한 고유 albumId들의 실제 앨범 커버와 소속 피지컬 상품 목록을
	 * 전역 단일 큐(동시 2건 + 페이싱)로 안전하게 백그라운드 조회해 캐싱합니다.
	 * (429 Rate Limit 감지 시 즉시 쿨다운하여 Gateway 차단을 방지)
	 */
	ensureAlbumCovers(albumIds: readonly (number | null | undefined)[]): void {
		if (Date.now() < this.rateLimitedUntil) return;

		let added = false;
		for (const rawId of albumIds) {
			if (typeof rawId !== 'number' || !Number.isFinite(rawId)) continue;
			if (this.albumMetaCache.has(rawId)) continue;
			if (this.inFlightAlbumIds.has(rawId)) continue;
			if (this.pendingQueue.includes(rawId)) continue;
			this.pendingQueue.push(rawId);
			added = true;
		}

		if (!added && this.pendingQueue.length === 0) return;

		while (this.activeWorkers < COVER_FETCH_CONCURRENCY && this.pendingQueue.length > 0) {
			this.activeWorkers += 1;
			void this.runCoverWorker();
		}
	}

	private async runCoverWorker(): Promise<void> {
		try {
			while (this.pendingQueue.length > 0) {
				if (Date.now() < this.rateLimitedUntil) {
					this.pendingQueue.length = 0;
					break;
				}
				const albumId = this.pendingQueue.shift();
				if (albumId === undefined) break;
				if (this.albumMetaCache.has(albumId) || this.inFlightAlbumIds.has(albumId)) {
					continue;
				}

				this.inFlightAlbumIds.add(albumId);
				try {
					const dto = await fetchDetailWithPrefetch<AlbumDetailResponseDto>(
						`/api/catalog/albums/${albumId}`
					);
					this.albumMetaCache.set(albumId, buildAlbumMetaEntry(dto ?? {}));
				} catch (err) {
					const status = (err as { status?: number } | null)?.status;
					if (status === 429) {
						// 429 발생 시 나머지 백그라운드 커버 조회를 즉시 중단하고 쿨다운 (빈 캐시 오염 방지)
						this.rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
						this.pendingQueue.length = 0;
						break;
					}
					this.albumMetaCache.set(albumId, {
						title: null,
						type: null,
						coverUrl: null,
						mediaItems: []
					});
				} finally {
					this.inFlightAlbumIds.delete(albumId);
				}

				if (this.pendingQueue.length > 0) {
					await new Promise((r) => setTimeout(r, COVER_FETCH_PACING_MS));
				}
			}
		} finally {
			this.activeWorkers = Math.max(0, this.activeWorkers - 1);
		}
	}

	/** 보유 음반(콜렉션) 등록·해제 시 증가하는 전역 리비전 (마이페이지 즉시 동기화용) */
	collectionRevision = $state(0);

	notifyCollectionChanged(): void {
		this.collectionRevision += 1;
	}

	/** 현재 사용자의 보유 음반(optionId -> collectionId) 캐시 조회 */
	async loadCollectionsByOption(forceFresh = false): Promise<Record<number, number>> {
		if (!auth.isLoggedIn) return {};
		const key = `${auth.user?.userId ?? 'in'}`;
		const now = Date.now();
		if (
			!forceFresh &&
			this.collectionsCacheKey === key &&
			now - this.collectionsCacheAt < COLLECTIONS_CACHE_TTL_MS
		) {
			return { ...this.collectionsMap };
		}
		if (!forceFresh && this.collectionsInFlight?.key === key) {
			return this.collectionsInFlight.promise.then((m) => ({ ...m }));
		}

		const promise = api<CollectionListPageDto>('/api/members/collections?size=50')
			.then((page) => {
				const map: Record<number, number> = {};
				const items = Array.isArray(page?.items) ? page.items : [];
				for (const item of items) {
					if (typeof item.optionId === 'number' && typeof item.id === 'number') {
						map[item.optionId] = item.id;
					}
				}
				this.collectionsCacheKey = key;
				this.collectionsCacheAt = Date.now();
				this.collectionsMap = map;
				return map;
			})
			.finally(() => {
				if (this.collectionsInFlight?.promise === promise) {
					this.collectionsInFlight = null;
				}
			});

		this.collectionsInFlight = { key, promise };
		return promise.then((m) => ({ ...m }));
	}

	/** 상세 페이지에서 보유 음반 등록/해제 시 전역 캐시를 즉시 동기화 */
	setOptionCollection(optionId: number, collectionId: number | null): void {
		if (!auth.isLoggedIn) return;
		const key = `${auth.user?.userId ?? 'in'}`;
		if (this.collectionsCacheKey !== key) {
			this.collectionsCacheKey = key;
			this.collectionsMap = {};
		}
		if (collectionId === null) {
			delete this.collectionsMap[optionId];
		} else {
			this.collectionsMap[optionId] = collectionId;
		}
		this.collectionsCacheAt = Date.now();
	}
}

export const albumDetailState = new AlbumDetailStateStore();
