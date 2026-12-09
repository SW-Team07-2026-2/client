<script lang="ts">
	import { scrollReveal } from '#lib/common/logic';
	import { formatAlbumPriceRange } from '#lib/common/catalog/albums';
	import {
		markImageCorsBlocked,
		resolveImageCrossOrigin
	} from '#lib/common/design/fluid/imageColor';
	import type { AlbumCardGroup, AlbumSelectPayload } from '../logic/albumCategory.svelte';

	interface Props {
		group: AlbumCardGroup;
		/** true면 가로 레일용 세로 카드 레이아웃 (이미지 좌상단 품절 · 우하단 제목/아티스트 · 하단 형태/가격) */
		vertical?: boolean;
		interactive?: boolean;
		eager?: boolean;
		onSelect?: (payload: AlbumSelectPayload) => void;
	}

	let { group, vertical = false, interactive = true, eager = false, onSelect }: Props = $props();

	let pressed = $state(false);
	let useCorsFallback = $state(false);

	const coverUrl = $derived(group.frontCoverUrl);
	const isSoldOut = $derived(group.isSoldOut);
	const aiCardAliases = $derived(
		Array.from(
			new Set([
				...(group.albumId != null ? [`/album/${group.albumId}`] : []),
				...group.mediaItems.map((m) => `/album/${m.id}`)
			])
		)
			.filter((path) => path !== `/album/${group.routeId}`)
			.join(',')
	);
	const imgCrossOrigin = $derived<'anonymous' | undefined>(
		!coverUrl || useCorsFallback ? undefined : resolveImageCrossOrigin(coverUrl)
	);
	const imgRenderKey = $derived(`${coverUrl}|${imgCrossOrigin ?? 'nocors'}`);

	$effect(() => {
		void coverUrl;
		useCorsFallback = false;
	});

	function handleCoverError() {
		if (imgCrossOrigin === 'anonymous' && coverUrl) {
			markImageCorsBlocked(coverUrl);
			useCorsFallback = true;
		}
	}

	$effect(() => {
		if (!interactive) {
			pressed = false;
		}
	});

	function handleSelect() {
		onSelect?.({ group });
	}
</script>

<!-- 모바일 전용 앨범 카드 (기본: 가로 행 / vertical: 세로 레일 카드 · 이미지 좌상단 품절 · 우하단 제목/아티스트 · 하단 형태/가격, 순수 렌더링) -->
<article
	use:scrollReveal
	class="mb-album-item mb-scroll-reveal"
	class:is-vertical={vertical}
	class:is-pressed={interactive && pressed}
	class:is-sold-out={isSoldOut}
>
	<button
		type="button"
		class="album-row-btn"
		aria-label={`${group.title} - ${group.artistName}`}
		onpointerdown={() => {
			pressed = true;
		}}
		onpointerup={() => {
			pressed = false;
		}}
		onpointercancel={() => {
			pressed = false;
		}}
		onpointerleave={() => {
			pressed = false;
		}}
		data-ai-card={`/album/${group.routeId}`}
		data-ai-album-id={group.albumId != null ? String(group.albumId) : undefined}
		data-ai-card-aliases={aiCardAliases || undefined}
		onclick={handleSelect}
	>
		<!-- 1:1 앨범 커버 -->
		<div class="album-thumb">
			{#if coverUrl}
				{#key imgRenderKey}
					<img
						class="album-cover-img"
						src={coverUrl}
						alt={group.title}
						crossorigin={imgCrossOrigin}
						loading={eager ? 'eager' : 'lazy'}
						decoding="async"
						onerror={handleCoverError}
					/>
				{/key}
			{:else}
				<div class="album-cover-fallback" aria-hidden="true"></div>
			{/if}

			{#if vertical}
				{#if isSoldOut}
					<span class="album-thumb-soldout-badge">품절</span>
				{/if}
				<div class="album-thumb-overlay">
					<h3 class="album-overlay-title">{group.title}</h3>
					{#if group.artistName}
						<p class="album-overlay-artist">{group.artistName}</p>
					{/if}
				</div>
			{/if}
		</div>

		{#if vertical}
			<!-- 세로 모드 하단: 형태 정보 · 가격 -->
			{#if group.formatPrices.length > 0}
				<div class="album-meta-list">
					{#each group.formatPrices as row (row.format)}
						{@const rowPrice = formatAlbumPriceRange(row.minPrice, row.maxPrice)}
						<div class="album-meta-row" class:is-row-soldout={row.soldOut}>
							<span class="album-format">{row.format}</span>
							{#if rowPrice}
								<span class="album-price">{rowPrice}</span>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		{:else}
			<!-- 가로 모드 우측: 상단 앨범명·아티스트명(+우상단 품절 뱃지) / 하단 형태·가격 -->
			<div class="album-body">
				<div class="album-head">
					<div class="album-head-top">
						<h3 class="album-title">{group.title}</h3>
						{#if isSoldOut}
							<span class="album-soldout-badge">품절</span>
						{/if}
					</div>
					{#if group.artistName}
						<p class="album-artist">{group.artistName}</p>
					{/if}
				</div>

				{#if group.formatPrices.length > 0}
					<div class="album-meta-list">
						{#each group.formatPrices as row (row.format)}
							{@const rowPrice = formatAlbumPriceRange(row.minPrice, row.maxPrice)}
							<div class="album-meta-row" class:is-row-soldout={row.soldOut}>
								<span class="album-format">{row.format}</span>
								{#if rowPrice}
									<span class="album-price">{rowPrice}</span>
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
	</button>
</article>

<style>
	.mb-album-item {
		width: 100%;
		box-sizing: border-box;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}

	.album-row-btn {
		width: 100%;
		padding: 0.72rem 0.25rem;
		margin: 0;
		border: none;
		border-bottom: var(--thin-border);
		background: transparent;
		font: inherit;
		text-align: left;
		color: inherit;
		cursor: pointer;
		outline: none;
		display: flex;
		align-items: stretch;
		gap: 0.9rem;
		box-sizing: border-box;
		transition:
			transform 0.2s cubic-bezier(0.22, 1, 0.36, 1),
			background-color 0.18s ease;
	}

	.mb-album-item.is-pressed .album-row-btn {
		transform: scale(0.985);
		background: color-mix(in srgb, var(--surface) 50%, transparent);
		border-radius: 12px;
	}

	.album-thumb {
		position: relative;
		width: 138px;
		height: 138px;
		flex-shrink: 0;
		border-radius: 12px;
		overflow: hidden;
		background: var(--surface);
	}

	.album-cover-img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}

	.album-cover-fallback {
		width: 100%;
		height: 100%;
		background: linear-gradient(145deg, var(--surface-2), var(--surface-dim));
	}

	.mb-album-item.is-sold-out .album-cover-img {
		opacity: 0.58;
	}

	.album-body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 0.45rem;
		padding: 0.1rem 0;
	}

	.album-head {
		display: flex;
		flex-direction: column;
		gap: 0.16rem;
		min-width: 0;
	}

	.album-head-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
		min-width: 0;
	}

	.album-soldout-badge {
		flex-shrink: 0;
		padding: 0.18rem 0.56rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.75rem;
		font-weight: var(--fw-semibold);
		line-height: 1.25;
		letter-spacing: 0.02em;
	}

	.album-title {
		margin: 0;
		font-size: 1.06rem;
		font-weight: var(--fw-bold);
		line-height: 1.32;
		letter-spacing: -0.02em;
		color: var(--white);
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		word-break: keep-all;
	}

	.album-artist {
		margin: 0;
		font-size: 0.88rem;
		font-weight: var(--fw-medium);
		line-height: 1.3;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.album-meta-list {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
	}

	.album-meta-row {
		display: flex;
		align-items: center;
		gap: 0.44rem;
	}

	.album-meta-row.is-row-soldout {
		opacity: 0.52;
	}

	.album-meta-row.is-row-soldout .album-format,
	.album-meta-row.is-row-soldout .album-price {
		text-decoration: line-through;
	}

	.album-format {
		padding: 0.12rem 0.48rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white-3);
		font-size: 0.76rem;
		font-weight: var(--fw-medium);
		line-height: 1.2;
	}

	.album-price {
		font-size: 0.92rem;
		font-weight: var(--fw-semibold);
		color: var(--fg);
		letter-spacing: -0.01em;
	}

	/* ── 세로 모드 (가로 스크롤 레일 전용) ── */
	.mb-album-item.is-vertical .album-row-btn {
		flex-direction: column;
		gap: 0.55rem;
		padding: 0;
		border-bottom: none;
	}

	.mb-album-item.is-vertical.is-pressed .album-row-btn {
		background: transparent;
		border-radius: 0;
	}

	.mb-album-item.is-vertical .album-thumb {
		width: 100%;
		height: auto;
		aspect-ratio: 1 / 1;
		border-radius: 14px;
	}

	.album-thumb-soldout-badge {
		position: absolute;
		top: 0.5rem;
		left: 0.5rem;
		z-index: 2;
		padding: 0.18rem 0.5rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--bg) 78%, transparent);
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
		color: var(--muted);
		font-size: 0.68rem;
		font-weight: var(--fw-bold);
		line-height: 1.25;
		letter-spacing: 0.02em;
	}

	.album-thumb-overlay {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 2;
		padding: 1.6rem 0.6rem 0.55rem;
		background: linear-gradient(
			to top,
			color-mix(in srgb, var(--bg) 90%, transparent) 0%,
			color-mix(in srgb, var(--bg) 48%, transparent) 58%,
			transparent 100%
		);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		text-align: left;
		gap: 0.12rem;
		pointer-events: none;
	}

	.album-overlay-title {
		margin: 0;
		max-width: 100%;
		font-size: 0.88rem;
		font-weight: var(--fw-bold);
		line-height: 1.26;
		letter-spacing: -0.02em;
		color: var(--white);
		display: -webkit-box;
		line-clamp: 2;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		word-break: keep-all;
		text-shadow: 0 1px 6px color-mix(in srgb, var(--bg) 85%, transparent);
	}

	.album-overlay-artist {
		margin: 0;
		max-width: 100%;
		font-size: 0.74rem;
		font-weight: var(--fw-medium);
		line-height: 1.25;
		color: var(--white-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		text-shadow: 0 1px 4px color-mix(in srgb, var(--bg) 85%, transparent);
	}

	.mb-album-item.is-vertical .album-meta-list {
		gap: 0.24rem;
		padding: 0 0.1rem;
	}

	.mb-album-item.is-vertical .album-meta-row {
		gap: 0.36rem;
		min-width: 0;
	}

	.mb-album-item.is-vertical .album-format {
		padding: 0.1rem 0.42rem;
		font-size: 0.7rem;
		flex-shrink: 0;
	}

	.mb-album-item.is-vertical .album-price {
		font-size: 0.8rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (prefers-reduced-motion: reduce) {
		.album-row-btn {
			transition: none;
		}
	}
</style>
