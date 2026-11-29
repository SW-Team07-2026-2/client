<script lang="ts">
	import { prefersReducedMotion } from '#lib/common/type/spring';

	export type SquarePenIconAnimation = 'default';

	interface Props {
		/** 아이콘 크기 (px) */
		size?: number;
		/** 선 두께 */
		strokeWidth?: number;
		/** 재생할 애니메이션 변형 */
		animation?: SquarePenIconAnimation;
		/** 외부 호버/활성 상태 트리거 (false -> true 전환 시 1회 재생) */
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

	let playKey = $state(0);

	/** 필기 모션 수동 재생 */
	export function play() {
		if (prefersReducedMotion()) return;
		playKey += 1;
	}

	let prevHovered = false;
	$effect(() => {
		if (hovered && !prevHovered) {
			play();
		}
		prevHovered = hovered;
	});

	function handlePointerEnter() {
		if (animateOnHover) play();
	}

	function handlePointerDown() {
		if (animateOnClick) play();
	}
</script>

<!-- 새 글 / 새 대화 작성 아이콘 (Lucide square-pen + 필기 진동 모션) -->
<span
	class="square-pen-wrap {klass}"
	aria-hidden="true"
	onpointerenter={handlePointerEnter}
	onpointerleave={() => {}}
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
			class="square-pen-svg"
		>
			<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
			<path
				class="pen-stroke"
				class:is-animating={playKey > 0 && animation === 'default'}
				d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"
			/>
		</svg>
	{/key}
</span>

<style>
	.square-pen-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		line-height: 0;
	}

	.square-pen-svg {
		display: block;
		overflow: visible;
	}

	.pen-stroke {
		transform-origin: 10px 14px;
		will-change: transform;
	}

	.pen-stroke.is-animating {
		animation: square-pen-write 0.72s ease-in-out both;
	}

	@keyframes square-pen-write {
		0% {
			transform: translate(0, 0) rotate(0deg);
		}
		20% {
			transform: translate(-1px, 0.8px) rotate(-6deg);
		}
		42% {
			transform: translate(0.7px, -0.7px) rotate(4deg);
		}
		64% {
			transform: translate(-0.8px, 0.7px) rotate(-4deg);
		}
		82% {
			transform: translate(0.4px, -0.4px) rotate(2deg);
		}
		100% {
			transform: translate(0, 0) rotate(0deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pen-stroke.is-animating {
			animation: none;
		}
	}
</style>
