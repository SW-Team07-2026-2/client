<script lang="ts">
	interface Props {
		active?: boolean;
		size?: number;
		class?: string;
	}

	let { active = false, size = 21, class: klass = '' }: Props = $props();
</script>

<!-- 모바일 하단 네비게이션 음반(레코드) 아이콘: 활성 시 360도 부드럽게 1회 회전 -->
{#if active}
	<svg
		class="nav-album-svg is-active {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		aria-hidden="true"
	>
		<defs>
			<mask id="nav-album-disc-mask">
				<circle cx="12" cy="12" r="9.6" fill="white" />
				<circle cx="12" cy="12" r="3" fill="black" />
				<path
					fill="none"
					stroke="black"
					stroke-width="1.35"
					stroke-linecap="round"
					d="M12 5.7a6.3 6.3 0 016.3 6.3"
				/>
			</mask>
		</defs>
		<rect width="24" height="24" fill="currentColor" mask="url(#nav-album-disc-mask)" />
	</svg>
{:else}
	<svg
		class="nav-album-svg {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.85"
		aria-hidden="true"
	>
		<circle cx="12" cy="12" r="9" stroke-linecap="round" stroke-linejoin="round" />
		<circle cx="12" cy="12" r="3" stroke-linecap="round" stroke-linejoin="round" />
		<path stroke-linecap="round" d="M12 3a9 9 0 019 9" />
	</svg>
{/if}

<style>
	.nav-album-svg {
		display: block;
		transform-origin: center;
	}

	.nav-album-svg.is-active {
		animation: nav-album-spin 0.56s cubic-bezier(0.22, 1, 0.36, 1) 1;
	}

	@keyframes nav-album-spin {
		0% {
			transform: scale(0.86) rotate(0deg);
		}
		40% {
			transform: scale(1.08) rotate(190deg);
		}
		100% {
			transform: scale(1) rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-album-svg.is-active {
			animation: none;
		}
	}
</style>
