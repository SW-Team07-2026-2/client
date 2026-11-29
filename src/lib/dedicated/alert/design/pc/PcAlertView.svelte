<script lang="ts">
	import DetailTopNav from '#lib/common/design/DetailTopNav.svelte';
	import { PulseDotsSpinner } from '#lib/common/design/icon/spinner';
	import { scrollReveal } from '#lib/common/logic/scrollReveal';
	import { formatAlertTime, type AlertItem } from '../../logic/alert.svelte';

	interface Props {
		items: readonly AlertItem[];
		loading: boolean;
		loadingMore: boolean;
		hasNext: boolean;
		unreadCount: number;
		errorMessage: string | null;
		onBack: () => void;
		onItemClick: (item: AlertItem) => void;
		onMarkAllRead: () => void;
		onLoadMore: () => void;
	}

	let {
		items,
		loading,
		loadingMore,
		hasNext,
		unreadCount,
		errorMessage,
		onBack,
		onItemClick,
		onMarkAllRead,
		onLoadMore
	}: Props = $props();
</script>

<!-- PC 전용 /alert 상단 열림 페이지 뷰 (순수 렌더링) -->
<div class="pc-alert-page">
	<div class="pc-alert-container">
		<DetailTopNav mobile={false} backLabel="이전" returnToPage={false} {onBack} />

		<header class="pc-alert-header">
			<div class="pc-alert-title-group">
				<h1 class="pc-alert-title">알림함</h1>
				<span
					class="pc-unread-pill"
					class:is-visible={unreadCount > 0}
					aria-hidden={unreadCount === 0 || undefined}
				>
					{unreadCount}
				</span>
			</div>

			<button
				type="button"
				class="pc-mark-all-btn"
				class:is-visible={unreadCount > 0}
				data-ai-target="alert-read-all"
				tabindex={unreadCount > 0 ? 0 : -1}
				disabled={unreadCount === 0}
				aria-hidden={unreadCount === 0 || undefined}
				onclick={onMarkAllRead}
			>
				모두 읽음 처리
			</button>
		</header>

		{#if loading && items.length === 0}
			<div class="pc-alert-skeletons" role="status" aria-busy="true">
				{#each [0, 1, 2, 3, 4] as idx (idx)}
					<div class="pc-alert-skeleton skeleton-shimmer" style:--skeleton-delay="{idx * 65}ms"></div>
				{/each}
			</div>
		{:else if errorMessage && items.length === 0}
			<div class="pc-alert-empty" role="alert">
				<p>{errorMessage}</p>
			</div>
		{:else if items.length === 0}
			<div class="pc-alert-empty">
				<p>새로운 알림이 없습니다.</p>
			</div>
		{:else}
			<ul class="pc-alert-list">
				{#each items as item (item.id)}
					<li
						class="mb-scroll-reveal"
						use:scrollReveal={{ topMargin: 76, bottomMargin: 24, threshold: 0.08 }}
					>
						<button
							type="button"
							class="pc-alert-card"
							class:is-unread={!item.isRead}
							onclick={() => onItemClick(item)}
						>
							<div class="pc-alert-card-main">
								<span
									class="pc-unread-dot"
									class:is-visible={!item.isRead}
									aria-hidden={item.isRead || undefined}
									aria-label={!item.isRead ? '읽지 않음' : undefined}
								></span>
								<p class="pc-alert-msg">{item.message}</p>
							</div>
							<span class="pc-alert-time">{formatAlertTime(item.createdAt)}</span>
						</button>
					</li>
				{/each}
			</ul>

			{#if hasNext}
				<div class="pc-load-more">
					{#if loadingMore}
						<PulseDotsSpinner size={24} />
					{:else}
						<button type="button" class="pc-load-more-btn" onclick={onLoadMore}>
							이전 알림 더 보기
						</button>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.pc-alert-page {
		width: 100%;
		min-height: calc(100dvh - var(--pc-header-height, 70px));
		background: var(--bg);
		color: var(--fg);
		animation: pc-alert-drop-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes pc-alert-drop-in {
		from {
			opacity: 0;
			transform: translate3d(0, -18px, 0);
		}
		to {
			opacity: 1;
			transform: translate3d(0, 0, 0);
		}
	}

	.pc-alert-container {
		width: 100%;
		max-width: 780px;
		margin: 0 auto;
		padding: 1.5rem var(--content-padding-x) 4.5rem;
		box-sizing: border-box;
	}

	.pc-alert-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 1.5rem;
	}

	.pc-alert-title-group {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
	}

	.pc-alert-title {
		margin: 0;
		font-size: 1.8rem;
		font-weight: var(--fw-extrabold);
		letter-spacing: -0.03em;
		color: var(--white);
	}

	.pc-unread-pill {
		padding: 0.16rem 0.55rem;
		border-radius: 999px;
		background: var(--surface-3);
		color: var(--white);
		font-size: 0.78rem;
		font-weight: var(--fw-bold);
		font-variant-numeric: tabular-nums;
		opacity: 0;
		transform: scale(0.8);
		pointer-events: none;
		transition:
			opacity 0.22s ease,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-unread-pill.is-visible {
		opacity: 1;
		transform: scale(1);
	}

	.pc-mark-all-btn {
		height: 34px;
		padding: 0 0.85rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--fg);
		font: inherit;
		font-size: 0.82rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
		opacity: 0;
		transform: translateY(-2px) scale(0.95);
		pointer-events: none;
		transition:
			opacity 0.22s ease,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.pc-mark-all-btn.is-visible {
		opacity: 1;
		transform: translateY(0) scale(1);
		pointer-events: auto;
	}

	.pc-mark-all-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}

	.pc-alert-skeletons {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}

	.pc-alert-skeleton {
		height: 76px;
		border-radius: 16px;
	}

	.pc-alert-empty {
		min-height: 320px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--muted);
		font-size: 0.94rem;
	}

	.pc-alert-empty p {
		margin: 0;
	}

	.pc-alert-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}

	.pc-alert-card {
		width: 100%;
		padding: 1.05rem 1.2rem;
		border-radius: 16px;
		border: none;
		background: var(--surface-dim);
		color: var(--fg);
		font: inherit;
		text-align: left;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		cursor: pointer;
		transition:
			background-color 0.24s ease,
			transform 0.14s ease;
	}

	.pc-alert-card.is-unread {
		background: var(--surface-1);
	}

	.pc-alert-card:hover {
		background: var(--surface-2);
	}

	.pc-alert-card-main {
		display: flex;
		align-items: flex-start;
		min-width: 0;
		flex: 1;
	}

	.pc-unread-dot {
		width: 0;
		height: 7px;
		margin-top: 0.45rem;
		margin-right: 0;
		border-radius: 999px;
		background: var(--white);
		flex-shrink: 0;
		opacity: 0;
		transform: scale(0.3);
		transition:
			width 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			margin-right 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.2s ease,
			transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.pc-unread-dot.is-visible {
		width: 7px;
		margin-right: 0.6rem;
		opacity: 1;
		transform: scale(1);
	}

	.pc-alert-msg {
		margin: 0;
		font-size: 0.94rem;
		line-height: 1.48;
		color: var(--white-2);
		word-break: keep-all;
	}

	.pc-alert-time {
		flex-shrink: 0;
		font-size: 0.8rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.pc-load-more {
		margin-top: 1.5rem;
		display: flex;
		justify-content: center;
	}

	.pc-load-more-btn {
		height: 40px;
		padding: 0 1.25rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--fg);
		font: inherit;
		font-size: 0.86rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
		transition: background-color 0.16s ease;
	}

	.pc-load-more-btn:hover {
		background: var(--surface-2);
	}

	@media (prefers-reduced-motion: reduce) {
		.pc-alert-page {
			animation: none;
		}
	}
</style>
