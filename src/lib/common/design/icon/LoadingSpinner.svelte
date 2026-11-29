<script lang="ts">
	interface Props {
		/** 스피너 크기 (px) */
		size?: number;
		/** 선 두께 (px) */
		strokeWidth?: number;
		/** 추가 CSS 클래스 */
		class?: string;
	}

	let { size = 20, strokeWidth = 2, class: className = '' }: Props = $props();
</script>

<!-- 공용 원형 로딩 스피너 (ToastCard · QrDialog와 동일한 톤) -->
<span
	class="common-loading-spinner {className}"
	style:width="{size}px"
	style:height="{size}px"
	style:border-width="{strokeWidth}px"
	aria-hidden="true"
></span>

<style>
	.common-loading-spinner {
		display: inline-block;
		border-radius: 999px;
		border-style: solid;
		border-color: color-mix(in srgb, var(--fg) 22%, transparent);
		border-top-color: var(--white);
		box-sizing: border-box;
		flex-shrink: 0;
		animation: common-spinner-rotate 700ms linear infinite;
	}

	@keyframes common-spinner-rotate {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.common-loading-spinner {
			animation: none;
		}
	}
</style>
