<script lang="ts">
	import DistortionWave from '#lib/common/design/rainbow/DistortionWave.svelte';
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import FdDiv from '#lib/common/design/fluid/FdDiv.svelte';
	import { createPrimaryCtaSetting } from '#lib/common/design/fluid/ctaPreset';
	import { FluidSetting } from '#lib/common/type/fluid';
	import SlidingPrice from '#lib/common/design/SlidingPrice.svelte';
	import { LoadingSpinner } from '#lib/dedicated/loading';
	import type { PaymentReceiptRow } from '../logic/paymentResultPage.svelte';
	import type { PaymentConfirmStatus, PaymentView } from '../logic/types';

	interface Props {
		mobile: boolean;
		status: PaymentConfirmStatus;
		payment: PaymentView | null;
		orderName: string;
		amount: number | null;
		orderRef: string;
		receiptRows?: readonly PaymentReceiptRow[];
		errorCode: string | null;
		errorMessage: string | null;
		onRetryConfirm: () => void;
		onGoToOrders: () => void;
		onGoToCart: () => void;
		onGoToCheckout: () => void;
		onGoHome: () => void;
	}

	let {
		mobile,
		status,
		payment,
		orderName,
		amount,
		orderRef,
		receiptRows,
		errorCode,
		errorMessage,
		onRetryConfirm,
		onGoToOrders,
		onGoToCart,
		onGoToCheckout,
		onGoHome
	}: Props = $props();

	const PRIMARY_BTN_SETTING = createPrimaryCtaSetting(360);

	const ICON_BASE_SETTING = new FluidSetting({
		radius: 999,
		inset: 3,
		reach: 14,
		bulge: 1.4,
		bulgeWidth: 10,
		layers: 2,
		layerGap: 2.8,
		waveAmp: 1.8,
		waveLength: 42,
		spin: 1.1,
		pauseWhenIdle: false,
		hoverReactive: false,
		bulgeReactive: false,
		clickReactive: false,
		borderWidth: 0
	});

	const ICON_LOADING_SETTING = ICON_BASE_SETTING.with({
		color: 'var(--surface-2)',
		hoverColor: 'var(--surface-2)',
		waveColor: 'var(--surface-3)',
		hoverWaveColor: 'var(--surface-3)',
		textColor: 'var(--white)'
	});

	const ICON_SUCCESS_SETTING = ICON_BASE_SETTING.with({
		color: '#34d17a',
		hoverColor: '#34d17a',
		waveColor: '#22c55e',
		hoverWaveColor: '#22c55e',
		textColor: '#ffffff'
	});

	const ICON_FAILED_SETTING = ICON_BASE_SETTING.with({
		color: '#ff5a5f',
		hoverColor: '#ff5a5f',
		waveColor: '#e04348',
		hoverWaveColor: '#e04348',
		textColor: '#ffffff'
	});

	const iconCircleSetting = $derived(
		status === 'failed'
			? ICON_FAILED_SETTING
			: status === 'succeeded'
				? ICON_SUCCESS_SETTING
				: ICON_LOADING_SETTING
	);

	const formattedCompletedAt = $derived.by(() => {
		const raw = payment?.completedAt || payment?.requestedAt;
		if (!raw) return '';
		return raw.replace('T', ' ').slice(0, 16);
	});
	const resolvedReceiptRows = $derived.by<PaymentReceiptRow[]>(() => {
		if (receiptRows && receiptRows.length > 0) return [...receiptRows];
		const fallback: PaymentReceiptRow[] = [];
		if (orderRef) fallback.push({ label: '주문 번호', value: orderRef, mono: true });
		if (payment?.method) fallback.push({ label: '결제 수단', value: payment.method });
		if (formattedCompletedAt) fallback.push({ label: '결제 일시', value: formattedCompletedAt });
		if (status === 'succeeded') fallback.push({ label: '결제 상태', value: '승인 완료' });
		return fallback;
	});
	const isWaveShell = $derived(
		status === 'confirming' || status === 'succeeded' || status === 'failed'
	);
	const isWaveRevealed = $derived(status === 'succeeded' || status === 'failed');
	const wavePalette = $derived(status === 'failed' ? '#ff5a5f' : 'green');
	const isMobileFullscreenWave = $derived(mobile && isWaveShell);
	let iconSourceEl = $state<HTMLDivElement | undefined>(undefined);
</script>

<!-- 결제 후 결과 뷰 (승인 중 -> 완료/실패 rainbow_receipt DistortionWave 전환 · 아이콘 원 기준 horizontal 파동) -->
<div
	class="result-page"
	class:is-mobile={mobile}
	class:is-fullscreen-wave={isMobileFullscreenWave}
>
	<div
		class="result-card"
		class:is-wave-shell={isWaveShell}
		class:is-fullscreen-wave={isMobileFullscreenWave}
	>
		{#if isWaveShell}
			<DistortionWave
				revealed={isWaveRevealed}
				source={iconSourceEl}
				type="horizontal"
				palette={wavePalette}
				style={isMobileFullscreenWave
					? { width: '100%', height: '100%', borderRadius: 0, overflow: 'hidden' }
					: { width: '100%', borderRadius: 24, overflow: 'hidden' }}
			>
				{#snippet children()}
					<div class="wave-face is-confirming" class:is-fullscreen={isMobileFullscreenWave}>
						<div class="wave-face-inner is-confirming-inner">
							<div class="confirming-center">
								<h1 class="result-title">결제를 승인하고 있습니다</h1>
								<p class="result-desc">잠시만 기다려 주세요. 창을 닫지 마세요.</p>
							</div>
						</div>
					</div>
				{/snippet}

				{#snippet revealedContent()}
					<div
						class="wave-face"
						class:is-succeeded={status === 'succeeded'}
						class:is-failed={status === 'failed'}
						class:is-fullscreen={isMobileFullscreenWave}
					>
						<div class="wave-face-inner is-result-inner">
							{#if status === 'failed'}
								<div class="result-head">
									<h1 class="result-title">결제를 완료하지 못했습니다</h1>
								</div>

								<div class="result-middle">
									<p class="result-desc is-centered">
										{errorMessage || '결제 처리 중 문제가 발생했습니다.'}
									</p>
									{#if errorCode}
										<p class="result-code">오류 코드: {errorCode}</p>
									{/if}
								</div>

								<div class="result-bottom">
									<div class="result-actions">
										<div class="primary-btn-wrap">
											<FdButton
												setting={PRIMARY_BTN_SETTING}
												fullWidth
												class="result-primary-fd-btn"
												onclick={onGoToCheckout}
											>
												다시 결제하기
											</FdButton>
										</div>
										<button type="button" class="secondary-btn" onclick={onGoToCart}>
											장바구니로 이동
										</button>
									</div>
								</div>
							{:else}
								<div class="result-head">
									<h1 class="result-title">결제가 완료되었습니다</h1>
									{#if orderName}
										<p class="result-desc">{orderName}</p>
									{/if}
								</div>

								<div class="result-middle is-receipt">
									<dl class="receipt-list">
										{#each resolvedReceiptRows as row (row.label)}
											<div class="receipt-row">
												<dt>{row.label}</dt>
												<dd class:is-mono={row.mono}>{row.value}</dd>
											</div>
										{/each}
									</dl>
								</div>

								<div class="result-bottom">
									{#if amount !== null}
										<div class="receipt-total-bar">
											<span class="total-label">결제 금액</span>
											<strong class="total-value"><SlidingPrice value={amount} /></strong>
										</div>
									{/if}

									<div class="result-actions">
										<div class="primary-btn-wrap">
											<FdButton
												setting={PRIMARY_BTN_SETTING}
												fullWidth
												class="result-primary-fd-btn"
												onclick={onGoToOrders}
											>
												주문 내역 확인
											</FdButton>
										</div>
										<button type="button" class="secondary-btn" onclick={onGoHome}>
											홈으로 돌아가기
										</button>
									</div>
								</div>
							{/if}
						</div>
					</div>
				{/snippet}

				{#snippet overlay()}
					<div
						class="wave-icon-overlay"
						class:is-fullscreen={isMobileFullscreenWave}
						aria-hidden="true"
					>
						<FdDiv
							bind:wrapEl={iconSourceEl}
							setting={iconCircleSetting}
							class="wave-icon-fd"
							bodyClass="wave-icon-body"
						>
							<div class="wave-icon-slot">
								<svg
									class="morph-status-svg"
									class:is-loading={status === 'confirming'}
									class:is-success={status === 'succeeded'}
									class:is-failed={status === 'failed'}
									viewBox="0 0 36 36"
									fill="none"
									stroke="currentColor"
									stroke-width="2.6"
									stroke-linecap="round"
									stroke-linejoin="round"
								>
									<!-- 회전하는 로딩 아크 -->
									<g class="spinner-rotator">
										<circle class="spinner-arc" cx="18" cy="18" r="10.5" pathLength="100" />
									</g>

									<!-- 완료 체크 선 -->
									<path
										class="check-stroke"
										d="M10.5 18.5 15.5 23.5 25.5 13"
										pathLength="100"
									/>

									<!-- 실패 X 선 -->
									<path class="x-stroke is-a" d="M12 12 24 24" pathLength="100" />
									<path class="x-stroke is-b" d="M24 12 12 24" pathLength="100" />
								</svg>
							</div>
						</FdDiv>
					</div>
				{/snippet}
			</DistortionWave>
		{:else}
			<div class="result-icon is-pending" aria-hidden="true">
				<LoadingSpinner size={26} />
			</div>
			<h1 class="result-title">결제 결과를 확인 중입니다</h1>
			<p class="result-desc">{errorMessage || '결제사 응답이 지연되고 있습니다.'}</p>

			<div class="result-actions">
				<div class="primary-btn-wrap">
					<FdButton
						setting={PRIMARY_BTN_SETTING}
						fullWidth
						class="result-primary-fd-btn"
						onclick={onRetryConfirm}
					>
						승인 상태 다시 확인
					</FdButton>
				</div>
				<button type="button" class="secondary-btn" onclick={onGoToOrders}>주문 내역 보기</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.result-page {
		width: 100%;
		min-height: calc(100dvh - var(--pc-header-height, 70px));
		padding: 3rem var(--content-padding-x) 4rem;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--bg);
		color: var(--fg);
	}

	.result-page.is-mobile {
		min-height: 100dvh;
		padding: calc(var(--mb-detail-top-offset, 60px) + 2rem) var(--content-padding-x-mobile) 3rem;
	}

	.result-page.is-mobile.is-fullscreen-wave {
		position: fixed;
		inset: 0;
		z-index: 60;
		width: 100%;
		height: 100dvh;
		min-height: 0;
		padding: 0;
		overflow: hidden;
		background: var(--bg);
	}

	.result-card {
		width: 100%;
		max-width: 460px;
		padding: 2.25rem 1.75rem;
		border-radius: 24px;
		background: var(--surface-dim);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		box-sizing: border-box;
		overflow: hidden;
	}

	.result-card.is-wave-shell {
		padding: 0;
	}

	.result-card.is-fullscreen-wave {
		width: 100%;
		max-width: none;
		height: 100%;
		border-radius: 0;
		background: var(--bg);
	}

	.result-card.is-fullscreen-wave :global(.distortion-wave-root) {
		height: 100%;
	}

	.result-card.is-fullscreen-wave :global(.wave-layer) {
		height: 100%;
		overflow-y: auto;
	}

	.wave-face {
		width: 100%;
		height: min(640px, calc(100dvh - var(--pc-header-height, 70px) - 7rem));
		min-height: 520px;
		padding: 2.25rem 1.75rem;
		background: var(--surface-dim);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		text-align: center;
		box-sizing: border-box;
		overflow: hidden;
	}

	.wave-face.is-fullscreen {
		height: 100%;
		min-height: 100%;
		overflow: visible;
		background: var(--bg);
		padding: calc(var(--mb-detail-top-offset, 60px) + 3.25rem + env(safe-area-inset-top, 0px))
			var(--content-padding-x-mobile) calc(2rem + env(safe-area-inset-bottom, 0px));
	}

	.wave-face-inner {
		flex: 1;
		min-height: 0;
		width: 100%;
		max-width: 400px;
		padding-top: calc(64px + 1.25rem);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.wave-face-inner.is-confirming-inner {
		padding-top: 0;
		justify-content: center;
	}

	.wave-face.is-fullscreen .wave-face-inner.is-confirming-inner {
		justify-content: flex-start;
		padding-top: calc(68px + 1.25rem);
	}

	.confirming-center {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		padding-top: 2rem;
	}

	.wave-face.is-fullscreen .confirming-center {
		padding-top: 0;
	}

	.result-head {
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		flex-shrink: 0;
	}

	.result-middle {
		flex: 1;
		min-height: 0;
		width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 1rem 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--line) transparent;
	}

	.result-middle > :global(:first-child) {
		margin-top: auto;
	}

	.result-middle > :global(:last-child) {
		margin-bottom: auto;
	}

	.result-middle::-webkit-scrollbar {
		width: 6px;
	}

	.result-middle::-webkit-scrollbar-track {
		background: transparent;
	}

	.result-middle::-webkit-scrollbar-thumb {
		background: var(--line);
		border-radius: 999px;
	}

	.result-middle.is-receipt {
		overflow: hidden;
		justify-content: center;
	}

	.result-middle.is-receipt > :global(:first-child),
	.result-middle.is-receipt > :global(:last-child) {
		margin-top: 0;
		margin-bottom: 0;
	}

	.wave-face.is-fullscreen .result-middle {
		flex: 0 0 auto;
		overflow-y: visible;
		justify-content: flex-start;
		padding: 1.5rem 0 1rem;
	}

	.wave-face.is-fullscreen .result-middle > :global(:first-child),
	.wave-face.is-fullscreen .result-middle > :global(:last-child) {
		margin-top: 0;
		margin-bottom: 0;
	}

	.wave-face.is-fullscreen .receipt-list {
		max-height: none;
		overflow-y: visible;
	}

	.result-bottom {
		width: 100%;
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		flex-shrink: 0;
	}

	.wave-icon-overlay {
		position: absolute;
		top: 2.25rem;
		left: 50%;
		transform: translateX(-50%);
		pointer-events: none;
	}

	.wave-icon-overlay.is-fullscreen {
		top: calc(var(--mb-detail-top-offset, 60px) + 3.25rem + env(safe-area-inset-top, 0px));
	}

	.wave-icon-overlay :global(.fd-wrap.wave-icon-fd) {
		width: 68px;
		height: 68px;
	}

	.wave-icon-overlay :global(.fd-body.wave-icon-body) {
		width: 68px;
		height: 68px;
		padding: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.wave-icon-slot {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.morph-status-svg {
		width: 34px;
		height: 34px;
		overflow: visible;
	}

	.spinner-rotator {
		transform-origin: 18px 18px;
		animation: status-spin 0.9s linear infinite;
	}

	.spinner-arc {
		fill: none;
		stroke: currentColor;
		stroke-dasharray: 28 72;
		stroke-dashoffset: 0;
		transform-origin: 18px 18px;
		animation: status-arc-dash 1.35s ease-in-out infinite;
		transition:
			stroke-dasharray 0.24s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.22s ease,
			transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.morph-status-svg:not(.is-loading) .spinner-rotator {
		animation: none;
	}

	.morph-status-svg:not(.is-loading) .spinner-arc {
		animation: none;
		stroke-dasharray: 0 100;
		opacity: 0;
		transform: scale(0.72) rotate(90deg);
	}

	.check-stroke,
	.x-stroke {
		stroke-dasharray: 100;
		stroke-dashoffset: 100;
		opacity: 0;
		transform-origin: 18px 18px;
		transform: scale(0.84);
		transition:
			stroke-dashoffset 0.38s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.16s ease,
			transform 0.38s cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.morph-status-svg.is-success .check-stroke {
		stroke-dashoffset: 0;
		opacity: 1;
		transform: scale(1);
		transition-delay: 0.12s;
	}

	.morph-status-svg.is-failed .x-stroke.is-a {
		stroke-dashoffset: 0;
		opacity: 1;
		transform: scale(1);
		transition-delay: 0.1s;
	}

	.morph-status-svg.is-failed .x-stroke.is-b {
		stroke-dashoffset: 0;
		opacity: 1;
		transform: scale(1);
		transition-delay: 0.18s;
	}

	@keyframes status-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes status-arc-dash {
		0% {
			stroke-dasharray: 12 88;
			stroke-dashoffset: 0;
		}
		50% {
			stroke-dasharray: 52 48;
			stroke-dashoffset: -22;
		}
		100% {
			stroke-dasharray: 12 88;
			stroke-dashoffset: -100;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.spinner-rotator,
		.spinner-arc {
			animation: none;
		}
		.spinner-arc,
		.check-stroke,
		.x-stroke {
			transition: none;
		}
	}

	.result-icon {
		width: 60px;
		height: 60px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white);
		display: flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 1.25rem;
	}

	.result-title {
		margin: 0;
		font-size: 1.3rem;
		font-weight: var(--fw-extrabold);
		letter-spacing: -0.025em;
		color: var(--white);
	}

	.result-desc {
		margin: 0.55rem 0 0;
		font-size: 0.92rem;
		color: var(--muted);
		line-height: 1.5;
		word-break: keep-all;
	}

	.result-desc.is-centered {
		margin-top: 0;
	}

	.result-code {
		margin: 0.4rem 0 0;
		font-size: 0.78rem;
		color: var(--muted);
		opacity: 0.8;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.receipt-list {
		width: 100%;
		max-height: 100%;
		margin: 0;
		padding: 1.1rem 0;
		box-sizing: border-box;
		border-top: var(--thin-border);
		border-bottom: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 0.72rem;
		text-align: left;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--line) transparent;
	}

	.receipt-list::-webkit-scrollbar {
		width: 6px;
	}

	.receipt-list::-webkit-scrollbar-track {
		background: transparent;
	}

	.receipt-list::-webkit-scrollbar-thumb {
		background: var(--line);
		border-radius: 999px;
	}

	.receipt-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		font-size: 0.88rem;
	}

	.receipt-row dt {
		color: var(--muted);
		flex-shrink: 0;
	}

	.receipt-row dd {
		margin: 0;
		min-width: 0;
		color: var(--fg);
		font-weight: var(--fw-medium);
		text-align: right;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.receipt-row dd.is-mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.82rem;
	}

	.receipt-total-bar {
		width: 100%;
		padding: 0.2rem 0.1rem 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.total-label {
		font-size: 0.92rem;
		font-weight: var(--fw-semibold);
		color: var(--white-2);
	}

	.total-value {
		font-size: 1.08rem;
		font-weight: var(--fw-bold);
		color: var(--white);
	}

	.result-actions {
		width: 100%;
		margin-top: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: center;
		gap: 0.65rem;
	}

	.primary-btn-wrap {
		min-width: 0;
	}

	.primary-btn-wrap :global(.fd-wrap) {
		margin: -6px;
		width: calc(100% + 12px);
	}

	.primary-btn-wrap :global(.fd-btn.result-primary-fd-btn) {
		width: 100%;
		height: 48px;
		font-size: 0.92rem;
		font-weight: var(--fw-bold);
	}

	.secondary-btn {
		width: 100%;
		min-width: 0;
		height: 48px;
		border: none;
		border-radius: 14px;
		background: var(--surface-1);
		color: var(--white-2);
		font: inherit;
		font-size: 0.9rem;
		font-weight: var(--fw-semibold);
		white-space: nowrap;
		cursor: pointer;
		transition: background-color 0.16s ease;
	}

	.secondary-btn:hover {
		background: var(--surface-2);
	}
</style>
