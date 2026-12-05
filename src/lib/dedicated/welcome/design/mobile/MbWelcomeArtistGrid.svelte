<script lang="ts">
	import { tick, untrack } from 'svelte';
	import CatalogFeedView, {
		type CatalogFeedViewModel
	} from '#lib/layout/4_category/_shared/design/CatalogFeedView.svelte';
	import MbArtistSkeleton from '#lib/layout/4_category/4-1_artist/design/MbArtistSkeleton.svelte';
	import type { ArtistItem } from '../../welcome';
	import type { ArtistInsertionEvent } from '../../logic/welcomeArtistFeed.svelte';
	import { createGridFlipAnimator } from '../../logic/artistFlip';
	import MbWelcomeArtistItem from './MbWelcomeArtistItem.svelte';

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

	const MB_SKELETON_INDICES = Array.from({ length: 8 }, (_, i) => i);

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

<!-- 컴팩트(모바일) 전용 웰컴 아티스트 그리드 (/artist ArtistSection과 동일한 컬럼/간격/스켈레톤/무한스크롤 + FLIP 삽입 모션, 순수 렌더링) -->
<section class="mb-welcome-grid-area" aria-label="관심 아티스트 선택 목록">
	<CatalogFeedView
		category="artist"
		label="아티스트"
		{active}
		{feed}
		{emptyTitle}
		{emptyDescription}
	>
		{#snippet content({ interactive })}
			<div class="artist-grid is-mobile" role="group" aria-label="아티스트 목록">
				{#each artists as artist, idx (artist.id)}
					<div class="feed-card-slot" use:flip.registerSlot={artist.id}>
						<MbWelcomeArtistItem
							{artist}
							selected={selectedSet.has(artist.id)}
							{interactive}
							eager={idx < 6}
							onToggle={onToggleArtist}
						/>
					</div>
				{/each}
			</div>
		{/snippet}

		{#snippet skeleton()}
			<div class="artist-grid is-mobile">
				{#each MB_SKELETON_INDICES as idx (idx)}
					<MbArtistSkeleton index={idx} />
				{/each}
			</div>
		{/snippet}
	</CatalogFeedView>
</section>

<style>
	.mb-welcome-grid-area {
		width: 100%;
		padding: 0.9rem var(--content-padding-x-mobile) 2rem;
		box-sizing: border-box;
	}

	.artist-grid {
		display: grid;
		width: 100%;
		align-items: start;
	}

	.artist-grid.is-mobile {
		grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
		column-gap: 1.375rem;
		row-gap: 2.25rem;
	}

	.feed-card-slot {
		min-width: 0;
		contain: layout style;
	}
</style>
