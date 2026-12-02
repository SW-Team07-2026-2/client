<script lang="ts">
	interface Props {
		active?: boolean;
		size?: number;
		class?: string;
	}

	let { active = false, size = 21, class: klass = '' }: Props = $props();
</script>

<!-- 모바일 하단 네비게이션 공연(티켓) 아이콘: 활성 시 우측 조각이 점선(x=16.5)을 따라 잘렸다가 다시 붙음 -->
{#if active}
	<svg
		class="nav-concert-svg is-active {klass}"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		aria-hidden="true"
	>
		<defs>
			<mask id="nav-concert-ticket-mask">
				<path
					fill="white"
					stroke="white"
					stroke-width="1.2"
					stroke-linejoin="round"
					d="M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 010 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 010-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375z"
				/>
				<path
					fill="none"
					stroke="black"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3"
				/>
			</mask>
			<clipPath id="nav-concert-left-clip">
				<rect x="0" y="0" width="16.5" height="24" />
			</clipPath>
			<clipPath id="nav-concert-right-clip">
				<rect x="16.5" y="0" width="7.5" height="24" />
			</clipPath>
		</defs>

		<!-- 좌측 본체 -->
		<g clip-path="url(#nav-concert-left-clip)">
			<rect width="24" height="24" fill="currentColor" mask="url(#nav-concert-ticket-mask)" />
		</g>

		<!-- 우측 절취 조각 -->
		<g class="ticket-stub">
			<g clip-path="url(#nav-concert-right-clip)">
				<rect width="24" height="24" fill="currentColor" mask="url(#nav-concert-ticket-mask)" />
			</g>
		</g>
	</svg>
{:else}
	<svg
		class="nav-concert-svg {klass}"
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
			d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 010 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 010-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375z"
		/>
	</svg>
{/if}

<style>
	.nav-concert-svg {
		display: block;
		overflow: visible;
	}

	.ticket-stub {
		transform-origin: 16.5px 12px;
		animation: nav-ticket-tear 0.58s cubic-bezier(0.22, 1, 0.36, 1) 1;
	}

	@keyframes nav-ticket-tear {
		0% {
			transform: translate(0, 0) rotate(0deg);
		}
		38% {
			transform: translate(2.6px, 1.4px) rotate(13deg);
		}
		62% {
			transform: translate(2.2px, 1px) rotate(10deg);
		}
		100% {
			transform: translate(0, 0) rotate(0deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ticket-stub {
			animation: none;
		}
	}
</style>
