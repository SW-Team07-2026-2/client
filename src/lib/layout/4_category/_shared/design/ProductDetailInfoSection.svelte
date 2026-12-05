<script lang="ts">
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import DetailImageGallery from './DetailImageGallery.svelte';

	interface Props {
		/** 마크다운 설명 섹션 제목 (예: '상품 정보', 'LP 판본 정보') */
		heading?: string;
		/** 마크다운 본문 */
		description?: string;
		/** 상세 이미지 URL 목록 (최대 10개) */
		detailImageUrls?: readonly string[];
		/** 이미지 alt 텍스트용 상품명 */
		itemName?: string;
	}

	let {
		heading = '상세 정보',
		description = '',
		detailImageUrls = [],
		itemName = ''
	}: Props = $props();
</script>

<!-- 굿즈 · 앨범 판본 공용 v2 상세 설명(마크다운) 및 상세 이미지 갤러리 (순수 렌더링) -->
{#if description}
	<section class="product-info-section" aria-label={heading}>
		<h2 class="section-title">{heading}</h2>
		<MarkdownViewer content={description} class="product-detail-md" />
	</section>
{/if}

{#if detailImageUrls.length > 0}
	<DetailImageGallery imageUrls={detailImageUrls} {itemName} />
{/if}

<style>
	.product-info-section {
		margin-top: 2.75rem;
		padding-top: 2rem;
		border-top: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.section-title {
		margin: 0;
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
	}

	.product-info-section :global(.product-detail-md) {
		color: var(--fg);
		font-size: 0.94rem;
		line-height: 1.72;
		word-break: keep-all;
	}
</style>
