<script lang="ts">
	import { onDestroy } from 'svelte';
	import { createSpring, createSpringLoop } from '#lib/common/type/spring';

	export type RotateCcwIconAnimation = 'default' | 'rotate';

	interface Props {
		/** 아이콘 크기 (px) */
		size?: number;
		/** 선 두께 */
		strokeWidth?: number;
		/** 재생할 애니메이션 변형 ('default': -45deg, 'rotate': -360deg) */
		animation?: RotateCcwIconAnimation;
		/** 외부 제어 호버 상태 (버튼 등 래퍼 호버 연동 시 사용) */
		hovered?: boolean;
		/** 자체 마우스 호버 시 애니메이션 자동 재생 여부 */
		animateOnHover?: boolean;
		/** 추가 CSS 클래스 */
		class?: string;
	}

	let {
		size = 18,
		strokeWidth = 2,
		animation = 'default',
		hovered = false,
		animateOnHover = false,
		class: klass = ''
	}: Props = $props();

	let selfHovered = $state(false);
	let currentAngle = $state(0);
	let baseAngle = 0;
	let suppressHoverTilt = false;

	// @animate-ui RotateCcw 스프링 (stiffness: 150, damping: 25)
	const angleSpring = createSpring(0, 150, 25);

	const loop = createSpringLoop({
		springs: [angleSpring],
		isSettled: () =>
			Math.abs(angleSpring.x - angleSpring.t) < 0.05 && Math.abs(angleSpring.v) < 0.2,
		onFrame: () => {
			currentAngle = angleSpring.x;
		},
		onSnap: () => {
			currentAngle = angleSpring.x;
		}
	});

	const isActive = $derived(hovered || (animateOnHover && selfHovered));

	$effect(() => {
		const active = isActive;
		const mode = animation;

		if (!active) {
			suppressHoverTilt = false;
			angleSpring.t = baseAngle;
			loop.wake();
			return;
		}

		if (!suppressHoverTilt) {
			angleSpring.t = baseAngle - (mode === 'rotate' ? 360 : 45);
			loop.wake();
		}
	});

	/** 클릭 시 반시계 방향(-360deg) 스프링 회전 트리거 */
	export function rotate() {
		suppressHoverTilt = true;
		baseAngle -= 360;
		angleSpring.t = baseAngle;
		loop.wake();
	}

	onDestroy(() => {
		loop.stop();
	});
</script>

<!-- 반시계 회전/재시도 아이콘 (@animate-ui RotateCcw) -->
<span
	class="rotate-ccw-wrap {klass}"
	aria-hidden="true"
	onpointerenter={() => (selfHovered = true)}
	onpointerleave={() => (selfHovered = false)}
>
	<svg
		xmlns="http://www.w3.org/2000/svg"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width={strokeWidth}
		stroke-linecap="round"
		stroke-linejoin="round"
		class="rotate-ccw-svg"
		style:transform="rotate({currentAngle.toFixed(2)}deg)"
	>
		<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
		<path d="M3 3v5h5" />
	</svg>
</span>

<style>
	.rotate-ccw-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		line-height: 0;
	}

	.rotate-ccw-svg {
		display: block;
		transform-origin: center;
		will-change: transform;
	}
</style>
