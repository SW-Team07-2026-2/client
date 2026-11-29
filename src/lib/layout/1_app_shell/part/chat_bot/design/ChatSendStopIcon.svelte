<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { createSpring, createSpringLoop } from '#lib/common/type/spring';

	interface Props {
		/** true: 정지(■) 아이콘, false: 전송(↑) 아이콘 */
		isStop?: boolean;
		/** 아이콘 박스 크기(px) */
		size?: number;
	}

	let { isStop = false, size = 16 }: Props = $props();

	let arrowEl: HTMLElement | undefined = $state(undefined);
	let stopEl: HTMLElement | undefined = $state(undefined);

	// Motion Studies Prompt Box 스프링 파라미터 (k=520, c=30)
	const morph = createSpring(untrack(() => (isStop ? 1 : 0)), 520, 30);

	function applyTransform() {
		const m = Math.max(0, Math.min(1.2, morph.x));
		if (arrowEl) {
			arrowEl.style.transform = `scale(${Math.max(0, 1 - m)}) rotate(${m * 90}deg)`;
		}
		if (stopEl) {
			stopEl.style.transform = `scale(${Math.max(0, m)})`;
		}
	}

	const loop = createSpringLoop({
		springs: [morph],
		isSettled: () => Math.abs(morph.x - morph.t) < 0.0005 && Math.abs(morph.v) < 0.0005,
		onFrame: applyTransform,
		onSnap: applyTransform
	});

	$effect(() => {
		morph.t = isStop ? 1 : 0;
		loop.wake();
	});

	onMount(() => {
		applyTransform();
		return () => loop.stop();
	});
</script>

<span class="send-stop-morph" style:width="{size}px" style:height="{size}px" aria-hidden="true">
	<i bind:this={arrowEl} class="morph-layer morph-arrow">
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.4"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<path d="M12 19V5M6 11l6-6 6 6" />
		</svg>
	</i>
	<i bind:this={stopEl} class="morph-layer morph-stop"></i>
</span>

<style>
	.send-stop-morph {
		position: relative;
		display: inline-block;
		flex: none;
	}

	.morph-layer {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		font-style: normal;
		will-change: transform;
	}

	.morph-arrow svg {
		width: 100%;
		height: 100%;
	}

	.morph-stop::after {
		content: '';
		width: 10px;
		height: 10px;
		border-radius: 2.5px;
		background: currentColor;
	}
</style>
