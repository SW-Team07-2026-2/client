<script lang="ts">
	import type { CatalogArtist } from '#lib/common/catalog/artists';
	import type { CatalogConcert } from '#lib/common/catalog/concerts';
	import type { CatalogGoods } from '#lib/common/catalog/goods';
	import { ChevronRightIcon } from '#lib/common/design/icon';
	import { HorizontalItemRail } from '#lib/common/design/rail';
	import MbArtistItem from '../../4-1_artist/design/MbArtistItem.svelte';
	import PcArtistItem from '../../4-1_artist/design/PcArtistItem.svelte';
	import type { ArtistSelectPayload } from '../../4-1_artist/logic/artistCategory.svelte';
	import MbConcertItem from '../../4-2_concert/design/MbConcertItem.svelte';
	import PcConcertItem from '../../4-2_concert/design/PcConcertItem.svelte';
	import type { ConcertSelectPayload } from '../../4-2_concert/logic/concertCategory.svelte';
	import MbAlbumItem from '../../4-3_album/design/MbAlbumItem.svelte';
	import PcAlbumItem from '../../4-3_album/design/PcAlbumItem.svelte';
	import type { AlbumCardGroup, AlbumSelectPayload } from '../../4-3_album/logic/albumCategory.svelte';
	import MbGoodsItem from '../../4-4_merch/design/MbGoodsItem.svelte';
	import PcGoodsItem from '../../4-4_merch/design/PcGoodsItem.svelte';
	import type { GoodsSelectPayload } from '../../4-4_merch/logic/goodsCategory.svelte';

	interface CommonRailProps {
		title: string;
		mobile: boolean;
		/** 10개 초과 아이템 존재 시 헤더 우측에 "더 보기" 버튼 표시 */
		hasMore?: boolean;
		moreLabel?: string;
		onMore?: () => void;
	}

	type Props =
		| (CommonRailProps & {
				kind: 'artist';
				items: readonly CatalogArtist[];
				isArtistFollowing?: (artistId: number) => boolean;
				isArtistFollowPending?: (artistId: number) => boolean;
				onFollowToggle?: (artist: CatalogArtist, nextFollowing: boolean) => void;
				onSelectArtist: (payload: ArtistSelectPayload) => void;
				onPrefetchArtist?: (artist: CatalogArtist) => void;
		  })
		| (CommonRailProps & {
				kind: 'concert';
				items: readonly CatalogConcert[];
				onSelectConcert: (payload: ConcertSelectPayload) => void;
				onPrefetchConcert?: (concert: CatalogConcert) => void;
		  })
		| (CommonRailProps & {
				kind: 'album';
				items: readonly AlbumCardGroup[];
				onSelectAlbum: (payload: AlbumSelectPayload) => void;
				onPrefetchAlbum?: (group: AlbumCardGroup) => void;
		  })
		| (CommonRailProps & {
				kind: 'goods';
				items: readonly CatalogGoods[];
				isGoodsCartLoading?: (goodsId: number) => boolean;
				isGoodsCartCompleted?: (goodsId: number) => boolean;
				onQuickAddToCart?: (goods: CatalogGoods) => void;
				onSelectGoods: (payload: GoodsSelectPayload) => void;
				onPrefetchGoods?: (goods: CatalogGoods) => void;
		  });

	let props: Props = $props();
	const showMoreButton = $derived(Boolean(props.hasMore && props.onMore));
	const resolvedMoreLabel = $derived(props.moreLabel ?? '더 보기');

	function triggerIntentPrefetch(e: PointerEvent, cb?: () => void) {
		if (!cb) return;
		if (e.pointerType === 'mouse') {
			cb();
			return;
		}
		const sx = e.clientX;
		const sy = e.clientY;
		const pid = e.pointerId;
		let done = false;
		const cleanup = () => {
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onCancel);
		};
		const fire = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			cleanup();
			cb();
		};
		const cancel = () => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			cleanup();
		};
		const onMove = (ev: PointerEvent) => {
			if (ev.pointerId === pid && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) cancel();
		};
		const onUp = (ev: PointerEvent) => {
			if (ev.pointerId === pid) fire();
		};
		const onCancel = (ev: PointerEvent) => {
			if (ev.pointerId === pid) cancel();
		};
		const timer = setTimeout(fire, 45);
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('pointerup', onUp, { passive: true });
		window.addEventListener('pointercancel', onCancel, { passive: true });
	}
</script>

{#snippet moreAction()}
	{#if showMoreButton && props.onMore}
		<button
			type="button"
			class="rail-more-btn"
			onclick={props.onMore}
			aria-label="{props.title} {resolvedMoreLabel}"
		>
			<span>{resolvedMoreLabel}</span>
			<ChevronRightIcon size={14} />
		</button>
	{/if}
{/snippet}

<!-- 상세 페이지 하단 공용 카테고리 가로 추천/관련 아이템 레일 (기존 카테고리 아이템 그대로 재사용, 순수 렌더링) -->
{#if props.items.length > 0}
	<div class="related-rail-section">
		{#if props.kind === 'artist'}
			{@const handleSelect = props.onSelectArtist}
			{@const handlePrefetch = props.onPrefetchArtist}
			{@const isFollowing = props.isArtistFollowing}
			{@const isFollowPending = props.isArtistFollowPending}
			{@const handleFollowToggle = props.onFollowToggle}
			<HorizontalItemRail
				title={props.title}
				headerAction={showMoreButton ? moreAction : undefined}
				items={props.items}
				getKey={(it) => it.id}
				itemWidth={props.mobile ? '138px' : '176px'}
				gap={props.mobile ? '0.85rem' : '1.35rem'}
				safePadY="26px"
				safePadX={props.mobile ? '12px' : '22px'}
			>
				{#snippet item(artist, idx)}
					<div
						class="rail-item-slot"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType === 'mouse') handlePrefetch?.(artist);
						}}
						onpointerdown={(e) => {
							if (e.pointerType !== 'mouse' && handlePrefetch) {
								triggerIntentPrefetch(e, () => handlePrefetch(artist));
							}
						}}
					>
						{#if props.mobile}
							<MbArtistItem
								{artist}
								eager={idx < 3}
								following={isFollowing?.(artist.id) ?? false}
								followLoading={isFollowPending?.(artist.id) ?? false}
								interactive={true}
								onFollowToggle={handleFollowToggle}
								onSelect={handleSelect}
							/>
						{:else}
							<PcArtistItem
								{artist}
								eager={idx < 3}
								following={isFollowing?.(artist.id) ?? false}
								followLoading={isFollowPending?.(artist.id) ?? false}
								interactive={true}
								onFollowToggle={handleFollowToggle}
								onSelect={handleSelect}
							/>
						{/if}
					</div>
				{/snippet}
			</HorizontalItemRail>
		{:else if props.kind === 'concert'}
			{@const handleSelect = props.onSelectConcert}
			{@const handlePrefetch = props.onPrefetchConcert}
			<HorizontalItemRail
				title={props.title}
				headerAction={showMoreButton ? moreAction : undefined}
				items={props.items}
				getKey={(it) => it.id}
				itemWidth={props.mobile ? '156px' : '206px'}
				gap={props.mobile ? '0.85rem' : '1.45rem'}
				safePadY="26px"
				safePadX={props.mobile ? '12px' : '30px'}
			>
				{#snippet item(concert, idx)}
					<div
						class="rail-item-slot"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType === 'mouse') handlePrefetch?.(concert);
						}}
						onpointerdown={(e) => {
							if (e.pointerType !== 'mouse' && handlePrefetch) {
								triggerIntentPrefetch(e, () => handlePrefetch(concert));
							}
						}}
					>
						{#if props.mobile}
							<MbConcertItem {concert} eager={idx < 3} interactive={true} onSelect={handleSelect} />
						{:else}
							<PcConcertItem {concert} eager={idx < 3} interactive={true} onSelect={handleSelect} />
						{/if}
					</div>
				{/snippet}
			</HorizontalItemRail>
		{:else if props.kind === 'album'}
			{@const handleSelect = props.onSelectAlbum}
			{@const handlePrefetch = props.onPrefetchAlbum}
			<HorizontalItemRail
				title={props.title}
				headerAction={showMoreButton ? moreAction : undefined}
				items={props.items}
				getKey={(it) => it.key}
				itemWidth={props.mobile ? '150px' : '188px'}
				gap={props.mobile ? '0.95rem' : '1.85rem'}
				safePadY={props.mobile ? '28px' : '48px'}
				safePadX={props.mobile ? '12px' : '36px'}
			>
				{#snippet item(group, idx)}
					<div
						class="rail-item-slot"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType === 'mouse') handlePrefetch?.(group);
						}}
						onpointerdown={(e) => {
							if (e.pointerType !== 'mouse' && handlePrefetch) {
								triggerIntentPrefetch(e, () => handlePrefetch(group));
							}
						}}
					>
						{#if props.mobile}
							<MbAlbumItem
								{group}
								eager={idx < 3}
								vertical={true}
								interactive={true}
								onSelect={handleSelect}
							/>
						{:else}
							<PcAlbumItem {group} eager={idx < 3} interactive={true} onSelect={handleSelect} />
						{/if}
					</div>
				{/snippet}
			</HorizontalItemRail>
		{:else if props.kind === 'goods'}
			{@const handleSelect = props.onSelectGoods}
			{@const handlePrefetch = props.onPrefetchGoods}
			{@const isCartLoading = props.isGoodsCartLoading}
			{@const isCartCompleted = props.isGoodsCartCompleted}
			{@const handleQuickCart = props.onQuickAddToCart}
			<HorizontalItemRail
				title={props.title}
				headerAction={showMoreButton ? moreAction : undefined}
				items={props.items}
				getKey={(it) => it.id}
				itemWidth={props.mobile ? '148px' : '186px'}
				gap={props.mobile ? '0.85rem' : '1.25rem'}
				safePadY="24px"
				safePadX={props.mobile ? '12px' : '20px'}
			>
				{#snippet item(goods, idx)}
					<div
						class="rail-item-slot"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType === 'mouse') handlePrefetch?.(goods);
						}}
						onpointerdown={(e) => {
							if (e.pointerType !== 'mouse' && handlePrefetch) {
								triggerIntentPrefetch(e, () => handlePrefetch(goods));
							}
						}}
					>
						{#if props.mobile}
							<MbGoodsItem
								{goods}
								eager={idx < 3}
								interactive={true}
								cartLoading={isCartLoading?.(goods.id) ?? false}
								cartCompleted={isCartCompleted?.(goods.id) ?? false}
								onSelect={handleSelect}
								onQuickAddToCart={handleQuickCart}
							/>
						{:else}
							<PcGoodsItem
								{goods}
								eager={idx < 3}
								interactive={true}
								cartLoading={isCartLoading?.(goods.id) ?? false}
								cartCompleted={isCartCompleted?.(goods.id) ?? false}
								onSelect={handleSelect}
								onQuickAddToCart={handleQuickCart}
							/>
						{/if}
					</div>
				{/snippet}
			</HorizontalItemRail>
		{/if}
	</div>
{/if}

<style>
	.related-rail-section {
		margin-top: 2.75rem;
		padding-top: 1.85rem;
		border-top: var(--thin-border);
		width: 100%;
	}

	.rail-item-slot {
		width: 100%;
		min-width: 0;
	}

	.rail-more-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.3rem 0.65rem 0.3rem 0.8rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		font-size: 0.84rem;
		font-weight: var(--fw-medium);
		letter-spacing: -0.01em;
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			color 0.16s ease,
			transform 0.16s ease;
	}

	.rail-more-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}

	.rail-more-btn:active {
		transform: scale(0.97);
	}
</style>
