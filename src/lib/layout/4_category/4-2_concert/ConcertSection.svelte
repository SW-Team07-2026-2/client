<script lang="ts">
	import { isMobile } from '#lib/common/logic';
	import type { MainSectionDescriptor } from '../../2_main_section/logic/sectionRegistry';
	import CatalogFeedView from '../_shared/design/CatalogFeedView.svelte';
	import {
		prefetchDetailApi,
		prefetchDetailImage,
		scheduleTouchPrefetch
	} from '../_shared/logic/detailPrefetch';
	import { ConcertCategoryController } from './logic/concertCategory.svelte';
	import MbConcertItem from './design/MbConcertItem.svelte';
	import MbConcertSkeleton from './design/MbConcertSkeleton.svelte';
	import PcConcertItem from './design/PcConcertItem.svelte';
	import PcConcertSkeleton from './design/PcConcertSkeleton.svelte';

	interface Props {
		section: MainSectionDescriptor;
		active: boolean;
	}

	const PC_SKELETON_INDICES = Array.from({ length: 12 }, (_, i) => i);
	const MB_SKELETON_INDICES = Array.from({ length: 8 }, (_, i) => i);

	let { section, active }: Props = $props();

	const controller = new ConcertCategoryController();
	const mobile = $derived(isMobile.current);

	$effect(() => {
		controller.sync(active);
	});
</script>

<!-- 4-2_concert 목록 섹션: 공연 그리드(CatalogFeedView) -->
<div class="concert-section" data-category="concert" data-active={active ? 'true' : 'false'}>
	<CatalogFeedView
		category="concert"
		label={section.label}
		{active}
		feed={controller.feed}
		emptyTitle={controller.emptyTitle}
		emptyDescription={controller.emptyDescription}
	>
		{#snippet content({ interactive })}
			<div class="concert-grid" class:is-mobile={mobile} class:is-pc={!mobile}>
				{#each controller.feed.items as concert, idx (concert.id)}
					{@const eager = idx < (mobile ? 6 : 8)}
					<div
						class="feed-card-slot"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType !== 'mouse') return;
							prefetchDetailApi(`/api/concerts/${concert.id}`);
							prefetchDetailImage(concert.posterUrl);
						}}
						onpointerdown={(e) => {
							if (e.pointerType === 'mouse') return;
							scheduleTouchPrefetch(e, () => {
								prefetchDetailApi(`/api/concerts/${concert.id}`);
								prefetchDetailImage(concert.posterUrl);
							});
						}}
					>
						{#if mobile}
							<MbConcertItem {concert} {eager} {interactive} onSelect={controller.selectConcert} />
						{:else}
							<PcConcertItem {concert} {eager} {interactive} onSelect={controller.selectConcert} />
						{/if}
					</div>
				{/each}
			</div>
		{/snippet}

		{#snippet skeleton()}
			<div class="concert-grid" class:is-mobile={mobile} class:is-pc={!mobile}>
				{#if mobile}
					{#each MB_SKELETON_INDICES as idx (idx)}
						<MbConcertSkeleton index={idx} />
					{/each}
				{:else}
					{#each PC_SKELETON_INDICES as idx (idx)}
						<PcConcertSkeleton index={idx} />
					{/each}
				{/if}
			</div>
		{/snippet}
	</CatalogFeedView>
</div>

<style>
	.concert-section {
		width: 100%;
	}

	.concert-grid {
		display: grid;
		width: 100%;
		align-items: start;
	}

	.concert-grid.is-pc {
		grid-template-columns: repeat(auto-fill, minmax(var(--pc-catalog-card-min-width, 180px), 1fr));
		column-gap: var(--pc-catalog-column-gap, 1.85rem);
		row-gap: 2.35rem;
	}

	.concert-grid.is-mobile {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		column-gap: 0.85rem;
		row-gap: 1.65rem;
	}

	.feed-card-slot {
		min-width: 0;
	}

	.concert-grid.is-pc .feed-card-slot {
		contain: layout style;
	}

	.concert-grid.is-mobile .feed-card-slot {
		content-visibility: auto;
		contain-intrinsic-size: auto 310px;
	}
</style>
