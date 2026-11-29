<script lang="ts">
	interface Props {
		/** 남은 시간(초) */
		seconds: number;
		/** 임박 강조 여부 (예: 60초 이하) */
		urgent?: boolean;
		/** 1시간 미만이어도 시(HH) 자리 표시 여부 */
		showHours?: boolean;
	}

	let { seconds, urgent = false, showHours = false }: Props = $props();

	const safeSec = $derived(Math.max(0, Math.floor(seconds)));
	const hours = $derived(Math.floor(safeSec / 3600));
	const minutes = $derived(Math.floor((safeSec % 3600) / 60));
	const secs = $derived(safeSec % 60);
	const hasHours = $derived(showHours || hours > 0);

	const pad2 = (n: number) => String(n).padStart(2, '0');
</script>

<!-- 예매 남은 시간 타이머 (라벨 없이 큰 숫자 그룹 + 구분자 · 좌측 이전 화살표와 수평 중앙 정렬) -->
<div
	class="booking-timer"
	class:is-urgent={urgent}
	role="timer"
	aria-live="off"
	aria-label="남은 예매 시간 {hasHours ? `${hours}시간 ` : ''}{minutes}분 {secs}초"
>
	<div class="timer-area">
		{#if hasHours}
			<div class="timer-item-group">
				<span class="timer-item">{pad2(hours)}</span>
			</div>
			<span class="timer-separator" aria-hidden="true">:</span>
		{/if}

		<div class="timer-item-group">
			<span class="timer-item">{pad2(minutes)}</span>
		</div>

		<span class="timer-separator" aria-hidden="true">:</span>

		<div class="timer-item-group">
			<span class="timer-item">{pad2(secs)}</span>
		</div>
	</div>
</div>

<style>
	.booking-timer {
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.timer-area {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.timer-item-group {
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.timer-item {
		min-width: 2.35ch;
		padding: 0.34rem 0.62rem;
		border-radius: 12px;
		border: none;
		background: var(--surface);
		color: var(--white);
		font-size: 1.68rem;
		font-weight: var(--fw-extrabold);
		line-height: 1.1;
		letter-spacing: -0.02em;
		text-align: center;
		font-variant-numeric: tabular-nums;
		transition:
			background-color 0.2s ease,
			color 0.2s ease;
	}

	.timer-separator {
		color: var(--muted);
		font-size: 1.45rem;
		font-weight: var(--fw-bold);
		line-height: 1;
		user-select: none;
	}

	.booking-timer.is-urgent .timer-item {
		background: color-mix(in srgb, var(--toast-error-bg) 82%, transparent);
		color: var(--toast-error-fg);
	}

	.booking-timer.is-urgent .timer-separator {
		color: var(--toast-error-fg);
	}
</style>
