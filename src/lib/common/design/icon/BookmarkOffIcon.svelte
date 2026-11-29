<script lang="ts">
	interface Props {
		/** 아이콘 크기 (px) */
		size?: number;
		/** 선 두께 */
		strokeWidth?: number;
		/** 추가 CSS 클래스 */
		class?: string;
	}

	let { size = 24, strokeWidth = 2, class: klass = '' }: Props = $props();
</script>

<!-- 북마크 없음(보유 음반 비어 있음) 아이콘 -->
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
	class="bookmark-off-icon {klass}"
	aria-hidden="true"
>
	<path
		d="M19 19v1a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5"
	/>
	<path d="m2 2 20 20" />
	<path d="M8.656 3H17a2 2 0 0 1 2 2v8.344" />
</svg>

<style>
	.bookmark-off-icon {
		display: block;
		flex-shrink: 0;
	}
</style>
