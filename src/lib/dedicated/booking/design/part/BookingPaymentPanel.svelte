<script lang="ts">
	interface Props {
		isCancellingHold: boolean;
		isMountingWidget: boolean;
		widgetError: string | null;
		onReturnToSeats: () => void;
		onRetryWidget: () => void;
	}

	let {
		isCancellingHold,
		isMountingWidget,
		widgetError,
		onReturnToSeats,
		onRetryWidget
	}: Props = $props();
</script>

<!-- 예매 결제 수단 패널 (좌석 캔버스 슬롯 대체 · 토스 페이먼츠 위젯 + 좌석 다시 선택) -->
<section class="payment-panel-stage" aria-label="결제 수단 선택">
	<div class="payment-panel-inner">
		<div class="payment-col-head">
			<h2 class="payment-heading">결제 수단</h2>
			<button
				type="button"
				class="soft-btn"
				disabled={isCancellingHold}
				onclick={onReturnToSeats}
			>
				{isCancellingHold ? '선점 해제 중...' : '좌석 다시 선택'}
			</button>
		</div>

		{#if widgetError}
			<div class="widget-error-box" role="alert">
				<p>{widgetError}</p>
				<button type="button" class="soft-btn" onclick={onRetryWidget}>
					위젯 다시 불러오기
				</button>
			</div>
		{:else}
			{#if isMountingWidget}
				<p class="widget-loading">토스 결제 위젯을 불러오는 중입니다...</p>
			{/if}
			<div class="toss-widget-surface">
				<div id="ticket-toss-methods"></div>
				<div id="ticket-toss-agreement"></div>
			</div>
		{/if}
	</div>
</section>

<style>
	.payment-panel-stage {
		width: 100%;
		height: 100%;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: none;
		-ms-overflow-style: none;
		background: var(--bg);
		padding: 1.25rem 1.5rem 2rem;
		box-sizing: border-box;
	}

	.payment-panel-stage::-webkit-scrollbar {
		display: none;
	}

	.payment-panel-inner {
		width: 100%;
		max-width: 760px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.payment-col-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.payment-heading {
		margin: 0;
		font-size: 1rem;
		font-weight: var(--fw-bold);
		color: var(--white);
	}

	.soft-btn {
		height: 32px;
		padding: 0 0.8rem;
		border: var(--thin-border);
		border-radius: 9px;
		background: var(--surface-1);
		color: var(--white-2);
		font: inherit;
		font-size: 0.78rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.soft-btn:hover:not(:disabled) {
		background: var(--surface-2);
		color: var(--white);
	}

	.soft-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.toss-widget-surface {
		border-radius: 16px;
		overflow: hidden;
		background: var(--white);
	}

	.widget-loading {
		margin: 0;
		font-size: 0.84rem;
		color: var(--muted);
	}

	.widget-error-box {
		padding: 1.25rem;
		border-radius: 14px;
		background: var(--surface);
		border: var(--thin-border);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
		font-size: 0.86rem;
		color: var(--toast-error-fg);
	}

	.widget-error-box p {
		margin: 0;
	}

	@container booking-flow (max-width: 820px) {
		.payment-panel-stage {
			padding: 0.95rem 1rem 1.5rem;
		}
	}
</style>
