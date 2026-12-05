<script lang="ts">
	import { detailOverlay } from '#lib/common/logic';
	import {
		getContentSectionContext,
		type FilterableCategoryKey
	} from '#lib/layout/3_content_section';
	import { ArtistDetailController } from './logic/artistDetail.svelte';
	import {
		prefetchRelatedAlbum,
		prefetchRelatedArtist,
		prefetchRelatedConcert,
		prefetchRelatedGoods
	} from '../_shared/logic/relatedItems';
	import ArtistDetail from './design/ArtistDetail.svelte';

	interface Props {
		id: number | null;
		mobile: boolean;
		backLabel?: string;
		onClose: () => void;
	}

	let { id, mobile, backLabel = '목록으로', onClose }: Props = $props();

	const contentCtrl = getContentSectionContext();
	const controller = new ArtistDetailController();
	const waveActive = $derived(detailOverlay.getSlot('artist').phase === 'open');

	$effect(() => {
		if (id !== null && id > 0) {
			controller.load(id);
		}
	});

	function resetTargetFilter(category: FilterableCategoryKey) {
		if (contentCtrl?.hasActiveFilters(category)) {
			contentCtrl.resetCategoryFilter(category);
		}
	}

	function handleMoreConcerts() {
		resetTargetFilter('concert');
		controller.openMoreConcerts();
	}

	function handleMoreAlbums() {
		resetTargetFilter('album');
		controller.openMoreAlbums();
	}

	function handleMoreGoods() {
		resetTargetFilter('goods');
		controller.openMoreGoods();
	}
</script>

<!-- 4-1_artist 상세 진입점(Shell): ArtistDetailController와 ArtistDetail 뷰 조립 -->
<ArtistDetail
	artist={controller.artist}
	isLoading={controller.isLoading}
	errorMessage={controller.errorMessage}
	following={controller.following}
	followLoading={controller.followLoading}
	followerCount={controller.otherFollowerCount}
	accentColor={controller.accentColor}
	artistConcerts={controller.artistConcerts}
	hasMoreConcerts={controller.hasMoreConcerts}
	artistAlbums={controller.artistAlbums}
	hasMoreAlbums={controller.hasMoreAlbums}
	artistGoods={controller.artistGoods}
	hasMoreGoods={controller.hasMoreGoods}
	similarArtists={controller.similarArtists}
	{waveActive}
	{mobile}
	{backLabel}
	{onClose}
	onToggleFollow={controller.toggleFollow}
	onShareLink={controller.shareLink}
	onAccentColorExtracted={controller.setAccentColor}
	onSelectConcert={controller.selectRelatedConcert}
	onPrefetchConcert={prefetchRelatedConcert}
	onSelectAlbum={controller.selectRelatedAlbum}
	onPrefetchAlbum={prefetchRelatedAlbum}
	onSelectGoods={controller.selectRelatedGoods}
	onPrefetchGoods={prefetchRelatedGoods}
	onSelectArtist={controller.selectRelatedArtist}
	onPrefetchArtist={prefetchRelatedArtist}
	isGoodsCartLoading={controller.relatedGoodsCart.isAdding}
	isGoodsCartCompleted={controller.relatedGoodsCart.isAdded}
	onQuickAddGoodsToCart={controller.relatedGoodsCart.quickAddToCart}
	isSimilarArtistFollowing={controller.relatedArtistFollow.isFollowing}
	isSimilarArtistFollowPending={controller.relatedArtistFollow.isFollowPending}
	onToggleSimilarArtistFollow={controller.relatedArtistFollow.toggleFollow}
	onMoreConcerts={handleMoreConcerts}
	onMoreAlbums={handleMoreAlbums}
	onMoreGoods={handleMoreGoods}
/>
