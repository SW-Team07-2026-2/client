<script lang="ts">
	import { detailOverlay } from '#lib/common/logic';
	import { ConcertDetailController } from './logic/concertDetail.svelte';
	import ConcertDetail from './design/ConcertDetail.svelte';

	interface Props {
		id: number | null;
		mobile: boolean;
		backLabel?: string;
		onClose: () => void;
	}

	let { id, mobile, backLabel = '목록으로', onClose }: Props = $props();

	const controller = new ConcertDetailController();
	const waveActive = $derived(detailOverlay.getSlot('concert').phase === 'open');

	$effect(() => {
		if (id !== null && id > 0) {
			controller.load(id);
		}
	});
</script>

<!-- 4-2_concert 상세 진입점(Shell): ConcertDetailController와 ConcertDetail 뷰 조립 -->
<ConcertDetail
	isLoading={controller.isLoading}
	errorMessage={controller.errorMessage}
	title={controller.title}
	typeLabel={controller.typeLabel}
	genreLabel={controller.genreLabel}
	saleStatusLabel={controller.saleStatusLabel}
	isOnSale={controller.isOnSale}
	isClosed={controller.isClosed}
	startsAtText={controller.startsAtText}
	endsAtText={controller.endsAtText}
	bookingOpenAtText={controller.bookingOpenAtText}
	price={controller.price}
	queueEnabled={controller.queueEnabled}
	maxSeatsPerUser={controller.maxSeatsPerUser}
	sessions={controller.sessions}
	selectedSessionId={controller.selectedSessionId}
	isCurrentSessionBooked={controller.isCurrentSessionBooked}
	bookedSessionIds={controller.bookedSessionIds}
	ctaLabel={controller.ctaLabel}
	artists={controller.artists}
	venue={controller.venue}
	description={controller.description}
	requirements={controller.requirements}
	terms={controller.terms}
	posterUrl={controller.posterUrl}
	imageUrls={controller.imageUrls}
	accentColor={controller.accentColor}
	similarConcerts={controller.similarConcerts}
	{waveActive}
	{mobile}
	{backLabel}
	{onClose}
	onGoToArtist={controller.goToArtist}
	onSelectSession={controller.selectSession}
	onStartBooking={controller.startBooking}
	onGoToTicketHistory={controller.goToTicketHistory}
	onOpenEntryQr={controller.openEntryQr}
	onShareLink={controller.shareLink}
	onSelectSimilarConcert={controller.selectSimilarConcert}
/>
