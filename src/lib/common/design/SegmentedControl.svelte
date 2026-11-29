<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';

	export interface SegmentedControlItem {
		id: string;
		label: string;
		disabled?: boolean;
	}

	interface Props {
		items: readonly SegmentedControlItem[];
		value: string;
		onChange?: (id: string) => void;
		ariaLabel?: string;
		class?: string;
	}

	let {
		items,
		value,
		onChange,
		ariaLabel = '옵션 선택',
		class: klass = ''
	}: Props = $props();

	interface SpringState {
		x: number;
		v: number;
		t: number;
	}

	const STIFFNESS = 300;
	const DAMPING = 20;

	const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

	function stepSpring(s: SpringState, dt: number, damping: number) {
		const a = -STIFFNESS * (s.x - s.t) - damping * s.v;
		s.v += a * dt;
		s.x += s.v * dt;
	}

	let trackEl = $state<HTMLDivElement | null>(null);
	let hlEl = $state<HTMLSpanElement | null>(null);
	let btnEls: Array<HTMLButtonElement | undefined> = $state([]);

	const selectedIndex = $derived.by(() => {
		const idx = items.findIndex((item) => item.id === value);
		return idx >= 0 ? idx : 0;
	});

	const X: SpringState = { x: 0, v: 0, t: 0 };
	const W: SpringState = { x: 0, v: 0, t: 0 };
	let initialized = false;
	let rafId = 0;
	let lastTs = 0;
	let reduceMotion = false;
	let ro: ResizeObserver | null = null;

	function stopLoop() {
		if (rafId) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		lastTs = 0;
	}

	function renderHighlight() {
		if (!hlEl) return;
		const sp = reduceMotion ? 0 : clamp(Math.abs(X.v) / 1400, 0, 0.22);
		hlEl.style.width = `${Math.max(0, W.x).toFixed(2)}px`;
		hlEl.style.transform = `translateX(${X.x.toFixed(2)}px) scale(${(1 + sp).toFixed(4)}, ${(1 - sp * 0.5).toFixed(4)})`;
	}

	function tick(now: number) {
		rafId = 0;
		const dt = lastTs ? Math.min((now - lastTs) / 1000, 1 / 30) : 1 / 60;
		lastTs = now;

		const damping = reduceMotion ? 2 * Math.sqrt(STIFFNESS) : DAMPING;
		const sub = 4;
		for (let k = 0; k < sub; k++) {
			stepSpring(X, dt / sub, damping);
			stepSpring(W, dt / sub, damping);
		}

		const settled =
			Math.abs(X.x - X.t) < 0.05 &&
			Math.abs(X.v) < 0.5 &&
			Math.abs(W.x - W.t) < 0.05 &&
			Math.abs(W.v) < 0.5;

		if (settled) {
			X.x = X.t;
			X.v = 0;
			W.x = W.t;
			W.v = 0;
			renderHighlight();
			return;
		}

		renderHighlight();
		rafId = requestAnimationFrame(tick);
	}

	function syncTarget(snap = false) {
		const btn = btnEls[selectedIndex];
		if (!btn) return;
		X.t = btn.offsetLeft;
		W.t = btn.offsetWidth;

		if (!initialized || snap || reduceMotion) {
			X.x = X.t;
			X.v = 0;
			W.x = W.t;
			W.v = 0;
			initialized = true;
			stopLoop();
			renderHighlight();
			return;
		}

		if (!rafId) {
			lastTs = performance.now();
			rafId = requestAnimationFrame(tick);
		}
	}

	function handleSelect(item: SegmentedControlItem) {
		if (item.disabled || item.id === value) return;
		onChange?.(item.id);
	}

	function handleKeyDown(e: KeyboardEvent, idx: number) {
		if (items.length === 0) return;
		let nextIdx = -1;
		if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
		else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
		else if (e.key === 'Home') nextIdx = 0;
		else if (e.key === 'End') nextIdx = items.length - 1;
		else return;

		e.preventDefault();
		const target = items[nextIdx];
		if (target && !target.disabled) {
			onChange?.(target.id);
			btnEls[nextIdx]?.focus();
		}
	}

	onMount(() => {
		reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		syncTarget(true);
		if (trackEl) {
			ro = new ResizeObserver(() => syncTarget(true));
			ro.observe(trackEl);
		}
	});

	$effect(() => {
		void selectedIndex;
		void items.length;
		untrack(() => {
			if (initialized) {
				requestAnimationFrame(() => syncTarget(false));
			}
		});
	});

	onDestroy(() => {
		stopLoop();
		ro?.disconnect();
	});
</script>

<!-- DesignBookmark Segmented Control 기반 스프링 스쿼시·스트레치 세그먼트 버튼 -->
<div bind:this={trackEl} class="seg-track {klass}" role="tablist" aria-label={ariaLabel}>
	<span bind:this={hlEl} class="seg-hl" aria-hidden="true"></span>
	{#each items as item, idx (item.id)}
		{@const isSelected = idx === selectedIndex}
		<button
			bind:this={btnEls[idx]}
			type="button"
			role="tab"
			class="seg-btn"
			aria-selected={isSelected}
			tabindex={isSelected ? 0 : -1}
			disabled={item.disabled}
			onclick={() => handleSelect(item)}
			onkeydown={(e) => handleKeyDown(e, idx)}
		>
			{item.label}
		</button>
	{/each}
</div>

<style>
	.seg-track {
		position: relative;
		display: inline-flex;
		align-items: center;
		padding: 3px;
		border-radius: 10px;
		background: var(--surface-1);
		max-width: 100%;
		overflow-x: auto;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
	}

	.seg-track::-webkit-scrollbar {
		display: none;
	}

	.seg-hl {
		position: absolute;
		left: 0;
		top: 3px;
		height: calc(100% - 6px);
		border-radius: 7px;
		background: var(--white);
		will-change: transform;
		pointer-events: none;
	}

	.seg-btn {
		position: relative;
		z-index: 1;
		flex: 1 0 auto;
		height: 26px;
		padding: 0 0.72rem;
		border: 0;
		border-radius: 7px;
		background: none;
		cursor: pointer;
		font: inherit;
		font-size: 0.78rem;
		font-weight: var(--fw-semibold);
		line-height: 1;
		color: var(--muted);
		white-space: nowrap;
		transition: color 0.25s ease;
		-webkit-tap-highlight-color: transparent;
	}

	.seg-btn:hover:not([aria-selected='true']):not(:disabled) {
		color: var(--white);
	}

	.seg-btn[aria-selected='true'] {
		color: var(--bg);
	}

	.seg-btn:disabled {
		opacity: 0.42;
		cursor: not-allowed;
	}

	.seg-btn:focus-visible {
		outline: 2px solid var(--muted);
		outline-offset: 1px;
	}
</style>
