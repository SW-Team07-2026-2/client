import { SvelteMap } from 'svelte/reactivity';
import type { CatalogArtist } from '#lib/common/catalog/artists';

/**
 * 아티스트 목록 <-> 상세 간 아티스트 데이터 캐시 및 팔로우 상태 동기화 스토어.
 * - SvelteMap으로 artistId 단위 세밀 반응성을 유지해 단일 팔로우 토글 시 전체 카드 팬아웃을 차단합니다.
 */
class ArtistDetailStateStore {
	private cache = new Map<number, { artist: CatalogArtist; waveColor?: string }>();
	private followOverrides = new SvelteMap<number, boolean>();
	private syncedFollowAuthKey = '';
	private syncedFollowedIds = new Set<number>();

	cacheArtist(artist: CatalogArtist, waveColor?: string): void {
		const prev = this.cache.get(artist.id);
		this.cache.set(artist.id, {
			artist: { ...prev?.artist, ...artist },
			waveColor: waveColor ?? prev?.waveColor
		});
	}

	cacheArtists(artists: readonly CatalogArtist[]): void {
		for (const artist of artists) {
			this.cacheArtist(artist);
		}
	}

	getCachedArtist(artistId: number): { artist: CatalogArtist; waveColor?: string } | null {
		return this.cache.get(artistId) ?? null;
	}

	syncAllFollows(authKey: string, followedIds: ReadonlySet<number>): void {
		this.syncedFollowAuthKey = authKey;
		this.syncedFollowedIds = new Set(followedIds);
	}

	clearSyncedFollows(): void {
		this.syncedFollowAuthKey = '';
		this.syncedFollowedIds.clear();
		this.followOverrides.clear();
	}

	/** 목록에서 전체 팔로우 목록이 이미 동기화된 경우 상세 진입 시 중복 조회 생략용 */
	getSyncedFollowStatus(authKey: string, artistId: number): boolean | undefined {
		const override = this.followOverrides.get(artistId);
		if (override !== undefined) return override;
		if (this.syncedFollowAuthKey && this.syncedFollowAuthKey === authKey) {
			return this.syncedFollowedIds.has(artistId);
		}
		return undefined;
	}

	setFollowing(artistId: number, following: boolean): void {
		if (this.syncedFollowAuthKey) {
			if (following) this.syncedFollowedIds.add(artistId);
			else this.syncedFollowedIds.delete(artistId);
		}
		if (this.followOverrides.get(artistId) === following) return;
		this.followOverrides.set(artistId, following);
	}

	getFollowing(artistId: number): boolean | undefined {
		return this.followOverrides.get(artistId);
	}
}

export const artistDetailState = new ArtistDetailStateStore();
