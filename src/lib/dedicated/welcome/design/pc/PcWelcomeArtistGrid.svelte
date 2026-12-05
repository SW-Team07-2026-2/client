<script lang="ts">
	import { tick, untrack } from 'svelte';
	import CatalogFeedView, {
		type CatalogFeedViewModel
	} from '#lib/layout/4_category/_shared/design/CatalogFeedView.svelte';
	import PcArtistSkeleton from '#lib/layout/4_category/4-1_artist/design/PcArtistSkeleton.svelte';
	import type { ArtistItem } from '../../welcome';
	import type { ArtistInsertionEvent } from '../../logic/welcomeArtistFeed.svelte';
	import { createGridFlipAnimator } from '../../logic/artistFlip';
	import PcWelcomeArtistItem from './PcWelcomeArtistItem.svelte';

	interface Props {
		artists: ArtistItem[];
		selectedIds: string[];
		feed: CatalogFeedViewModel;
		lastInsertion?: ArtistInsertionEvent | null;
		active: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		onToggleArtist: (artist: ArtistItem, nextSelected: boolean) => void;
	}

	const PC_SKELETON_INDICES = Array.from({ length: 15 }, (_, i) => i);

	let {
		artists,
		selectedIds,
		feed,
		lastInsertion = null,
		active,
		emptyTitle,
		emptyDescription,
		onToggleArtist
	}: Props = $props();

	const selectedSet = $derived(new Set(selectedIds));
	const flip = createGridFlipAnimator();
	let handledInsertionToken = untrack(() => lastInsertion?.token ?? 0);

	$effect.pre(() => {
		const ins = lastInsertion;
		if (!ins || ins.token === handledInsertionToken || ins.addedIds.length === 0) return;
		handledInsertionToken = ins.token;
		const before = flip.capturePositions();
		const { originId, addedIds } = ins;
		void tick().then(() => {
			flip.animateInsertion(before, originId, addedIds);
		});
	});
</script>

<!-- PC 전용 웰컴 아티스트 그리드 (/artist ArtistSection과 동일한 컬럼/간격/스켈레톤/무한스크롤 + FLIP 삽입 모션, 순수 렌더링) -->
<section class="pc-welcome-grid-area" aria-label="관심 아티스트 선택 목록">
	<CatalogFeedView
		category="artist"
		label="아티스트"
		{active}
		{feed}
		{emptyTitle}
		{emptyDescription}
	>
		{#snippet content({ interactive })}
			<div class="artist-grid is-pc" role="group" aria-label="아티스트 목록">
				{#each artists as artist, idx (artist.id)}
					<div class="feed-card-slot" use:flip.registerSlot={artist.id}>
						<PcWelcomeArtistItem
							{artist}
							selected={selectedSet.has(artist.id)}
							{interactive}
							eager={idx < 8}
							onToggle={onToggleArtist}
						/>
					</div>
				{/each}
			</div>
		{/snippet}

		{#snippet skeleton()}
			<div class="artist-grid is-pc">
				{#each PC_SKELETON_INDICES as idx (idx)}
					<PcArtistSkeleton index={idx} />
				{/each}
			</div>
		{/snippet}
	</CatalogFeedView>
</section>

<style>
	.pc-welcome-grid-area {
		width: 100%;
		max-width: var(--content-max-width);
		margin: 0 auto;
		padding: 0.75rem var(--content-padding-x) 4rem;
		box-sizing: border-box;
	}

	.artist-grid {
		display: grid;
		width: 100%;
		align-items: start;
	}

	.artist-grid.is-pc {
		grid-template-columns: repeat(auto-fill, minmax(var(--pc-catalog-card-min-width, 180px), 1fr));
		column-gap: var(--pc-catalog-column-gap, 1.85rem);
		row-gap: 2.6875rem;
	}

	.feed-card-slot {
		min-width: 0;
		contain: layout style;
	}
</style>
