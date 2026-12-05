<script lang="ts">
	import { scrollReveal } from '#lib/common/logic';
	import FdImage from '#lib/common/design/fluid/FdImage.svelte';
	import type { ArtistItem } from '../../welcome';

	interface Props {
		artist: ArtistItem;
		selected?: boolean;
		interactive?: boolean;
		disabled?: boolean;
		eager?: boolean;
		onToggle?: (artist: ArtistItem, nextSelected: boolean) => void;
	}

	let {
		artist,
		selected = false,
		interactive = true,
		disabled = false,
		eager = false,
		onToggle
	}: Props = $props();

	let cardHovered = $state(false);
	let imageHovered = $state(false);
	let focused = $state(false);
	let inViewport = $state(true);

	const isActive = $derived(
		interactive && !disabled && (selected || focused || cardHovered || imageHovered)
	);

	$effect(() => {
		if (!interactive) {
			cardHovered = false;
			imageHovered = false;
			focused = false;
		}
	});

	function handleToggle() {
		if (disabled || !interactive) return;
		onToggle?.(artist, !selected);
	}
</script>

<!-- PC 전용 웰컴 아티스트 선택 카드 (PcArtistItem과 동일한 1:1 프레임·스크롤 진입/이탈 모션, 순수 렌더링) -->
<article
	use:scrollReveal={{
		topMargin: 140,
		bottomMargin: 28,
		onChange: (st) => {
			inViewport = st === 'visible';
		}
	}}
	class="pc-welcome-artist-item scroll-reveal"
	class:is-active={isActive}
	class:is-selected={selected}
	onpointerenter={(e) => {
		if (e.pointerType === 'mouse') cardHovered = true;
	}}
	onpointerleave={() => {
		cardHovered = false;
	}}
	onpointercancel={() => {
		cardHovered = false;
	}}
	onfocusin={(e) => {
		if ((e.target as HTMLElement | null)?.matches?.(':focus-visible')) {
			focused = true;
		}
	}}
	onfocusout={(e) => {
		const nextTarget = e.relatedTarget as Node | null;
		if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
			focused = false;
		}
	}}
>
	<div
		class="artist-stage"
		role="button"
		tabindex={interactive && !disabled ? 0 : -1}
		aria-pressed={selected}
		aria-label={`${artist.name} ${selected ? '선택 해제' : '선택'}`}
		onclick={handleToggle}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				handleToggle();
			}
		}}
	>
		<span
			class="select-indicator-badge"
			class:is-visible={selected}
			aria-hidden="true"
		>
			<svg viewBox="0 0 16 16" fill="none" class="check-icon">
				<path
					d="M3.5 8.2L6.6 11.2L12.5 4.8"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		</span>

		<FdImage
			class="artist-fd-image"
			src={artist.image}
			alt={artist.name}
			loading={eager ? 'eager' : 'lazy'}
			decoding="async"
			objectPosition="50% 40%"
			disableWave={false}
			active={isActive && inViewport}
			{disabled}
			bind:hovered={imageHovered}
			fullWidth
		/>
	</div>

	<div class="artist-footer">
		<button
			type="button"
			class="artist-name-btn"
			tabindex="-1"
			{disabled}
			onclick={handleToggle}
		>
			<span class="artist-name">{artist.name}</span>
		</button>
	</div>
</article>

<style>
	.pc-welcome-artist-item {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		padding: 0;
		box-sizing: border-box;
		user-select: none;
	}

	.pc-welcome-artist-item.is-active {
		z-index: 20;
	}

	.artist-stage {
		position: relative;
		width: 100%;
		aspect-ratio: 1 / 1;
		cursor: pointer;
		outline: none;
		display: grid;
		place-items: center;
		transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-welcome-artist-item.is-selected .artist-stage {
		transform: scale(1.03);
	}

	.artist-stage:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--white) 75%, transparent);
		outline-offset: 6px;
		border-radius: 999px;
	}

	.artist-stage :global(.fd-image-wrap.artist-fd-image) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		z-index: 1;
	}

	.select-indicator-badge {
		position: absolute;
		top: 8.5%;
		right: 8.5%;
		width: 24px;
		height: 24px;
		border-radius: 999px;
		background: var(--white);
		color: var(--bg);
		box-shadow:
			0 0 12px color-mix(in srgb, var(--white) 48%, transparent),
			0 0 0 2.5px var(--bg);
		z-index: 4;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		opacity: 0;
		transform: scale(0.4);
		pointer-events: none;
		transition:
			transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.18s ease;
	}

	.select-indicator-badge.is-visible {
		opacity: 1;
		transform: scale(1);
		transition:
			transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1),
			opacity 0.2s ease;
	}

	.check-icon {
		width: 13px;
		height: 13px;
	}

	.artist-footer {
		position: relative;
		z-index: 2;
		width: 100%;
		margin-top: -0.25rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
	}

	.artist-name-btn {
		display: block;
		appearance: none;
		border: none;
		background: transparent;
		padding: 0;
		margin: 0;
		font: inherit;
		line-height: 1;
		cursor: pointer;
		color: var(--white-2);
		transition:
			transform 0.34s cubic-bezier(0.22, 1, 0.36, 1),
			color 0.25s ease;
		transform: translateY(0);
	}

	.pc-welcome-artist-item.is-active .artist-name-btn,
	.pc-welcome-artist-item.is-selected .artist-name-btn {
		transform: translateY(0.2rem);
		color: var(--white);
	}

	.artist-name {
		display: block;
		font-size: 1.02rem;
		font-weight: var(--fw-bold);
		letter-spacing: -0.02em;
		line-height: 1.35;
		text-align: center;
		word-break: keep-all;
	}

	@media (prefers-reduced-motion: reduce) {
		.artist-stage,
		.select-indicator-badge,
		.select-indicator-badge.is-visible,
		.artist-name-btn {
			transition: none;
		}
	}
</style>
