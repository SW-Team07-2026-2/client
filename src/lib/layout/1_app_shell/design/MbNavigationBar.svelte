<script lang="ts">
	import { tick, untrack } from 'svelte';
	import FdDiv from '#lib/common/design/fluid/FdDiv.svelte';
	import {
		NavAlbumIcon,
		NavArtistIcon,
		NavConcertIcon,
		NavGoodsIcon,
		NavUserIcon
	} from '#lib/common/design/icon';
	import { FluidSetting } from '#lib/common/type/fluid';
	import type { AppShellMobileNavItem } from '../logic/appShell.svelte';
	import { MbNavScrubController } from '../logic/mbNavScrub.svelte';

	interface Props {
		items: readonly AppShellMobileNavItem[];
		selectedValue: string;
		onSelect?: (nextValue: string) => void;
		onActiveReselect?: (currentValue: string) => void;
	}

	let { items, selectedValue, onSelect, onActiveReselect }: Props = $props();

	const scrub = new MbNavScrubController(untrack(() => selectedValue), {
		getItems: () => items,
		onSelect: (nextValue) => onSelect?.(nextValue),
		onActiveReselect: (currentValue) => onActiveReselect?.(currentValue)
	});

	const pillSetting = new FluidSetting({
		radius: 999,
		reach: 0,
		bulge: 0,
		bulgeReactive: false,
		hoverReactive: false,
		clickReactive: false,
		layers: 2,
		layerGap: 2.3,
		waveAmp: 2.4,
		color: 'var(--white-2)',
		hoverColor: 'var(--white-2)',
		pressColor: 'var(--white-2)',
		waveColor: 'var(--white-3)',
		borderWidth: 0,
		pauseWhenIdle: false
	});

	const indicatorInset = pillSetting.computedInset;

	$effect(() => {
		const next = selectedValue;
		void items.length;
		void tick().then(() => {
			scrub.syncSelectedValue(next);
		});
	});

	function bindTrack(node: HTMLDivElement) {
		const detach = scrub.attachTrack(node);
		return {
			destroy() {
				detach();
			}
		};
	}

	function bindButton(node: HTMLButtonElement, index: number) {
		scrub.registerButton(index, node);
		return {
			destroy() {
				scrub.registerButton(index, undefined);
			}
		};
	}
</script>

<!-- 모바일 플로팅 알약형 글래스 네비게이션 바 (전용 선택 영역 드래그 스크러빙 + FdDiv 유체 알약) -->
<nav class="mobile-floating-dock" aria-label="하단 네비게이션" data-sveltekit-noscroll>
	<div class="mobile-dock-pill" data-no-page-swipe>
		<div
			use:bindTrack
			class="mb-dock-track"
			class:is-dragging={scrub.isDragging}
			role="tablist"
			aria-label="카테고리 선택"
		>
			{#if scrub.indicator.ready}
				<div
					class="mb-dock-indicator"
					aria-hidden="true"
					style:left="{scrub.indicator.x - indicatorInset}px"
					style:top="{scrub.indicator.y - indicatorInset}px"
					style:width="{scrub.indicator.width + indicatorInset * 2}px"
					style:height="{scrub.indicator.height + indicatorInset * 2}px"
				>
					<FdDiv
						setting={pillSetting}
						fullWidth={true}
						staticFrontWave={true}
						class="mb-dock-fd-wrap"
						bodyClass="mb-dock-fd-body"
					/>
				</div>
			{/if}

			{#each items as item, idx (item.value)}
				{@const isActive = item.value === scrub.activeValue}
				<button
					use:bindButton={idx}
					type="button"
					role="tab"
					aria-selected={isActive}
					aria-label={item.label}
					data-ai-target="nav-{item.icon}"
					class="mb-dock-btn mobile-dock-btn"
					class:is-active={isActive}
					onclick={(e) => scrub.handleButtonClick(e, item.value)}
				>
					<span class="mobile-icon" aria-hidden="true">
						{#if item.value === '/mypage'}
							<NavUserIcon active={isActive} size={21} />
						{:else if item.value === '/artist'}
							<NavArtistIcon active={isActive} size={21} />
						{:else if item.value === '/concert'}
							<NavConcertIcon active={isActive} size={21} />
						{:else if item.value === '/album'}
							<NavAlbumIcon active={isActive} size={21} />
						{:else if item.value === '/goods'}
							<NavGoodsIcon active={isActive} size={21} />
						{/if}
					</span>
				</button>
			{/each}
		</div>
	</div>
</nav>

<style>
	.mobile-floating-dock {
		position: fixed;
		left: 0;
		right: 0;
		bottom: calc(14px + env(safe-area-inset-bottom, 0px));
		z-index: 50;
		padding: 0 var(--content-padding-x-mobile);
		display: flex;
		justify-content: center;
		pointer-events: none;
	}

	.mobile-dock-pill {
		pointer-events: auto;
		width: min(100%, 340px);
		height: 56px;
		padding: 6px;
		box-sizing: border-box;
		border-radius: 999px;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		border: var(--thin-border);
		box-shadow: 0 12px 32px color-mix(in srgb, var(--bg) 55%, transparent);
	}

	.mb-dock-track {
		position: relative;
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		isolation: isolate;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}

	.mb-dock-indicator {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 0;
		pointer-events: none;
		transition:
			left 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			top 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			width 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			height 0.32s cubic-bezier(0.22, 1, 0.36, 1);
		will-change: left, top, width, height;
	}

	.mb-dock-track.is-dragging .mb-dock-indicator {
		transition: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.mb-dock-indicator {
			transition: none;
		}
	}

	:global(.fd-wrap.mb-dock-fd-wrap) {
		width: 100%;
		height: 100%;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
	}

	:global(.fd-wrap.mb-dock-fd-wrap .fd-body.mb-dock-fd-body) {
		width: 100%;
		height: 100%;
		padding: 0;
		min-width: 0;
		min-height: 0;
	}

	.mb-dock-btn {
		position: relative;
		z-index: 1;
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0;
		margin: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
		transition:
			color 0.2s ease,
			transform 0.16s ease;
	}

	.mb-dock-btn.is-active {
		color: var(--bg);
	}

	.mb-dock-track:not(.is-dragging) .mb-dock-btn:active {
		transform: scale(0.94);
	}

	.mobile-icon {
		width: 21px;
		height: 21px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}
</style>
