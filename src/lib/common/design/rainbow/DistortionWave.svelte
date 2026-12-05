<script lang="ts">
	import { onDestroy, onMount, untrack, type Snippet } from 'svelte';
	import {
		WaveController,
		type DistortionWaveHandle,
		type PlayOptions,
		type WaveOptions
	} from 'distortion-waves';
	import { captureWithBorders } from './capture';

	type StyleRecord = Record<string, string | number | undefined>;

	type Props = WaveOptions & {
		children: Snippet;
		revealedContent?: Snippet;
		overlay?: Snippet;
		class?: string;
		className?: string;
		style?: string | StyleRecord;
	};

	const UNITLESS_PROPS = new Set([
		'opacity',
		'zIndex',
		'fontWeight',
		'lineHeight',
		'flex',
		'flexGrow',
		'flexShrink',
		'order',
		'zoom',
		'scale'
	]);

	function serializeStyle(style?: string | StyleRecord): string {
		const base = 'display: grid; isolation: isolate;';
		if (!style) return base;
		if (typeof style === 'string') return `${base} ${style}`;
		const parts: string[] = [base];
		for (const [key, val] of Object.entries(style)) {
			if (val === undefined || val === null) continue;
			const cssKey = key.startsWith('--')
				? key
				: key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
			const cssVal =
				typeof val === 'number' && val !== 0 && !UNITLESS_PROPS.has(key) && !key.startsWith('--')
					? `${val}px`
					: String(val);
			parts.push(`${cssKey}: ${cssVal};`);
		}
		return parts.join(' ');
	}

	let {
		children,
		revealedContent,
		overlay,
		class: klass = '',
		className = '',
		style,
		revealed,
		type,
		source,
		focus,
		waveStyle,
		palette,
		scale,
		cornerRadius,
		scrub,
		capture,
		live,
		prewarm,
		resolution,
		reducedMotion,
		onFinish
	}: Props = $props();

	let rootEl = $state<HTMLDivElement | null>(null);
	let contentEl = $state<HTMLDivElement | null>(null);
	let revealedEl = $state<HTMLDivElement | null>(null);
	let controller = $state.raw<WaveController | null>(null);

	const initialRevealed = untrack(() => Boolean(revealed));
	const rootStyle = $derived(serializeStyle(style));

	onMount(() => {
		if (!rootEl || !contentEl) return;
		const ctrl = new WaveController(rootEl, contentEl, revealedEl);
		controller = ctrl;
		return () => {
			ctrl.destroy();
			if (controller === ctrl) controller = null;
		};
	});

	$effect(() => {
		const ctrl = controller;
		if (!ctrl) return;
		ctrl.setRevealedLayer(revealedEl);
		ctrl.update({
			revealed,
			type,
			source,
			focus,
			waveStyle: $state.snapshot(waveStyle),
			palette,
			scale,
			cornerRadius,
			scrub,
			capture: capture ?? captureWithBorders,
			live,
			prewarm,
			resolution,
			reducedMotion,
			onFinish
		});
	});

	onDestroy(() => {
		controller?.destroy();
		controller = null;
	});

	export function play(options?: PlayOptions) {
		return controller?.play(options);
	}
	export function reverse() {
		return controller?.reverse();
	}
	export function reset() {
		return controller?.reset();
	}
	export function prepare(): ReturnType<DistortionWaveHandle['prepare']> {
		return controller?.prepare() ?? Promise.resolve();
	}
</script>

<div
	bind:this={rootEl}
	data-distortion-wave=""
	class={`${klass} ${className}`.trim()}
	style={rootStyle}
>
	<div
		bind:this={contentEl}
		data-dw-layer="content"
		style={revealedContent && initialRevealed
			? 'grid-area: 1 / 1; min-width: 0; min-height: 0; isolation: isolate; opacity: 0; pointer-events: none;'
			: 'grid-area: 1 / 1; min-width: 0; min-height: 0; isolation: isolate;'}
	>
		{@render children()}
	</div>

	{#if revealedContent}
		<div
			bind:this={revealedEl}
			data-dw-layer="revealed"
			style={initialRevealed
				? 'grid-area: 1 / 1; min-width: 0; min-height: 0; isolation: isolate;'
				: 'grid-area: 1 / 1; min-width: 0; min-height: 0; isolation: isolate; opacity: 0; pointer-events: none;'}
		>
			{@render revealedContent()}
		</div>
	{/if}

	{#if overlay}
		<div
			data-dw-layer="overlay"
			data-dw-skip=""
			class="dw-overlay-layer"
			style="grid-area: 1 / 1; min-width: 0; min-height: 0; position: relative; z-index: 2; pointer-events: none;"
		>
			{@render overlay()}
		</div>
	{/if}
</div>

<style>
	:global([data-dw-layer='overlay']) > :global(*) {
		pointer-events: auto;
	}
</style>
