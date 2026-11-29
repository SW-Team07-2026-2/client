<script lang="ts">
	import { prefersReducedMotion } from '#lib/common/type/spring';

	export type CopyIconAnimation = 'default' | 'default-loop' | 'merge' | 'merge-loop';

	interface Props {
		/** 아이콘 크기 (px) */
		size?: number;
		/** 선 두께 */
		strokeWidth?: number;
		/** 재생할 애니메이션 변형 */
		animation?: CopyIconAnimation;
		/** 외부 호버/활성 상태 제어 */
		hovered?: boolean;
		/** 마우스 호버 시 애니메이션 자동 재생 여부 */
		animateOnHover?: boolean;
		/** 클릭 시 애니메이션 자동 재생 여부 */
		animateOnClick?: boolean;
		/** 추가 CSS 클래스 */
		class?: string;
	}

	let {
		size = 18,
		strokeWidth = 2,
		animation = 'default',
		hovered = false,
		animateOnHover = false,
		animateOnClick = false,
		class: klass = ''
	}: Props = $props();

	let selfHovered = $state(false);
	let playKey = $state(0);

	const isStateful = $derived(animation === 'default' || animation === 'merge');
	const isActive = $derived(hovered || (animateOnHover && selfHovered));

	/** 원샷/루프 모션 수동 재생 */
	export function play() {
		if (prefersReducedMotion()) return;
		playKey += 1;
	}

	let prevHovered = false;
	$effect(() => {
		if (hovered && !prevHovered && !isStateful) {
			play();
		}
		prevHovered = hovered;
	});

	function handlePointerEnter() {
		selfHovered = true;
		if (animateOnHover && !isStateful) play();
	}

	function handlePointerLeave() {
		selfHovered = false;
	}

	function handlePointerDown() {
		if (animateOnClick) play();
	}
</script>

<!-- 복사 아이콘 (@animate-ui Copy 전 애니메이션 변형 보존) -->
<span
	class="copy-icon-wrap {klass}"
	aria-hidden="true"
	onpointerenter={handlePointerEnter}
	onpointerleave={handlePointerLeave}
	onpointerdown={handlePointerDown}
>
	{#key playKey}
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
			class="copy-svg"
			class:is-stateful={isStateful}
			class:is-active={isStateful && isActive}
			class:anim-default={animation === 'default'}
			class:anim-merge={animation === 'merge'}
			class:anim-default-loop={animation === 'default-loop' && playKey > 0}
			class:anim-merge-loop={animation === 'merge-loop' && playKey > 0}
		>
			<rect class="copy-rect" width="14" height="14" x="8" y="8" rx="2" ry="2" />
			<path
				class="copy-path"
				d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"
			/>
		</svg>
	{/key}
</span>

<style>
	.copy-icon-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		line-height: 0;
	}

	.copy-svg {
		display: block;
		overflow: visible;
	}

	.copy-rect,
	.copy-path {
		transition: transform 0.3s ease-in-out;
		will-change: transform;
	}

	/* default: 호버 시 서로 바깥쪽으로 1px 이동 */
	.copy-svg.anim-default.is-active .copy-rect {
		transform: translate(1px, 1px);
	}
	.copy-svg.anim-default.is-active .copy-path {
		transform: translate(-1px, -1px);
	}

	/* merge: 호버 시 서로 중앙으로 3px 합쳐짐 */
	.copy-svg.anim-merge.is-active .copy-rect {
		transform: translate(-3px, -3px);
	}
	.copy-svg.anim-merge.is-active .copy-path {
		transform: translate(3px, 3px);
	}

	/* default-loop */
	.copy-svg.anim-default-loop .copy-rect {
		animation: copy-rect-default-loop 0.6s ease-in-out;
	}
	.copy-svg.anim-default-loop .copy-path {
		animation: copy-path-default-loop 0.6s ease-in-out;
	}

	/* merge-loop */
	.copy-svg.anim-merge-loop .copy-rect {
		animation: copy-rect-merge-loop 0.6s ease-in-out;
	}
	.copy-svg.anim-merge-loop .copy-path {
		animation: copy-path-merge-loop 0.6s ease-in-out;
	}

	@keyframes copy-rect-default-loop {
		0%,
		100% {
			transform: translate(0, 0);
		}
		50% {
			transform: translate(1px, 1px);
		}
	}

	@keyframes copy-path-default-loop {
		0%,
		100% {
			transform: translate(0, 0);
		}
		50% {
			transform: translate(-1px, -1px);
		}
	}

	@keyframes copy-rect-merge-loop {
		0%,
		100% {
			transform: translate(0, 0);
		}
		50% {
			transform: translate(-3px, -3px);
		}
	}

	@keyframes copy-path-merge-loop {
		0%,
		100% {
			transform: translate(0, 0);
		}
		50% {
			transform: translate(3px, 3px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.copy-rect,
		.copy-path {
			transition: none !important;
			animation: none !important;
		}
	}
</style>
