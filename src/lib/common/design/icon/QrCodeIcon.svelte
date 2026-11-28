<script lang="ts">
	import { prefersReducedMotion } from '#lib/common/type/spring';

	export type QrCodeIconAnimation = 'default';

	interface Props {
		/** 아이콘 크기 (px) */
		size?: number;
		/** 선 두께 */
		strokeWidth?: number;
		/** 재생할 애니메이션 변형 */
		animation?: QrCodeIconAnimation;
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
		size = 20,
		strokeWidth = 2,
		animation = 'default',
		hovered = false,
		animateOnHover = false,
		animateOnClick = false,
		class: klass = ''
	}: Props = $props();

	let playKey = $state(0);

	/** QR 파인더 사각형 스캔 팝 + 내부 도트 펄스 모션 재생 */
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

<!-- 애니메이션 QR 코드 아이콘 (Lucide qr-code 기반 · 호버 시 파인더 스캔 팝 모션) -->
<span
	class="qr-icon-wrap {klass}"
	aria-hidden="true"
	onpointerenter={handlePointerEnter}
	onpointerdown={handlePointerDown}
>
	{#key playKey}
		{@const animating = playKey > 0 && animation === 'default'}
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
			class="qr-icon-svg"
		>
			<rect
				class="qr-finder qr-f1"
				class:is-animating={animating}
				width="5"
				height="5"
				x="3"
				y="3"
				rx="1"
			/>
			<rect
				class="qr-finder qr-f2"
				class:is-animating={animating}
				width="5"
				height="5"
				x="16"
				y="3"
				rx="1"
			/>
			<rect
				class="qr-finder qr-f3"
				class:is-animating={animating}
				width="5"
				height="5"
				x="3"
				y="16"
				rx="1"
			/>
			<g class="qr-matrix" class:is-animating={animating}>
				<path d="M21 16h-3a2 2 0 0 0-2 2v3" />
				<path d="M21 21v.01" />
				<path d="M12 7v3a2 2 0 0 1-2 2H7" />
				<path d="M3 12h.01" />
				<path d="M12 3h.01" />
				<path d="M12 16v.01" />
				<path d="M16 12h1" />
				<path d="M21 12v.01" />
				<path d="M12 21v-1" />
			</g>
		</svg>
	{/key}
</span>

<style>
	.qr-icon-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		line-height: 0;
		flex-shrink: 0;
	}

	.qr-icon-svg {
		display: block;
		overflow: visible;
		pointer-events: none;
	}

	.qr-finder {
		transform-box: fill-box;
		transform-origin: center;
	}

	.qr-finder.is-animating {
		animation: qr-finder-pop 420ms cubic-bezier(0.22, 1.4, 0.36, 1);
	}

	.qr-f1.is-animating {
		animation-delay: 0ms;
	}

	.qr-f2.is-animating {
		animation-delay: 55ms;
	}

	.qr-f3.is-animating {
		animation-delay: 110ms;
	}

	.qr-matrix.is-animating {
		transform-box: fill-box;
		transform-origin: center;
		animation: qr-matrix-pulse 420ms cubic-bezier(0.22, 1, 0.36, 1) 70ms;
	}

	@keyframes qr-finder-pop {
		0% {
			transform: scale(1);
		}
		42% {
			transform: scale(1.22);
		}
		100% {
			transform: scale(1);
		}
	}

	@keyframes qr-matrix-pulse {
		0% {
			opacity: 1;
			transform: scale(1);
		}
		40% {
			opacity: 0.45;
			transform: scale(0.92);
		}
		100% {
			opacity: 1;
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.qr-finder.is-animating,
		.qr-matrix.is-animating {
			animation: none;
		}
	}
</style>
