<script lang="ts">
	import { fade } from 'svelte/transition';
	import type { HighlightRect } from '../logic/aiUiDriver.svelte';

	interface Props {
		visible: boolean;
		x: number;
		y: number;
		pressing?: boolean;
		caption?: string;
		ripple?: { x: number; y: number; key: number } | null;
		highlightRect?: HighlightRect | null;
		mobile?: boolean;
		onStop?: () => void;
	}

	let {
		visible,
		x,
		y,
		pressing = false,
		caption = '',
		ripple = null,
		highlightRect = null,
		mobile = false,
		onStop
	}: Props = $props();

	function blockInteraction(e: Event) {
		e.preventDefault();
		e.stopPropagation();
	}
</script>

{#if visible}
	<!-- 최상단 투명 입력 차단 레이어 + 회전하는 흰색 이너 글로우 -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="ai-control-shield"
		role="presentation"
		transition:fade={{ duration: 200 }}
		onpointerdown={blockInteraction}
		onclick={blockInteraction}
		onwheel={blockInteraction}
		ontouchstart={blockInteraction}
		ontouchmove={blockInteraction}
	>
		<div class="ai-inner-glow-base" aria-hidden="true"></div>
		<div class="ai-inner-glow-orbit" aria-hidden="true"></div>
	</div>

	<!-- 가상 마우스 · 타겟 하이라이트 · 리플 레이어 -->
	<div class="ai-cursor-layer" aria-hidden="true" transition:fade={{ duration: 160 }}>
		{#if highlightRect}
			<div
				class="ai-target-highlight"
				style:left="{highlightRect.left}px"
				style:top="{highlightRect.top}px"
				style:width="{highlightRect.width}px"
				style:height="{highlightRect.height}px"
				style:border-radius="{highlightRect.radius}px"
			></div>
		{/if}

		{#if ripple}
			{#key ripple.key}
				<span
					class="ai-click-ripple"
					style:left="{ripple.x}px"
					style:top="{ripple.y}px"
				></span>
			{/key}
		{/if}

		<div
			class="ai-cursor-actor"
			class:is-pressing={pressing}
			class:is-mobile={mobile}
			style:transform="translate3d({x.toFixed(1)}px, {y.toFixed(1)}px, 0)"
		>
			{#if mobile}
				<span class="ai-touch-dot"></span>
			{:else}
				<svg
					class="ai-pointer-svg"
					width="24"
					height="24"
					viewBox="0 0 24 24"
					fill="none"
				>
					<path
						d="M4.5 3.5L19 11.2L12.4 13.1L9.6 19.5L4.5 3.5Z"
						fill="#ffffff"
						stroke="#09090b"
						stroke-width="1.6"
						stroke-linejoin="round"
					/>
				</svg>
			{/if}

			{#if caption}
				<span class="ai-cursor-caption">
					<span class="ai-caption-dot"></span>
					{caption}
				</span>
			{/if}
		</div>
	</div>

	<!-- 중앙 하단 정지 컨트롤 바 (차단 레이어 위에서 유일하게 클릭 가능) -->
	<div class="ai-stop-dock" transition:fade={{ duration: 180 }}>
		<div class="ai-stop-pill">
			<span class="ai-stop-pulse" aria-hidden="true"></span>
			<span class="ai-stop-label">{caption || '딘디가 화면을 조작하고 있어요'}</span>
			<button
				type="button"
				class="ai-stop-btn"
				onclick={(e) => {
					e.stopPropagation();
					onStop?.();
				}}
				aria-label="AI 화면 조작 정지"
			>
				<span class="ai-stop-square" aria-hidden="true"></span>
				<span>정지</span>
			</button>
		</div>
	</div>
{/if}

<style>
	@property --ai-glow-angle {
		syntax: '<angle>';
		initial-value: 0deg;
		inherits: false;
	}

	@keyframes ai-glow-rotate {
		from {
			--ai-glow-angle: 0deg;
		}
		to {
			--ai-glow-angle: 360deg;
		}
	}

	/* 전체 화면 투명 입력 차단 레이어 */
	.ai-control-shield {
		position: fixed;
		inset: 0;
		z-index: 9998;
		pointer-events: auto;
		touch-action: none;
		background: transparent;
		cursor: progress;
	}

	/* 부드러운 기본 흰색 이너 그림자 */
	.ai-inner-glow-base {
		position: absolute;
		inset: 0;
		pointer-events: none;
		box-shadow:
			inset 0 0 28px rgba(255, 255, 255, 0.2),
			inset 0 0 72px rgba(255, 255, 255, 0.08);
	}

	/* 가장자리를 따라 은은하게 회전하는 흰색 이너 글로우 */
	.ai-inner-glow-orbit {
		position: absolute;
		inset: 0;
		pointer-events: none;
		padding: 6px;
		background: conic-gradient(
			from var(--ai-glow-angle),
			rgba(255, 255, 255, 0.04) 0deg,
			rgba(255, 255, 255, 0.72) 55deg,
			rgba(255, 255, 255, 0.12) 135deg,
			rgba(255, 255, 255, 0.04) 185deg,
			rgba(255, 255, 255, 0.56) 245deg,
			rgba(255, 255, 255, 0.04) 360deg
		);
		-webkit-mask:
			linear-gradient(#fff 0 0) content-box,
			linear-gradient(#fff 0 0);
		-webkit-mask-composite: xor;
		mask:
			linear-gradient(#fff 0 0) content-box,
			linear-gradient(#fff 0 0);
		mask-composite: exclude;
		filter: blur(8px);
		opacity: 0.9;
		animation: ai-glow-rotate 3.8s linear infinite;
	}

	.ai-cursor-layer {
		position: fixed;
		inset: 0;
		z-index: 9999;
		pointer-events: none;
		overflow: hidden;
	}

	.ai-target-highlight {
		position: fixed;
		border: 1.5px solid rgba(255, 255, 255, 0.78);
		background: rgba(255, 255, 255, 0.06);
		box-shadow: 0 0 20px rgba(255, 255, 255, 0.2);
		transition:
			left 0.2s cubic-bezier(0.22, 1, 0.36, 1),
			top 0.2s cubic-bezier(0.22, 1, 0.36, 1),
			width 0.2s cubic-bezier(0.22, 1, 0.36, 1),
			height 0.2s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.ai-click-ripple {
		position: fixed;
		width: 34px;
		height: 34px;
		margin-left: -17px;
		margin-top: -17px;
		border-radius: 999px;
		border: 2px solid rgba(255, 255, 255, 0.85);
		animation: ai-ripple-burst 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes ai-ripple-burst {
		0% {
			transform: scale(0.35);
			opacity: 0.95;
		}
		100% {
			transform: scale(1.65);
			opacity: 0;
		}
	}

	.ai-cursor-actor {
		position: fixed;
		left: 0;
		top: 0;
		display: inline-flex;
		align-items: flex-start;
		gap: 6px;
		will-change: transform;
	}

	.ai-pointer-svg {
		display: block;
		margin-left: -3px;
		margin-top: -2px;
		filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.45));
		transition: transform 0.12s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.ai-cursor-actor.is-pressing .ai-pointer-svg {
		transform: scale(0.84) rotate(-8deg);
	}

	.ai-touch-dot {
		width: 18px;
		height: 18px;
		margin-left: -9px;
		margin-top: -9px;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.92);
		box-shadow: 0 0 0 6px rgba(255, 255, 255, 0.22);
		transition: transform 0.12s ease;
	}

	.ai-cursor-actor.is-pressing .ai-touch-dot {
		transform: scale(0.75);
	}

	.ai-cursor-caption {
		margin-top: 14px;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 0.3rem 0.65rem;
		border-radius: 999px;
		background: rgba(18, 18, 20, 0.88);
		border: 1px solid rgba(255, 255, 255, 0.22);
		color: #ffffff;
		font-size: 0.74rem;
		font-weight: 500;
		white-space: nowrap;
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
		-webkit-backdrop-filter: blur(10px);
		backdrop-filter: blur(10px);
	}

	.ai-caption-dot {
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: #ffffff;
		flex-shrink: 0;
	}

	/* 중앙 하단 정지 컨트롤 바 */
	.ai-stop-dock {
		position: fixed;
		left: 50%;
		bottom: max(26px, env(safe-area-inset-bottom, 20px));
		transform: translateX(-50%);
		z-index: 10000;
		pointer-events: auto;
	}

	.ai-stop-pill {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 7px 8px 7px 14px;
		border-radius: 999px;
		background: rgba(16, 16, 18, 0.86);
		border: 1px solid rgba(255, 255, 255, 0.22);
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
		-webkit-backdrop-filter: blur(16px);
		backdrop-filter: blur(16px);
		color: #ffffff;
		max-width: calc(100vw - 32px);
	}

	.ai-stop-pulse {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: #ffffff;
		flex-shrink: 0;
		animation: ai-dot-pulse 1.3s ease-in-out infinite;
	}

	@keyframes ai-dot-pulse {
		0%,
		100% {
			opacity: 0.45;
			transform: scale(0.85);
		}
		50% {
			opacity: 1;
			transform: scale(1.1);
		}
	}

	.ai-stop-label {
		font-size: 0.8rem;
		font-weight: 500;
		color: rgba(255, 255, 255, 0.9);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: min(220px, 46vw);
	}

	.ai-stop-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		border-radius: 999px;
		border: none;
		background: #ffffff;
		color: #09090b;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		flex-shrink: 0;
		transition:
			transform 0.16s ease,
			opacity 0.16s ease;
	}

	.ai-stop-btn:hover {
		opacity: 0.92;
		transform: scale(1.03);
	}

	.ai-stop-btn:active {
		transform: scale(0.96);
	}

	.ai-stop-square {
		width: 8px;
		height: 8px;
		border-radius: 2px;
		background: currentColor;
	}

	@media (prefers-reduced-motion: reduce) {
		.ai-inner-glow-orbit,
		.ai-stop-pulse {
			animation: none;
		}
	}
</style>
