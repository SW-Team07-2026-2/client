<script lang="ts">
	import { isMobile } from '#lib/common/logic';
	import type { ArtistItem } from './welcome';
	import PcWelcomeArtistItem from './design/pc/PcWelcomeArtistItem.svelte';
	import MbWelcomeArtistItem from './design/mobile/MbWelcomeArtistItem.svelte';

	interface Props {
		artist: ArtistItem;
		selected?: boolean;
		interactive?: boolean;
		disabled?: boolean;
		onToggle?: (artist: ArtistItem, nextSelected: boolean) => void;
	}

	let {
		artist,
		selected = false,
		interactive = true,
		disabled = false,
		onToggle
	}: Props = $props();
</script>

{#if isMobile.current}
	<MbWelcomeArtistItem {artist} {selected} {interactive} {disabled} {onToggle} />
{:else}
	<PcWelcomeArtistItem {artist} {selected} {interactive} {disabled} {onToggle} />
{/if}
