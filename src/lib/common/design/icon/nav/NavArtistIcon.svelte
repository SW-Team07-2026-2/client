<script lang="ts">
	interface Props {
		active?: boolean;
		size?: number;
		class?: string;
	}

	let { active = false, size = 21, class: klass = '' }: Props = $props();
</script>

<!-- 모바일 하단 네비게이션 아티스트(마이크) 아이콘: 활성 시 가운데 타원형 헤드가 위로 올라가 진동 -->
{#if active}
	<svg
		class="nav-artist-svg is-active {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		aria-hidden="true"
	>
		<path
			class="mic-head"
			fill="currentColor"
			stroke="currentColor"
			stroke-width="1"
			d="M12 15a3 3 0 01-3-3V4.5a3 3 0 016 0v7.5a3 3 0 01-3 3z"
		/>
		<path
			stroke="currentColor"
			stroke-width="1.9"
			stroke-linecap="round"
			stroke-linejoin="round"
			d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5"
		/>
	</svg>
{:else}
	<svg
		class="nav-artist-svg {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.85"
		aria-hidden="true"
	>
		<path
			stroke-linecap="round"
			stroke-linejoin="round"
			d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15a3 3 0 01-3-3V4.5a3 3 0 016 0v7.5a3 3 0 01-3 3z"
		/>
	</svg>
{/if}

<style>
	.nav-artist-svg {
		display: block;
		overflow: visible;
	}

	.mic-head {
		transform-origin: 12px 9px;
		animation: nav-mic-head-vibrate 0.54s cubic-bezier(0.22, 1, 0.36, 1) 1;
	}

	@keyframes nav-mic-head-vibrate {
		0% {
			transform: translate(0, 0);
		}
		18% {
			transform: translate(0, -2.5px);
		}
		30% {
			transform: translate(-1.1px, -2.6px) rotate(-3deg);
		}
		42% {
			transform: translate(1.1px, -2.6px) rotate(3deg);
		}
		54% {
			transform: translate(-0.8px, -2.4px) rotate(-2deg);
		}
		66% {
			transform: translate(0.7px, -2.1px) rotate(1.5deg);
		}
		100% {
			transform: translate(0, 0) rotate(0deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.mic-head {
			animation: none;
		}
	}
</style>
