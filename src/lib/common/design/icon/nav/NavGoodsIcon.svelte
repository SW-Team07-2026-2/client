<script lang="ts">
	interface Props {
		active?: boolean;
		size?: number;
		class?: string;
	}

	let { active = false, size = 21, class: klass = '' }: Props = $props();
</script>

<!-- 모바일 하단 네비게이션 굿즈(쇼핑백) 아이콘: 활성 시 손잡이(12px 5px)를 피벗 삼아 좌우로 흔들림 -->
{#if active}
	<svg
		class="nav-goods-svg is-active {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		aria-hidden="true"
	>
		<defs>
			<mask id="nav-goods-bag-mask">
				<path
					fill="white"
					stroke="white"
					stroke-width="1.1"
					stroke-linejoin="round"
					d="M19.606 8.507l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25c-.669 0-1.189-.578-1.119-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z"
				/>
				<circle cx="8.625" cy="10.5" r="0.95" fill="black" />
				<circle cx="15.375" cy="10.5" r="0.95" fill="black" />
			</mask>
		</defs>
		<g class="bag-swing">
			<path
				fill="none"
				stroke="currentColor"
				stroke-width="1.9"
				stroke-linecap="round"
				stroke-linejoin="round"
				d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5"
			/>
			<rect width="24" height="24" fill="currentColor" mask="url(#nav-goods-bag-mask)" />
		</g>
	</svg>
{:else}
	<svg
		class="nav-goods-svg {klass}"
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
			d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25c-.669 0-1.189-.578-1.119-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
		/>
	</svg>
{/if}

<style>
	.nav-goods-svg {
		display: block;
		overflow: visible;
	}

	.bag-swing {
		transform-origin: 12px 5px;
		animation: nav-bag-swing 0.62s cubic-bezier(0.22, 1, 0.36, 1) 1;
	}

	@keyframes nav-bag-swing {
		0% {
			transform: rotate(0deg);
		}
		22% {
			transform: rotate(-13deg);
		}
		48% {
			transform: rotate(10deg);
		}
		72% {
			transform: rotate(-5deg);
		}
		88% {
			transform: rotate(2deg);
		}
		100% {
			transform: rotate(0deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bag-swing {
			animation: none;
		}
	}
</style>
