<script lang="ts">
	import FdLine from '#lib/common/design/fluid/FdLine.svelte';
	import type { QueueStatusDto } from '../logic/types';
	import { QUEUE_LEAVE_WARNING } from '../logic/bookingPage.svelte';

	interface Props {
		mobile: boolean;
		queueStatus: QueueStatusDto | null;
	}

	let { mobile, queueStatus }: Props = $props();

	const progressRatio = $derived.by(() => {
		if (
			typeof queueStatus?.rank !== 'number' ||
			typeof queueStatus?.total !== 'number' ||
			queueStatus.total <= 0
		) {
			return null;
		}
		return Math.max(0.04, Math.min(1, (queueStatus.total - queueStatus.rank + 1) / queueStatus.total));
	});

	// 바 길이가 짧을 때 물결이 뾰족해지지 않도록 진폭 · 겹 간격 · 파장 · 기본 높이를 바 비율에 맞춰 동적 조정
	const waveScale = $derived(
		progressRatio === null ? 1 : Math.min(1, Math.max(0.14, Math.pow(progressRatio, 0.72)))
	);

	const queueProgressSetting = $derived({
		color: 'var(--white)',
		waveColor: 'var(--white-2)',
		layers: 2,
		layerGap: Number((0.8 + 3.2 * waveScale).toFixed(2)),
		waveAmp: Number((0.6 + 3.6 * waveScale).toFixed(2)),
		waveLength: Math.round(18 + 30 * waveScale),
		spin: -3.4
	});

	const queueBaseHeight = $derived(Math.round(3 + 2 * waveScale));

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

<!-- 예매 1단계: 대기열 상태 중앙 뷰 (반투명 블러 스테이지 위 중앙 배치 + 하단 대기열 나가기 버튼) -->
<section class="queue-stage" aria-label="예매 대기열">
	<div class="queue-card">
		{#if queueStatus?.state === 'SOLD_OUT'}
			<p class="center-title">모든 좌석이 매진되었습니다</p>
			<p class="center-desc">취소 · 환불 좌석이 발생하면 다시 예매할 수 있습니다.</p>
		{:else if queueStatus?.state === 'EXPIRED'}
			<p class="center-title">대기열 순번이 만료되었습니다</p>
			<p class="center-desc">다시 예매 버튼을 눌러 대기열에 입장해 주세요.</p>
		{:else}
			<p class="queue-eyebrow">예매 대기 중</p>
			<p class="queue-rank">
				{#if typeof queueStatus?.rank === 'number'}
					{queueStatus.rank.toLocaleString('ko-KR')}번
				{:else}
					순번 확인 중...
				{/if}
			</p>

			{#if progressRatio !== null && typeof queueStatus?.total === 'number'}
				<div class="queue-progress-wrap" aria-hidden="true">
					<div class="queue-progress-track"></div>
					<div class="queue-progress-line">
						<FdLine
							active={true}
							direction="up"
							thickness={4}
							baseHeight={queueBaseHeight}
							progress={progressRatio}
							rounded={true}
							setting={queueProgressSetting}
						/>
					</div>
				</div>
				<p class="queue-meta">
					전체 대기 {queueStatus.total.toLocaleString('ko-KR')}명 · 예상 대기 {formatEta(queueStatus.etaSeconds)}
				</p>
			{/if}

			<div class="queue-warning" role="note">
				{mobile ? QUEUE_LEAVE_WARNING.mobile : QUEUE_LEAVE_WARNING.pc}
			</div>
		{/if}
	</div>
</section>

<style>
	.queue-stage {
		flex: 1;
		width: 100%;
		min-height: 60dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.25rem;
	}

	.queue-card {
		width: min(440px, 100%);
		padding: 1rem 1.25rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.75rem;
		box-sizing: border-box;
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

	.queue-progress-wrap {
		position: relative;
		width: min(320px, 100%);
		height: 16px;
	}

	/* 목표(100%) 지점까지 보이도록 하는 어두운 회색 배경 트랙 (FdLine thickness=4와 동일 두께) */
	.queue-progress-track {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		border-radius: 999px;
		background: var(--surface-2);
	}

	.queue-progress-line {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: flex-end;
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
</style>
