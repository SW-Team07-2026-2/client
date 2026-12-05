import { api, auth } from '#lib/auth/auth.svelte';
import { invalidateCatalogFeedCache } from '#lib/common/catalog/catalogFeed';
import { CATALOG_API, MEMBER_API } from '#lib/config/endpoints';
import {
	mapArtistDetail,
	type ArtistDetailDto,
	type CatalogArtist
} from '#lib/common/catalog/artists';
import type { CatalogConcert } from '#lib/common/catalog/concerts';
import type { CatalogGoods } from '#lib/common/catalog/goods';
import { toast } from '#lib/common/logic';
import type { AlbumCardGroup } from '../../4-3_album/logic/albumCategory.svelte';
import { fetchDetailWithPrefetch } from '../../_shared/logic/detailPrefetch';
import {
	RelatedArtistFollowController,
	RelatedGoodsCartController
} from '../../_shared/logic/relatedItemActions.svelte';
import {
	RELATED_RAIL_LIMIT,
	fetchArtistAlbums,
	fetchArtistConcerts,
	fetchArtistGoods,
	fetchSimilarArtists,
	openCategorySearchMore,
	openRelatedAlbum,
	openRelatedArtist,
	openRelatedConcert,
	openRelatedGoods
} from '../../_shared/logic/relatedItems';
import { shareCurrentPage } from '../../_shared/logic/shareLink';
import { artistDetailState } from './artistDetailState.svelte';

/**
 * 4-1_artist 상세 페이지 전용 컨트롤러
 * - 캐시된 아티스트 즉시 복원 + GET /api/catalog/artists/{id} 상세 조회
 * - 팔로우 상태 조회/토글(M4·M5·M7), 링크 공유, 아티스트 소속(공연·음반·굿즈) & 비슷한 아티스트 레일 관리
 */
export class ArtistDetailController {
	artist = $state<CatalogArtist | null>(null);
	isLoading = $state(false);
	errorMessage = $state<string | null>(null);
	following = $state(false);
	followLoading = $state(false);
	/** 현재 사용자 제외 기준 팔로워 수 (ArtistFollowButton에 전달) */
	otherFollowerCount = $state(0);
	accentColor = $state<string>('');

	artistConcerts = $state<CatalogConcert[]>([]);
	hasMoreConcerts = $state(false);
	artistAlbums = $state<AlbumCardGroup[]>([]);
	hasMoreAlbums = $state(false);
	artistGoods = $state<CatalogGoods[]>([]);
	hasMoreGoods = $state(false);
	similarArtists = $state<CatalogArtist[]>([]);

	readonly relatedGoodsCart = new RelatedGoodsCartController();
	readonly relatedArtistFollow = new RelatedArtistFollowController();

	private currentId: number | null = null;
	private loadToken = 0;
	private serverFollowerCount: number | null = null;
	private serverFollowing: boolean | null = null;
	private lastBuiltAlbumsSig = '';

	private syncOtherFollowerCount(): void {
		if (this.serverFollowerCount === null) return;
		const isFollowingAtFetch = this.serverFollowing ?? this.following;
		this.otherFollowerCount = isFollowingAtFetch
			? Math.max(0, this.serverFollowerCount - 1)
			: this.serverFollowerCount;
	}

	/** artistId 변경 시 캐시 즉시 반영 후 상세·팔로우·관련 레일 비동기 동기화 */
	load = (artistId: number): void => {
		if (this.currentId === artistId && this.artist) return;
		this.currentId = artistId;
		this.errorMessage = null;
		this.artistConcerts = [];
		this.hasMoreConcerts = false;
		this.artistAlbums = [];
		this.hasMoreAlbums = false;
		this.artistGoods = [];
		this.hasMoreGoods = false;
		this.similarArtists = [];

		const cached = artistDetailState.getCachedArtist(artistId);
		this.artist = cached?.artist ?? null;
		const cachedWave = cached?.waveColor?.trim() ?? '';
		this.accentColor =
			cachedWave && cachedWave !== 'var(--muted-wave)' && cachedWave !== 'var(--white)'
				? cachedWave
				: '';

		const authKey = `${auth.isLoggedIn}:${auth.user?.userId ?? ''}`;
		const syncedFollow = auth.isLoggedIn
			? artistDetailState.getSyncedFollowStatus(authKey, artistId)
			: undefined;
		const cachedFollow = syncedFollow ?? artistDetailState.getFollowing(artistId);
		this.following = cachedFollow ?? false;
		this.serverFollowing = cachedFollow ?? null;
		this.serverFollowerCount =
			typeof cached?.artist?.followerCount === 'number' ? cached.artist.followerCount : null;
		this.otherFollowerCount = 0;
		this.lastBuiltAlbumsSig = '';
		this.syncOtherFollowerCount();

		const token = ++this.loadToken;
		void this.fetchDetail(artistId, token);
		void this.fetchRelatedRails(artistId, token);
		if (auth.isLoggedIn && syncedFollow === undefined) {
			void this.fetchFollowStatus(artistId, token);
		}
	};

	selectRelatedArtist = openRelatedArtist;
	selectRelatedConcert = openRelatedConcert;
	selectRelatedAlbum = openRelatedAlbum;
	selectRelatedGoods = openRelatedGoods;

	openMoreConcerts = (): void => {
		openCategorySearchMore('concert', this.artist?.name ?? '');
	};

	openMoreAlbums = (): void => {
		openCategorySearchMore('album', this.artist?.name ?? '');
	};

	openMoreGoods = (): void => {
		openCategorySearchMore('goods', this.artist?.name ?? '');
	};

	setAccentColor = (color: string): void => {
		const trimmed = color?.trim();
		if (!trimmed || trimmed === 'var(--muted-wave)' || trimmed === 'var(--white)') {
			return;
		}
		this.accentColor = trimmed;
	};

	/** M4 POST / M5 DELETE /api/members/follows/{artistId} */
	toggleFollow = async (): Promise<void> => {
		const targetId = this.currentId;
		if (targetId === null || this.followLoading) return;

		if (!auth.isLoggedIn) {
			toast.info('로그인 후 아티스트를 팔로우할 수 있습니다.');
			return;
		}

		const prev = this.following;
		const next = !prev;
		this.following = next;
		this.followLoading = true;
		artistDetailState.setFollowing(targetId, next);

		try {
			if (next) {
				await api<{ artistId: number; following: boolean }>(MEMBER_API.follow(targetId), {
					method: 'POST'
				});
			} else {
				await api<void>(MEMBER_API.follow(targetId), {
					method: 'DELETE'
				});
			}
			invalidateCatalogFeedCache({ feedMode: 'follow' });
		} catch (err) {
					console.error('Artist detail follow toggle failed:', err);
					this.following = prev;
					artistDetailState.setFollowing(targetId, prev);
					toast.error('팔로우 상태를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.');
				} finally {
					this.followLoading = false;
				}
			};

			/** 현재 아티스트 페이지 OS 공유 시트 호출 (미지원 환경은 클립보드 복사 폴백) */
			shareLink = async (): Promise<void> => {
				const name = this.artist?.name?.trim();
				await shareCurrentPage({
					title: name ? `${name} · INDIG` : 'INDIG 아티스트',
					text: name ? `${name} 아티스트 페이지를 확인해 보세요.` : undefined,
					fallbackSuccessMessage: '아티스트 링크가 복사되었습니다.'
				});
			};

	private buildAlbumsSignature(
		physicalAlbums: CatalogArtist['physicalAlbums'],
		albums: CatalogArtist['albums']
	): string {
		const pIds = physicalAlbums?.map((p) => p.id).join(',') ?? '';
		const aIds = albums?.map((a) => a.id).join(',') ?? '';
		return `${pIds}|${aIds}`;
	}

	private async fetchRelatedRails(artistId: number, token: number): Promise<void> {
		const cachedPhysicals = this.artist?.physicalAlbums;
		const cachedAlbums = this.artist?.albums;
		const hasCachedAlbums = Boolean(cachedPhysicals?.length || cachedAlbums?.length);
		const cachedSig = hasCachedAlbums
			? this.buildAlbumsSignature(cachedPhysicals, cachedAlbums)
			: '';
		const [concertsRes, cachedAlbumsRes, goodsRes, similar] = await Promise.all([
			fetchArtistConcerts(artistId),
			hasCachedAlbums
				? fetchArtistAlbums(artistId, cachedPhysicals, cachedAlbums, this.artist?.name)
				: Promise.resolve(null),
			fetchArtistGoods(artistId, this.artist?.goods),
			fetchSimilarArtists(artistId)
		]);
		if (token !== this.loadToken) return;
		this.artistConcerts = concertsRes.items;
		this.hasMoreConcerts = concertsRes.hasMore;
		if (cachedAlbumsRes && this.artistAlbums.length === 0) {
			this.artistAlbums = cachedAlbumsRes.items;
			this.hasMoreAlbums = cachedAlbumsRes.hasMore;
			this.lastBuiltAlbumsSig = cachedSig;
		}
		this.artistGoods = goodsRes.items;
		this.hasMoreGoods = goodsRes.hasMore;
		this.similarArtists = similar;
	}

	private async syncArtistAlbums(
		artistId: number,
		physicalAlbums: CatalogArtist['physicalAlbums'],
		albums: CatalogArtist['albums'],
		artistName: string | undefined,
		token: number
	): Promise<void> {
		const sig = this.buildAlbumsSignature(physicalAlbums, albums);
		if (sig && sig === this.lastBuiltAlbumsSig && this.artistAlbums.length > 0) return;
		this.lastBuiltAlbumsSig = sig;
		const albumsRes = await fetchArtistAlbums(artistId, physicalAlbums, albums, artistName);
		if (token !== this.loadToken) return;
		this.artistAlbums = albumsRes.items;
		this.hasMoreAlbums = albumsRes.hasMore;
	}

	private async fetchDetail(artistId: number, token: number): Promise<void> {
		if (!this.artist) {
			this.isLoading = true;
		}

		try {
			const dto = await fetchDetailWithPrefetch<ArtistDetailDto>(CATALOG_API.artist(artistId));
			if (token !== this.loadToken || !dto) return;
			const mapped = mapArtistDetail(dto);
			this.artist = mapped;
			if (typeof mapped.followerCount === 'number') {
				this.serverFollowerCount = mapped.followerCount;
				this.syncOtherFollowerCount();
			}
			artistDetailState.cacheArtist(mapped, this.accentColor);
			void this.syncArtistAlbums(artistId, mapped.physicalAlbums, mapped.albums, mapped.name, token);
			if (this.artistGoods.length === 0 && mapped.goods && mapped.goods.length > 0) {
				const ownedGoods = mapped.goods.filter(
					(g) => g.artistId == null || g.artistId === artistId
				);
				this.artistGoods = ownedGoods.slice(0, RELATED_RAIL_LIMIT);
				this.hasMoreGoods = ownedGoods.length > RELATED_RAIL_LIMIT;
			}
		} catch (err) {
			if (token !== this.loadToken) return;
			console.error('Failed to fetch artist detail:', err);
			if (!this.artist) {
				this.errorMessage = '아티스트 정보를 불러오지 못했습니다.';
			}
		} finally {
			if (token === this.loadToken) {
				this.isLoading = false;
			}
		}
	}

	private async fetchFollowStatus(artistId: number, token: number): Promise<void> {
		try {
			const res = await api<{ following: boolean }>(MEMBER_API.follow(artistId));
			if (token !== this.loadToken || typeof res?.following !== 'boolean') return;
			this.following = res.following;
			this.serverFollowing = res.following;
			this.syncOtherFollowerCount();
			artistDetailState.setFollowing(artistId, res.following);
		} catch {
			// 팔로우 여부 조회 실패 시 기존 상태 유지
		}
	}
}
