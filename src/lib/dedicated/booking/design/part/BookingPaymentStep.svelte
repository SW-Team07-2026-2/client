<script lang="ts">
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import type { FluidSetting } from '#lib/common/type/fluid';
	import { formatBookingPrice, formatSelectedSeatLabel } from '../../logic/bookingPage.svelte';
	import type { SelectedSeatItem } from '../../logic/types';

	interface Props {
		mobile: boolean;
		selectedSeats: readonly SelectedSeatItem[];
		totalPrice: number;
		isCancellingHold: boolean;
		isMountingWidget: boolean;
		widgetError: string | null;
		isRequestingPayment: boolean;
		canSubmitPayment: boolean;
		primaryBtnSetting: FluidSetting;
		disabledBtnSetting: FluidSetting;
		onReturnToSeats: () => void;
		onRetryWidget: () => void;
		onRequestPayment: () => void;
	}

	let {
		mobile,
		selectedSeats,
		totalPrice,
		isCancellingHold,
		isMountingWidget,
		widgetError,
		isRequestingPayment,
		canSubmitPayment,
		primaryBtnSetting,
		disabledBtnSetting,
		onReturnToSeats,
		onRetryWidget,
		onRequestPayment
	}: Props = $props();
</script>

<!-- 예매 3단계: 토스 결제 위젯 + 예매 요약 사이드바 (순수 렌더링) -->
<div class="payment-layout" class:is-mobile={mobile}>
	<section class="payment-widget-col" aria-label="결제 수단 선택">
		<div class="payment-col-head">
			<h2 class="summary-heading">결제 수단</h2>
			<button
				type="button"
				class="soft-btn is-sm"
				disabled={isCancellingHold}
				onclick={onReturnToSeats}
			>
				{isCancellingHold ? '선점 해제 중...' : '좌석 다시 선택'}
			</button>
		</div>

		{#if widgetError}
			<div class="widget-error-box" role="alert">
				<p>{widgetError}</p>
				<button type="button" class="soft-btn is-sm" onclick={onRetryWidget}>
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
	</section>

	<aside class="summary-panel" aria-label="예매 결제 요약">
		<div class="summary-head">
			<h2 class="summary-heading">예매 요약</h2>
			<span class="summary-quota">{selectedSeats.length}매</span>
		</div>

		<ul class="picked-list">
			{#each selectedSeats as seat (seat.id)}
				<li class="picked-item">
					<span class="picked-label">{formatSelectedSeatLabel(seat)}</span>
					<span class="picked-price">{formatBookingPrice(seat.price)}</span>
				</li>
			{/each}
		</ul>

		<div class="summary-total-row">
			<span>최종 결제 금액</span>
			<strong class="summary-total-val">{formatBookingPrice(totalPrice)}</strong>
		</div>

		<p class="policy-caption">
			취소 · 환불은 예매한 회차 시작 24시간 전까지 가능합니다.
		</p>

		<FdButton
			type="button"
			fullWidth
			setting={canSubmitPayment ? primaryBtnSetting : disabledBtnSetting}
			disabled={!canSubmitPayment}
			class="booking-primary-fd-btn"
			onclick={onRequestPayment}
		>
			{#if isRequestingPayment}
				결제창 여는 중...
			{:else}
				{formatBookingPrice(totalPrice)} 결제하기
			{/if}
		</FdButton>
	</aside>
</div>

<style>
	.payment-layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		gap: 1.5rem;
		align-items: start;
	}

	.payment-layout.is-mobile {
		grid-template-columns: 1fr;
	}

	.payment-widget-col {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.payment-col-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.toss-widget-surface {
		border-radius: 16px;
		overflow: hidden;
		background: var(--white);
		padding: 0.5rem;
	}

	.widget-loading {
		margin: 0;
		font-size: 0.84rem;
		color: var(--muted);
	}

	.widget-error-box {
		padding: 1.5rem;
		border-radius: 14px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
		text-align: center;
		font-size: 0.86rem;
		color: var(--toast-error-fg);
	}

	.widget-error-box p {
		margin: 0;
	}

	.summary-panel {
		position: sticky;
		top: calc(var(--pc-header-height, 70px) + 1.25rem);
		padding: 1.2rem;
		border-radius: 16px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.payment-layout.is-mobile .summary-panel {
		position: static;
	}

	.summary-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.summary-heading {
		margin: 0;
		font-size: 0.96rem;
		font-weight: var(--fw-bold);
		color: var(--white);
	}

	.summary-quota {
		font-size: 0.8rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.picked-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.picked-item {
		padding: 0.55rem 0.7rem;
		border-radius: 10px;
		background: var(--surface-dim);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.82rem;
	}

	.picked-label {
		color: var(--white-2);
	}

	.picked-price {
		color: var(--white);
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
	}

	.summary-total-row {
		padding-top: 0.85rem;
		border-top: var(--thin-border);
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-size: 0.86rem;
		color: var(--muted);
	}

	.summary-total-val {
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.policy-caption {
		margin: 0;
		font-size: 0.76rem;
		color: var(--muted);
		line-height: 1.45;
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

	.soft-btn.is-sm {
		height: 32px;
		padding: 0 0.75rem;
		font-size: 0.78rem;
	}

	.soft-btn:hover:not(:disabled) {
		background: var(--surface-3);
		color: var(--white);
	}
</style>
