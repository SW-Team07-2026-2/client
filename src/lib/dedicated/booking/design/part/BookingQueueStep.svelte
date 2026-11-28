<script lang="ts">
	import type { QueueStatusDto } from '../../logic/types';

	interface Props {
		queueStatus: QueueStatusDto | null;
		onGoBack: () => void;
	}

	let { queueStatus, onGoBack }: Props = $props();

	function formatEta(etaSeconds?: number | null): string {
		if (typeof etaSeconds !== 'number' || !Number.isFinite(etaSeconds) || etaSeconds <= 0) {
			return '잠시 후 입장 예정';
		}
		if (etaSeconds < 60) return `약 ${Math.ceil(etaSeconds)}초`;
		const min = Math.floor(etaSeconds / 60);
		const sec = Math.floor(etaSeconds % 60);
		return sec > 0 ? `약 ${min}분 ${sec}초` : `약 ${min}분`;
	}
</script>

<!-- 예매 1단계: 대기열 상태 카드 (순수 렌더링) -->
<section class="queue-card" aria-label="예매 대기열">
	{#if queueStatus?.state === 'SOLD_OUT'}
		<p class="center-title">모든 좌석이 매진되었습니다</p>
		<p class="center-desc">취소 · 환불 좌석이 발생하면 다시 예매할 수 있습니다.</p>
		<button type="button" class="soft-btn" onclick={onGoBack}>공연으로 돌아가기</button>
	{:else if queueStatus?.state === 'EXPIRED'}
		<p class="center-title">대기열 순번이 만료되었습니다</p>
		<p class="center-desc">다시 예매 버튼을 눌러 대기열에 입장해 주세요.</p>
		<button type="button" class="soft-btn" onclick={onGoBack}>공연으로 돌아가기</button>
	{:else}
		<p class="queue-eyebrow">예매 대기 중</p>
		<p class="queue-rank">
			{#if typeof queueStatus?.rank === 'number'}
				{queueStatus.rank.toLocaleString('ko-KR')}번
			{:else}
				순번 확인 중...
			{/if}
		</p>

		{#if typeof queueStatus?.rank === 'number' && typeof queueStatus?.total === 'number' && queueStatus.total > 0}
			{@const progress = Math.max(
				4,
				Math.min(100, Math.round(((queueStatus.total - queueStatus.rank + 1) / queueStatus.total) * 100))
			)}
			<div class="queue-progress-track" aria-hidden="true">
				<div class="queue-progress-fill" style:width="{progress}%"></div>
			</div>
			<p class="queue-meta">
				전체 대기 {queueStatus.total.toLocaleString('ko-KR')}명 · 예상 대기 {formatEta(queueStatus.etaSeconds)}
			</p>
		{/if}

		<div class="queue-warning" role="note">
			화면을 나가거나 앱을 백그라운드로 전환하면 대기 순번이 사라집니다.
		</div>
	{/if}
</section>

<style>
	.queue-card {
		padding: 3.25rem 1.5rem;
		border-radius: 18px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.75rem;
	}

	.center-title {
		margin: 0;
		font-size: 1rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.center-desc {
		margin: 0;
		font-size: 0.85rem;
		color: var(--muted);
	}

	.queue-eyebrow {
		margin: 0;
		font-size: 0.84rem;
		color: var(--muted);
	}

	.queue-rank {
		margin: 0;
		font-size: 2.2rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.queue-progress-track {
		width: min(320px, 100%);
		height: 8px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.queue-progress-fill {
		height: 100%;
		border-radius: 999px;
		background: var(--white);
		transition: width 0.35s ease;
	}

	.queue-meta {
		margin: 0;
		font-size: 0.84rem;
		color: var(--fg);
	}

	.queue-warning {
		margin-top: 0.5rem;
		padding: 0.65rem 1rem;
		border-radius: 10px;
		background: color-mix(in srgb, var(--toast-error-bg) 60%, transparent);
		color: var(--toast-error-fg);
		font-size: 0.8rem;
		font-weight: var(--fw-medium);
	}

	.soft-btn {
		height: 38px;
		padding: 0 1rem;
		border: none;
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--white-2);
		font: inherit;
		font-size: 0.84rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
	}

	.soft-btn:hover {
		background: var(--surface-3);
		color: var(--white);
	}
</style>
