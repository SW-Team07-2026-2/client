<script lang="ts">
	import { CheckIcon, RefreshCcwIcon } from '#lib/common/design/icon';
	import {
		formatCountdown,
		formatKstDateTime,
		formatKstTime,
		type BookingStatus,
		type EntryStatus
	} from '../../logic/ticketPart.svelte';
	import EntryQrCanvas from './EntryQrCanvas.svelte';

	interface Props {
		mobile: boolean;
		bookingId: number;
		bookingStatus: BookingStatus;
		statusLabel: string;
		entryStatus: EntryStatus;
		qrToken: string | null;
		qrValid: boolean;
		qrLoading: boolean;
		qrError: string | null;
		opensAt?: string | null;
		closesAt?: string | null;
		checkedInAt?: string | null;
		getRemainingMs: (iso?: string | null) => number;
		onRetryQr: (bookingId: number) => void;
	}

	let {
		mobile,
		bookingId,
		bookingStatus,
		statusLabel,
		entryStatus,
		qrToken,
		qrValid,
		qrLoading,
		qrError,
		opensAt,
		closesAt,
		checkedInAt,
		getRemainingMs,
		onRetryQr
	}: Props = $props();

	function getUnavailableMessage(status: BookingStatus): string {
		if (status === 'CANCELLED') return '취소된 예매로 입장 QR이 제공되지 않습니다.';
		if (status === 'EXPIRED') return '만료된 예매로 입장 QR이 제공되지 않습니다.';
		if (status === 'PENDING') return '결제가 완료된 후 입장 QR이 발급됩니다.';
		return '현재 입장 QR을 표시할 수 없습니다.';
	}
</script>

<!-- 티켓 상세 내부 입장 QR / 5가지 입장 상태(entryStatus) 패널 (순수 렌더링) -->
<div class="qr-section" data-entry-status={entryStatus}>
	{#if entryStatus === 'AVAILABLE'}
		{#if qrValid && qrToken}
			<EntryQrCanvas token={qrToken} size={mobile ? 180 : 196} />

			<div class="qr-meta">
				<p class="qr-status-title">입장 QR 코드</p>
				{#if closesAt}
					<p class="qr-countdown-line">
						입장 마감까지
						<strong class="qr-countdown-val">
							{formatCountdown(getRemainingMs(closesAt))}
						</strong>
						<span class="qr-sub-time">({formatKstTime(closesAt)} 마감)</span>
					</p>
				{/if}
				<p class="qr-hint">
					{#if qrError}
						네트워크가 불안정합니다. 현재 QR은 만료 전까지 사용할 수 있습니다.
					{:else}
						보안을 위해 QR 코드가 자동으로 갱신됩니다.
					{/if}
				</p>
			</div>
		{:else if qrLoading}
			<div class="qr-placeholder-box">
				<p class="qr-status-title">입장 QR을 발급하는 중입니다...</p>
			</div>
		{:else}
			<div class="qr-placeholder-box is-error">
				<p class="qr-status-title">
					{qrError || 'QR 유효 시간이 만료되었습니다.'}
				</p>
				<button type="button" class="qr-retry-btn" onclick={() => onRetryQr(bookingId)}>
					<RefreshCcwIcon size={14} />
					<span>다시 시도</span>
				</button>
			</div>
		{/if}
	{:else if entryStatus === 'NOT_OPEN'}
		<div class="qr-state-card">
			<p class="qr-state-eyebrow">QR 공개까지 남은 시간</p>
			<p class="qr-big-countdown">
				{opensAt ? formatCountdown(getRemainingMs(opensAt)) : '-'}
			</p>
			<p class="qr-hint">
				입장 QR은 예매한 회차 시작 60분 전
				{#if opensAt}
					({formatKstDateTime(opensAt)})
				{/if}
				부터 공개됩니다.
			</p>
		</div>
	{:else if entryStatus === 'CHECKED_IN'}
		<div class="qr-state-card is-checked">
			<span class="checked-icon" aria-hidden="true">
				<CheckIcon size={18} />
			</span>
			<p class="qr-status-title">입장 완료 · 관람중</p>
			{#if checkedInAt}
				<p class="qr-hint">
					검표 시각 {formatKstDateTime(checkedInAt)}
				</p>
			{/if}
		</div>
	{:else if entryStatus === 'CLOSED'}
		<div class="qr-state-card">
			<p class="qr-status-title">입장 마감</p>
			<p class="qr-hint">
				{#if closesAt}
					입장 마감 시각({formatKstDateTime(closesAt)})이 지나 QR 입장이 종료되었습니다.
				{:else}
					입장 가능 시간이 마감되었습니다.
				{/if}
			</p>
		</div>
	{:else}
		<div class="qr-state-card">
			<p class="qr-status-title">{statusLabel}</p>
			<p class="qr-hint">
				{getUnavailableMessage(bookingStatus)}
			</p>
		</div>
	{/if}
</div>

<style>
	.qr-section {
		padding: 1.25rem 1.1rem;
		border-radius: 14px;
		background: var(--surface-1);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.9rem;
	}

	.qr-meta,
	.qr-state-card,
	.qr-placeholder-box {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.4rem;
	}

	.qr-state-eyebrow {
		margin: 0;
		font-size: 0.78rem;
		color: var(--muted);
	}

	.qr-big-countdown {
		margin: 0;
		font-size: 1.55rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: 0.02em;
		font-variant-numeric: tabular-nums;
	}

	.qr-status-title {
		margin: 0;
		font-size: 0.94rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.qr-countdown-line {
		margin: 0;
		font-size: 0.84rem;
		color: var(--fg);
		display: inline-flex;
		align-items: baseline;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.35rem;
	}

	.qr-countdown-val {
		color: var(--white);
		font-weight: var(--fw-bold);
		font-variant-numeric: tabular-nums;
	}

	.qr-sub-time {
		font-size: 0.76rem;
		color: var(--muted);
	}

	.qr-hint {
		margin: 0;
		max-width: 340px;
		font-size: 0.78rem;
		color: var(--muted);
		line-height: 1.45;
		word-break: keep-all;
	}

	.checked-icon {
		width: 36px;
		height: 36px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--toast-success-bg) 80%, transparent);
		color: var(--toast-success-fg);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 0.15rem;
	}

	.qr-retry-btn {
		margin-top: 0.35rem;
		height: 34px;
		padding: 0 0.9rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white);
		font: inherit;
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.qr-retry-btn:hover {
		background: var(--surface-3);
	}
</style>
