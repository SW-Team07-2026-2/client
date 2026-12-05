<script lang="ts">
	import { detailOverlay } from '#lib/common/logic';
	import { GoodsDetailController } from './logic/goodsDetail.svelte';
	import { prefetchArtistById, prefetchRelatedGoods } from '../_shared/logic/relatedItems';
	import GoodsDetail from './design/GoodsDetail.svelte';

	interface Props {
		id: number | null;
		mobile: boolean;
		backLabel?: string;
		onClose: () => void;
	}

	let { id, mobile, backLabel = '목록으로', onClose }: Props = $props();

	const controller = new GoodsDetailController();
	const waveActive = $derived(detailOverlay.getSlot('goods').phase === 'open');

	$effect(() => {
		if (id !== null && id > 0) {
			controller.load(id);
		}
	});
</script>

<!-- 4-4_merch 상세 진입점(Shell): GoodsDetailController와 GoodsDetail 뷰 조립 -->
<GoodsDetail
	isLoading={controller.isLoading}
	errorMessage={controller.errorMessage}
	name={controller.name}
	categoryLabel={controller.categoryLabel}
	artistId={controller.artistId}
	artistName={controller.artistName}
	imageUrl={controller.imageUrl}
	description={controller.description}
	detailImageUrls={controller.detailImageUrls}
	accentColor={controller.accentColor}
	options={controller.options}
	selectedOption={controller.selectedOption}
	isAllSoldOut={controller.isAllSoldOut}
	qty={controller.qty}
	maxOrderQty={controller.maxOrderQty}
	totalPrice={controller.totalPrice}
	cartSubmitting={controller.cartSubmitting}
	inCart={controller.isCurrentOptionInCart}
	similarGoods={controller.similarGoods}
	{waveActive}
	{mobile}
	{backLabel}
	{onClose}
	onGoToArtist={controller.goToArtist}
	onPrefetchArtist={() => {
		if (controller.artistId !== null) prefetchArtistById(controller.artistId);
	}}
	onSelectOption={controller.selectOption}
	onStepQty={controller.stepQty}
	onAddToCart={controller.addToCart}
	onGoToCart={controller.goToCart}
	onShareLink={controller.shareLink}
	onSelectSimilarGoods={controller.selectSimilarGoods}
	onPrefetchSimilarGoods={prefetchRelatedGoods}
	isSimilarGoodsCartLoading={controller.relatedGoodsCart.isAdding}
	isSimilarGoodsCartCompleted={controller.relatedGoodsCart.isAdded}
	onQuickAddSimilarGoods={controller.relatedGoodsCart.quickAddToCart}
/>
