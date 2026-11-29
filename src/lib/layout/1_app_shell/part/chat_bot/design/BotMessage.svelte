<script lang="ts">
	import { onDestroy } from 'svelte';
	import { fade } from 'svelte/transition';
	import type { ChatActionPayload } from '../logic/chatStream';
	import type { ChatMessage } from '../logic/types';
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import { CopyIcon, RotateCcwIcon } from '#lib/common/design/icon';
	import { createSpring, createSpringLoop } from '#lib/common/type/spring';
	import AILoadingState from './AILoadingState.svelte';

	interface Props {
		message: ChatMessage;
		onAction?: (action: ChatActionPayload) => void;
		onRetry?: (messageId: string) => void;
	}

	let { message, onAction, onRetry }: Props = $props();
	let copyHovered = $state(false);
	let retryHovered = $state(false);
	let retryIconRef = $state<{ rotate?: () => void } | null>(null);
	let copyScale = $state(1);

	// 클릭 시 작아졌다가 탄력 있게 복귀하는 스프링 (k=520, c=18)
	const copyScaleSpring = createSpring(1, 520, 18);
	const copyScaleLoop = createSpringLoop({
		springs: [copyScaleSpring],
		isSettled: () =>
			Math.abs(copyScaleSpring.x - copyScaleSpring.t) < 0.001 &&
			Math.abs(copyScaleSpring.v) < 0.005,
		onFrame: () => {
			copyScale = copyScaleSpring.x;
		},
		onSnap: () => {
			copyScale = copyScaleSpring.x;
		}
	});

	onDestroy(() => {
		copyScaleLoop.stop();
	});

	function isAutoExecutedAction(action?: ChatActionPayload | null): boolean {
		const name = String(action?.action ?? '').toLowerCase();
		return name === 'stop_bgm' || name === 'start_bgm' || name.includes('bgm') || name === 'ui_sequence';
	}

	const displayActions = $derived.by(() => {
		const list =
			message.actions && message.actions.length > 0
				? message.actions
				: message.action
					? [message.action]
					: [];
		return list.filter((a) => !isAutoExecutedAction(a));
	});

	const showActionPills = $derived(Boolean(message.isDone && displayActions.length > 0));
	const canCopy = $derived(
		Boolean(
			message.isDone &&
				message.text.trim().length > 0 &&
				!message.isServiceError &&
				!message.isTransientError
		)
	);
	const canRetry = $derived(Boolean(message.isDone && message.isRetryable && onRetry));

	async function handleCopy() {
		if (!message.text || typeof navigator === 'undefined' || !navigator.clipboard) return;
		copyScaleSpring.x = 0.74;
		copyScaleSpring.v = -2.4;
		copyScaleSpring.t = 1;
		copyScale = copyScaleSpring.x;
		copyScaleLoop.wake();

		try {
			await navigator.clipboard.writeText(message.text);
		} catch {
			// 클립보드 권한 거부 시 무시
		}
	}
</script>

<!-- AI 메시지: 말풍선 박스 없이 투명 글래스 바탕 위에 마크다운 -->
<div class="bot-ambient-message" class:is-transient-error={message.isTransientError}>
	{#if message.showSteps && message.steps && message.steps.length > 0}
		<AILoadingState steps={message.steps} isTalking={message.text.length > 0} />
	{/if}

	{#if message.text}
		<MarkdownViewer content={message.text} />
	{/if}

	{#if showActionPills}
		<div class="bot-action-wrap" in:fade={{ duration: 150 }}>
			{#each displayActions as act, idx (`${act.action}-${idx}`)}
				<button
					type="button"
					class="bot-action-pill"
					onclick={() => onAction?.(act)}
				>
					<span>✨ {act.label || '확인하기'}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if message.isDone && (message.time || canCopy || canRetry)}
		<div class="bot-meta-row">
			{#if message.time}
				<span class="bot-time">{message.time}</span>
			{/if}

			<div class="bot-meta-actions">
				{#if canCopy}
					<button
						type="button"
						class="bot-meta-btn"
						style:transform="scale({copyScale.toFixed(4)})"
						onclick={handleCopy}
						onpointerenter={() => (copyHovered = true)}
						onpointerleave={() => (copyHovered = false)}
						aria-label="답변 복사"
						title="답변 복사"
					>
						<CopyIcon size={13} strokeWidth={2} hovered={copyHovered} />
					</button>
				{/if}

				{#if canRetry}
					<button
						type="button"
						class="bot-meta-btn"
						onclick={() => {
							retryIconRef?.rotate?.();
							onRetry?.(message.id);
						}}
						onpointerenter={() => (retryHovered = true)}
						onpointerleave={() => (retryHovered = false)}
						aria-label="다시 시도"
						title="다시 시도"
					>
						<RotateCcwIcon bind:this={retryIconRef} size={13} strokeWidth={2} hovered={retryHovered} />
					</button>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	.bot-ambient-message {
		width: 100%;
		max-width: 100%;
		background: transparent;
		border: none;
		padding: 0 0.15rem;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.bot-ambient-message.is-transient-error {
		color: var(--muted);
	}

	.bot-meta-row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 4px;
	}

	.bot-time {
		font-size: 0.6875rem;
		color: rgba(255, 255, 255, 0.45);
	}

	.bot-meta-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.bot-meta-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		padding: 0.18rem 0.42rem;
		border-radius: 9999px;
		border: 1px solid transparent;
		background: transparent;
		color: rgba(255, 255, 255, 0.48);
		font-size: 0.7rem;
		line-height: 1;
		cursor: pointer;
		transition:
			color 0.16s ease,
			background-color 0.16s ease,
			border-color 0.16s ease;
	}

	.bot-meta-btn:hover {
		color: rgba(255, 255, 255, 0.9);
		background: rgba(255, 255, 255, 0.08);
	}

	.bot-action-wrap {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.6rem;
		margin-bottom: 0.2rem;
	}

	.bot-action-pill {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.45rem 0.95rem;
		background: rgba(255, 255, 255, 0.1);
		border: 1px solid rgba(255, 255, 255, 0.25);
		border-radius: 9999px;
		color: #ffffff;
		font-size: 0.8rem;
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
			border-color 0.2s cubic-bezier(0.16, 1, 0.3, 1),
			transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
	}

	.bot-action-pill:hover {
		background: rgba(255, 255, 255, 0.2);
		border-color: rgba(255, 255, 255, 0.5);
		transform: translateY(-1px);
		box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
	}
</style>

