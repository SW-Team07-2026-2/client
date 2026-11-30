<script lang="ts">
	import DetailTopNav from '#lib/common/design/DetailTopNav.svelte';

	interface Props {
		mobile: boolean;
		title: string;
		sessionLabel: string;
		venueName?: string;
		showMeta: boolean;
		showTimer: boolean;
		remainingSec: number | null;
		hasBlur: boolean;
		isScrolled: boolean;
		onGoBack: () => void;
	}

	let {
		mobile,
		title,
		sessionLabel,
		venueName = '',
		showMeta,
		showTimer,
		remainingSec,
		hasBlur,
		isScrolled,
		onGoBack
	}: Props = $props();

	const safeSec = $derived(Math.max(0, Math.floor(remainingSec ?? 0)));
	const timerHours = $derived(Math.floor(safeSec / 3600));
	const timerMinutes = $derived(Math.floor((safeSec % 3600) / 60));
	const timerSecs = $derived(safeSec % 60);
	const hasTimerHours = $derived(timerHours > 0);
	const isTimerUrgent = $derived(remainingSec !== null && remainingSec <= 60);

	const pad2 = (n: number) => String(n).padStart(2, '0');
</script>

<!-- 예매 상단 고정 헤더: 이전 버튼 · 공연명/회차/공연장 · 남은 시간 타이머 -->
<header class="booking-top-bar" class:has-blur={hasBlur} class:is-scrolled={isScrolled}>
	<div class="booking-top-bar-inner">
		<DetailTopNav {mobile} backLabel="이전" returnToPage={false} onBack={onGoBack}>
			{#snippet center()}
				{#if showMeta}
					<div class="top-compact-meta">
						<p class="top-compact-title">{title}</p>
						<p class="top-compact-sub">
							<span>{sessionLabel}</span>
							{#if venueName}
								<span class="top-compact-venue-wrap">
									<span class="dot-sep" aria-hidden="true">·</span>
									<span class="top-compact-venue">{venueName}</span>
								</span>
							{/if}
						</p>
					</div>
				{/if}
			{/snippet}

			{#snippet actions()}
				{#if showTimer && remainingSec !== null}
					<div
						class="booking-timer"
						class:is-urgent={isTimerUrgent}
						role="timer"
						aria-live="off"
						aria-label="남은 예매 시간 {hasTimerHours ? `${timerHours}시간 ` : ''}{timerMinutes}분 {timerSecs}초"
					>
						<div class="timer-area">
							{#if hasTimerHours}
								<div class="timer-item-group">
									<span class="timer-item">{pad2(timerHours)}</span>
								</div>
								<span class="timer-separator" aria-hidden="true">:</span>
							{/if}

							<div class="timer-item-group">
								<span class="timer-item">{pad2(timerMinutes)}</span>
							</div>

							<span class="timer-separator" aria-hidden="true">:</span>

							<div class="timer-item-group">
								<span class="timer-item">{pad2(timerSecs)}</span>
							</div>
						</div>
					</div>
				{/if}
			{/snippet}
		</DetailTopNav>
	</div>
</header>

<style>
	.booking-top-bar {
		flex-shrink: 0;
		position: sticky;
		top: 0;
		z-index: 20;
		width: 100%;
		border-bottom: var(--thin-border);
		border-bottom-color: transparent;
		transition:
			border-bottom-color 0.24s ease,
			background-color 0.36s cubic-bezier(0.22, 1, 0.36, 1),
			-webkit-backdrop-filter 0.36s ease,
			backdrop-filter 0.36s ease;
	}

	.booking-top-bar.has-blur {
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
	}

	.booking-top-bar.is-scrolled {
		border-bottom: var(--thin-border);
	}

	.booking-top-bar-inner {
		width: 100%;
		padding: max(0.85rem, env(safe-area-inset-top, 0px)) 1.15rem 0.6rem;
		box-sizing: border-box;
	}

	.booking-top-bar :global(.detail-top-nav) {
		margin-bottom: 0;
	}

	.top-compact-meta {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}

	.top-compact-title {
		margin: 0;
		font-size: 1.04rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.top-compact-sub {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
		display: flex;
		align-items: center;
		gap: 0.28rem;
		white-space: nowrap;
		overflow: hidden;
	}

	.top-compact-venue-wrap {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		min-width: 0;
	}

	.top-compact-venue {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.dot-sep {
		opacity: 0.5;
	}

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

	/* 좁은 화면(화면 폭 동적 반응): 상단 바 텍스트 축소 및 공연장명 숨김 */
	@container booking-flow (max-width: 820px) {
		.booking-top-bar-inner {
			padding: max(0.65rem, env(safe-area-inset-top, 0px)) var(--content-padding-x-mobile) 0.5rem;
		}

		.top-compact-title {
			font-size: 0.88rem;
		}

		.top-compact-sub {
			font-size: 0.72rem;
		}

		.top-compact-venue-wrap {
			display: none;
		}
	}
</style>
