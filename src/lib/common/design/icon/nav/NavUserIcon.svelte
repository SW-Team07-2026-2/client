<script lang="ts">
	interface Props {
		active?: boolean;
		size?: number;
		class?: string;
	}

	let { active = false, size = 21, class: klass = '' }: Props = $props();
</script>

<!-- 모바일 하단 네비게이션 마이페이지(사람) 아이콘: UserRoundIcon의 머리·몸통 모션 적용 -->
{#if active}
	<svg
		class="nav-user-svg is-active {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="currentColor"
		aria-hidden="true"
	>
		<path
			class="nav-user-body"
			fill-rule="evenodd"
			clip-rule="evenodd"
			d="M3.751 20.105a8.25 8.25 0 0116.498 0 .75.75 0 01-.437.695A18.683 18.683 0 0112 22.5c-2.786 0-5.433-.608-7.812-1.7a.75.75 0 01-.437-.695z"
		/>
		<path
			class="nav-user-head"
			fill-rule="evenodd"
			clip-rule="evenodd"
			d="M7.5 6a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0z"
		/>
	</svg>
{:else}
	<svg
		class="nav-user-svg {klass}"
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
			d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
		/>
	</svg>
{/if}

<style>
	.nav-user-svg {
		display: block;
		overflow: visible;
	}

	.nav-user-body {
		animation: nav-user-round-body 0.6s ease-in-out both;
	}

	.nav-user-head {
		animation: nav-user-round-head 0.6s ease-in-out both;
	}

	@keyframes nav-user-round-body {
		0% {
			transform: translateY(0);
		}
		33.333% {
			transform: translateY(4px);
		}
		66.667% {
			transform: translateY(-2px);
		}
		100% {
			transform: translateY(0);
		}
	}

	@keyframes nav-user-round-head {
		0% {
			transform: translateY(0);
		}
		33.333% {
			transform: translateY(1px);
		}
		66.667% {
			transform: translateY(-2px);
		}
		100% {
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-user-body,
		.nav-user-head {
			animation: none;
		}
	}
</style>
