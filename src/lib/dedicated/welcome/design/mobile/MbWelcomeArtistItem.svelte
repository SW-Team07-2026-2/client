<script lang="ts">
	import { scrollReveal } from '#lib/common/logic';
	import FdImage from '#lib/common/design/fluid/FdImage.svelte';
	import type { ArtistItem } from '../../welcome';

	const MB_WELCOME_FD_SETTING = { bulgeReactive: false };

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

	let inViewport = $state(true);
	const isActive = $derived(interactive && !disabled && selected);

	function handleToggle() {
		if (disabled || !interactive) return;
		onToggle?.(artist, !selected);
	}
</script>

<!-- 컴팩트(모바일) 전용 웰컴 아티스트 선택 카드 (선택 시 PC와 동일한 웨이브 활성화 · 스크롤 진입/이탈 모션, 순수 렌더링) -->
<article
	use:scrollReveal={{
		topMargin: 120,
		bottomMargin: 24,
		onChange: (st) => {
			inViewport = st === 'visible';
		}
	}}
	class="mb-welcome-artist-item mb-scroll-reveal"
	class:is-active={isActive}
	class:is-selected={selected}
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
			setting={MB_WELCOME_FD_SETTING}
			disableWave={false}
			active={isActive && inViewport}
			{disabled}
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
	.mb-welcome-artist-item {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
		padding: 0;
		box-sizing: border-box;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}

	.mb-welcome-artist-item.is-active {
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
		transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-welcome-artist-item.is-selected .artist-stage {
		transform: scale(1.03);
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
		width: 22px;
		height: 22px;
		border-radius: 999px;
		background: var(--white);
		color: var(--bg);
		box-shadow:
			0 0 10px color-mix(in srgb, var(--white) 46%, transparent),
			0 0 0 2px var(--bg);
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
			transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1),
			opacity 0.2s ease;
	}

	.check-icon {
		width: 12px;
		height: 12px;
	}

	.artist-footer {
		position: relative;
		z-index: 2;
		width: 100%;
		margin-top: -0.2rem;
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
		transition: color 0.2s ease;
	}

	.mb-welcome-artist-item.is-selected .artist-name-btn {
		color: var(--white);
	}

	.artist-name {
		display: block;
		font-size: 0.94rem;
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
