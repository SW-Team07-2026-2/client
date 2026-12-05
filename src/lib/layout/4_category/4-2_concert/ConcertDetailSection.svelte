<script lang="ts">
	import { untrack } from 'svelte';
	import { detailOverlay } from '#lib/common/logic';
	import { ConcertDetailController } from './logic/concertDetail.svelte';
	import { concertDetailState } from './logic/concertDetailState.svelte';
	import { prefetchArtistById, prefetchRelatedConcert } from '../_shared/logic/relatedItems';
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
	let lastBookingRevision = untrack(() => concertDetailState.bookingRevision);

	$effect(() => {
		const currentId = id;
		const rev = concertDetailState.bookingRevision;
		if (currentId !== null && currentId > 0) {
			untrack(() => {
				controller.load(currentId);
				if (rev !== lastBookingRevision) {
					lastBookingRevision = rev;
					controller.refreshMyBookings();
				}
			});
		}
	});
</script>

<!-- 4-2_concert 상세 진입점(Shell): ConcertDetailController와 ConcertDetail 뷰 조립 -->
<ConcertDetail
	isLoading={controller.isLoading}
	isRefreshing={controller.isRefreshing}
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
	onPrefetchArtist={prefetchArtistById}
	onSelectSession={controller.selectSession}
	onStartBooking={controller.startBooking}
	onRefreshStatus={() => void controller.refreshDetail()}
	onGoToTicketHistory={controller.goToTicketHistory}
	onOpenEntryQr={controller.openEntryQr}
	onShareLink={controller.shareLink}
	onSelectSimilarConcert={controller.selectSimilarConcert}
	onPrefetchSimilarConcert={prefetchRelatedConcert}
/>
