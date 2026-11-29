<script lang="ts">
	import PullToRefreshIndicator from '#lib/common/design/PullToRefreshIndicator.svelte';
	import { PulseDotsSpinner } from '#lib/common/design/icon/spinner';
	import type { PullToRefreshState } from '#lib/common/logic/pullToRefresh';
	import { scrollReveal } from '#lib/common/logic/scrollReveal';
	import { formatAlertTime, type AlertItem } from '../../logic/alert.svelte';
	import MbAlertHeader from './MbAlertHeader.svelte';

	interface Props {
		items: readonly AlertItem[];
		loading: boolean;
		loadingMore: boolean;
		hasNext: boolean;
		unreadCount: number;
		errorMessage: string | null;
		ptrState?: PullToRefreshState;
		scrollEl?: HTMLDivElement | null;
		onClose?: () => void;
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
		ptrState,
		scrollEl = $bindable(null),
		onClose,
		onItemClick,
		onMarkAllRead,
		onLoadMore
	}: Props = $props();

	let lastUnreadDisplay = $state(0);

	$effect(() => {
		if (unreadCount > 0) {
			lastUnreadDisplay = unreadCount;
		}
	});
</script>

<!-- 모바일 우측 알림 패널 뷰 (순수 렌더링) -->
<section class="mb-alert-page" aria-label="알림">
	<MbAlertHeader {onClose} />

	{#if ptrState}
		<PullToRefreshIndicator
			pullPx={ptrState.pullPx}
			progress={ptrState.progress}
			ready={ptrState.ready}
			refreshing={ptrState.refreshing}
			position="absolute"
			top="calc(62px + env(safe-area-inset-top, 0px))"
		/>
	{/if}

	<div bind:this={scrollEl} class="mb-alert-body">
		<div
			class="mb-alert-toolbar-wrap"
			class:is-open={unreadCount > 0}
			aria-hidden={unreadCount === 0 || undefined}
		>
			<div class="mb-alert-toolbar-inner">
				<div class="mb-alert-toolbar">
					<span class="unread-meta">읽지 않음 {unreadCount > 0 ? unreadCount : lastUnreadDisplay}</span>
					<button
						type="button"
						class="mark-all-btn"
						data-ai-target="alert-read-all"
						tabindex={unreadCount > 0 ? 0 : -1}
						disabled={unreadCount === 0}
						onclick={onMarkAllRead}
					>
						모두 읽음
					</button>
				</div>
			</div>
		</div>

		{#if loading && items.length === 0}
			<div class="alert-skeleton-list" role="status" aria-busy="true">
				{#each [0, 1, 2, 3] as idx (idx)}
					<div class="alert-skeleton-card skeleton-shimmer" style:--skeleton-delay="{idx * 65}ms"></div>
				{/each}
			</div>
		{:else if errorMessage && items.length === 0}
			<div class="empty-state" role="alert">
				<p>{errorMessage}</p>
			</div>
		{:else if items.length === 0}
			<div class="empty-state">
				<p>새로운 알림이 없습니다.</p>
			</div>
		{:else}
			<ul class="alert-list">
				{#each items as item (item.id)}
					<li
						class="mb-scroll-reveal"
						use:scrollReveal={{ root: scrollEl, topMargin: 8, bottomMargin: 12, threshold: 0.08 }}
					>
						<button
							type="button"
							class="alert-card"
							class:is-unread={!item.isRead}
							onclick={() => onItemClick(item)}
						>
							<div class="alert-card-row">
								<span
									class="unread-dot"
									class:is-visible={!item.isRead}
									aria-hidden={item.isRead || undefined}
									aria-label={!item.isRead ? '읽지 않음' : undefined}
								></span>
								<p class="alert-msg">{item.message}</p>
							</div>
							<span class="alert-time">{formatAlertTime(item.createdAt)}</span>
						</button>
					</li>
				{/each}
			</ul>

			{#if hasNext}
				<div class="load-more-wrap">
					{#if loadingMore}
						<PulseDotsSpinner size={24} />
					{:else}
						<button type="button" class="load-more-btn" onclick={onLoadMore}>더 보기</button>
					{/if}
				</div>
			{/if}
		{/if}
	</div>
</section>

<style>
	.mb-alert-page {
		position: relative;
		width: 100%;
		height: 100%;
		padding-top: env(safe-area-inset-top, 0px);
		padding-bottom: env(safe-area-inset-bottom, 0px);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--fg);
	}

	.mb-alert-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 1rem var(--content-padding-x-mobile) 2rem;
	}

	.mb-alert-toolbar-wrap {
		display: grid;
		grid-template-rows: 0fr;
		opacity: 0;
		margin-bottom: 0;
		pointer-events: none;
		transition:
			grid-template-rows 0.3s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.22s ease,
			margin-bottom 0.3s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-alert-toolbar-wrap.is-open {
		grid-template-rows: 1fr;
		opacity: 1;
		margin-bottom: 0.75rem;
		pointer-events: auto;
	}

	.mb-alert-toolbar-inner {
		overflow: hidden;
		min-height: 0;
	}

	.mb-alert-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.unread-meta {
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		color: var(--muted);
	}

	.mark-all-btn {
		border: none;
		background: transparent;
		padding: 0.25rem 0.4rem;
		color: var(--fg);
		font: inherit;
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
	}

	.alert-skeleton-list {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.alert-skeleton-card {
		height: 74px;
		border-radius: 14px;
	}

	.empty-state {
		min-height: 50dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--muted);
		font-size: 0.92rem;
	}

	.empty-state p {
		margin: 0;
	}

	.alert-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.alert-card {
		width: 100%;
		padding: 0.9rem 1rem;
		border-radius: 14px;
		border: none;
		background: var(--surface-dim);
		color: var(--fg);
		font: inherit;
		text-align: left;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		cursor: pointer;
		transition: background-color 0.24s ease;
	}

	.alert-card.is-unread {
		background: var(--surface-1);
	}

	.alert-card:active {
		background: var(--surface-2);
	}

	.alert-card-row {
		display: flex;
		align-items: flex-start;
	}

	.unread-dot {
		width: 0;
		height: 7px;
		margin-top: 0.42rem;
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

	.unread-dot.is-visible {
		width: 7px;
		margin-right: 0.5rem;
		opacity: 1;
		transform: scale(1);
	}

	@media (prefers-reduced-motion: reduce) {
		.mb-alert-toolbar-wrap,
		.unread-dot {
			transition: none;
		}
	}

	.alert-msg {
		margin: 0;
		font-size: 0.9rem;
		line-height: 1.45;
		color: var(--white-2);
		word-break: keep-all;
	}

	.alert-time {
		font-size: 0.76rem;
		color: var(--muted);
	}

	.load-more-wrap {
		margin-top: 1.25rem;
		display: flex;
		justify-content: center;
	}

	.load-more-btn {
		height: 38px;
		padding: 0 1.1rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--fg);
		font: inherit;
		font-size: 0.84rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
	}
</style>
