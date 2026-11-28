<script lang="ts">
	import { ArrowLeftIcon, CheckIcon, RefreshCcwIcon } from '#lib/common/design/icon';
	import {
		formatQrCountdown,
		type QrDialogState
	} from '#lib/common/logic/qrDialog.svelte';
	import QrCanvas from './QrCanvas.svelte';

	interface Props {
		entry: QrDialogState;
		qrValid: boolean;
		getRemainingMs: (iso?: string | null) => number;
		onClose: () => void;
		onRetry: () => void;
	}

	let { entry, qrValid, getRemainingMs, onClose, onRetry }: Props = $props();

	let backHovered = $state(false);

	function handleWindowKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}

	function formatKstTime(iso?: string | null): string {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
		return `${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')}`;
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<!-- 공용 풀스크린 글래스 입장 QR 다이얼로그 (--glass-bg + --glass-filter-2 · 좌상단 이전 · 중앙 공연명 · 중앙 QR 스쿼클 + 하단 좌석 지표, 순수 렌더링) -->
<div
	class="indig-qr-dialog-portal"
	data-phase={entry.phase}
	role="dialog"
	aria-modal="true"
	aria-label="{entry.concertTitle} 입장 QR 코드"
>
	<!-- 배경 글래스 오버레이 -->
	<div
		class="indig-qr-dialog-overlay"
		data-phase={entry.phase}
		role="presentation"
		onclick={onClose}
	></div>

	<!-- 최상단 바: 좌측 화살표 이전 버튼 · 중앙 공연명 -->
	<header class="qr-top-bar" data-phase={entry.phase}>
		<button
			type="button"
			class="qr-back-btn"
			aria-label="이전으로 돌아가기"
			onpointerenter={(e) => {
				if (e.pointerType !== 'touch') backHovered = true;
			}}
			onpointerleave={() => {
				backHovered = false;
			}}
			onclick={onClose}
		>
			<ArrowLeftIcon size={22} strokeWidth={2} hovered={backHovered} />
		</button>

		<h2 class="qr-top-title">{entry.concertTitle}</h2>

		<span class="qr-top-spacer" aria-hidden="true"></span>
	</header>

	<!-- 화면 정중앙: QR 스쿼클 + 하단 좌석/회차 정보 -->
	<main class="qr-center-stage" data-phase={entry.phase}>
		{#if entry.isLoadingDetail && !entry.entryStatus}
			<div class="qr-placeholder-squircle">
				<span class="qr-spinner" aria-hidden="true"></span>
				<p class="qr-state-title">입장 정보를 불러오는 중입니다...</p>
			</div>
		{:else if entry.entryStatus === 'AVAILABLE'}
			{#if qrValid && entry.qrToken}
				<div class="qr-white-squircle">
					<QrCanvas token={entry.qrToken} size={228} />
				</div>
			{:else if entry.qrLoading}
				<div class="qr-placeholder-squircle">
					<span class="qr-spinner" aria-hidden="true"></span>
					<p class="qr-state-title">입장 QR을 발급하는 중입니다...</p>
				</div>
			{:else}
				<div class="qr-placeholder-squircle">
					<p class="qr-state-title">{entry.qrError || 'QR 유효 시간이 만료되었습니다.'}</p>
					<button type="button" class="qr-retry-btn" onclick={onRetry}>
						<RefreshCcwIcon size={14} />
						<span>다시 시도</span>
					</button>
				</div>
			{/if}
		{:else if entry.entryStatus === 'NOT_OPEN'}
			<div class="qr-placeholder-squircle">
				<span class="qr-state-eyebrow">입장 QR 공개까지</span>
				<p class="qr-big-countdown">
					{entry.entryOpensAt ? formatQrCountdown(getRemainingMs(entry.entryOpensAt)) : '-'}
				</p>
				<p class="qr-state-desc">
					입장 QR 코드는 공연 시작 60분 전
					{#if entry.entryOpensAt}
						({formatKstTime(entry.entryOpensAt)})
					{/if}
					부터 자동으로 활성화됩니다.
				</p>
			</div>
		{:else if entry.entryStatus === 'CHECKED_IN'}
			<div class="qr-placeholder-squircle">
				<span class="qr-checked-badge" aria-hidden="true">
					<CheckIcon size={22} />
				</span>
				<p class="qr-state-title">입장이 완료되었습니다</p>
				<p class="qr-state-desc">즐거운 공연 관람 되세요!</p>
			</div>
		{:else if entry.entryStatus === 'CLOSED'}
			<div class="qr-placeholder-squircle">
				<p class="qr-state-title">입장이 마감되었습니다</p>
				<p class="qr-state-desc">입장 가능 시간이 지나 QR 코드가 종료되었습니다.</p>
			</div>
		{:else}
			<div class="qr-placeholder-squircle">
				<p class="qr-state-title">{entry.qrError || '입장 QR을 표시할 수 없습니다.'}</p>
				<button type="button" class="qr-retry-btn" onclick={onRetry}>
					<RefreshCcwIcon size={14} />
					<span>다시 시도</span>
				</button>
			</div>
		{/if}

		<!-- QR 바로 아래: 좌석 지표 컬럼 (Row / Seat / Section) -->
		{#if entry.seatMetrics.length > 0}
			<dl class="qr-metrics-row" aria-label="좌석 정보">
				{#each entry.seatMetrics as metric (metric.label)}
					<div class="qr-metric-col">
						<dt class="qr-metric-label">{metric.label}</dt>
						<dd class="qr-metric-value">{metric.value}</dd>
					</div>
				{/each}
			</dl>
		{:else if entry.seatSummary}
			<p class="qr-seat-fallback">{entry.seatSummary}</p>
		{/if}

		<!-- 보조 정보: 회차 일시 · 공연장 · 마감 카운트다운 -->
		<div class="qr-sub-meta">
			{#if entry.sessionLabel || entry.venueName}
				<p class="qr-sub-line">
					{#if entry.sessionLabel}<span>{entry.sessionLabel}</span>{/if}
					{#if entry.sessionLabel && entry.venueName}<span class="dot" aria-hidden="true">·</span>{/if}
					{#if entry.venueName}<span>{entry.venueName}</span>{/if}
				</p>
			{/if}

			{#if entry.entryStatus === 'AVAILABLE' && qrValid && entry.qrToken}
				<p class="qr-live-caption">
					{#if entry.entryClosesAt}
						입장 마감까지 <strong>{formatQrCountdown(getRemainingMs(entry.entryClosesAt))}</strong>
						<span class="dot" aria-hidden="true">·</span>
					{/if}
					{entry.qrError
						? '네트워크가 불안정합니다. 만료 전까지 사용 가능합니다.'
						: 'QR 코드가 자동으로 갱신됩니다'}
				</p>
			{/if}
		</div>
	</main>
</div>

<style>
	.indig-qr-dialog-portal {
		position: fixed;
		inset: 0;
		z-index: 125;
		display: flex;
		flex-direction: column;
		color: var(--white);
		pointer-events: auto;
	}

	.indig-qr-dialog-portal[data-phase='exiting'] {
		pointer-events: none;
	}

	.indig-qr-dialog-overlay {
		position: fixed;
		inset: 0;
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter-2);
		backdrop-filter: var(--glass-filter-2);
		opacity: 0;
		transition: opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.indig-qr-dialog-overlay[data-phase='open'] {
		opacity: 1;
	}

	/* ── 최상단 바 (좌측 화살표 + 중앙 공연명) ── */
	.qr-top-bar {
		position: relative;
		z-index: 2;
		flex-shrink: 0;
		height: 64px;
		padding: 0 1rem;
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) 44px;
		align-items: center;
		gap: 0.5rem;
		opacity: 0;
		transform: translate3d(0, -10px, 0);
		transition:
			opacity 0.24s ease,
			transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.qr-top-bar[data-phase='open'] {
		opacity: 1;
		transform: translate3d(0, 0, 0);
	}

	.qr-back-btn {
		width: 40px;
		height: 40px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--white-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.qr-back-btn:hover {
		background: color-mix(in srgb, var(--white) 10%, transparent);
		color: var(--white);
	}

	.qr-top-title {
		margin: 0;
		text-align: center;
		font-size: 1.02rem;
		font-weight: var(--fw-bold);
		letter-spacing: -0.02em;
		color: var(--white);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.qr-top-spacer {
		width: 40px;
		height: 40px;
	}

	/* ── 화면 중앙 QR + 하단 좌석 정보 ── */
	.qr-center-stage {
		position: relative;
		z-index: 2;
		flex: 1;
		min-height: 0;
		padding: 1rem 1.5rem 3rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1.65rem;
		pointer-events: none;
		opacity: 0;
		transform: perspective(900px) translate3d(0, 18px, 0) scale(0.95);
		will-change: transform, opacity;
		transition:
			transform 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.22s ease;
	}

	.qr-center-stage[data-phase='open'] {
		opacity: 1;
		transform: perspective(900px) translate3d(0, 0, 0) scale(1);
	}

	.qr-center-stage > * {
		pointer-events: auto;
	}

	/* 참고 이미지와 동일한 둥근 화이트 스쿼클 QR 프레임 */
	.qr-white-squircle {
		padding: 18px;
		border-radius: 28px;
		background: var(--white);
		box-shadow: 0 24px 64px color-mix(in srgb, var(--bg) 60%, transparent);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.qr-placeholder-squircle {
		width: 264px;
		min-height: 264px;
		padding: 1.75rem 1.4rem;
		box-sizing: border-box;
		border-radius: 28px;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		border: var(--thin-border);
		box-shadow: 0 24px 64px color-mix(in srgb, var(--bg) 55%, transparent);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.65rem;
	}

	.qr-state-eyebrow {
		font-size: 0.78rem;
		font-weight: var(--fw-medium);
		color: var(--muted);
	}

	.qr-big-countdown {
		margin: 0;
		font-size: 2.15rem;
		font-weight: var(--fw-extrabold);
		letter-spacing: 0.02em;
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.qr-state-title {
		margin: 0;
		font-size: 0.96rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		word-break: keep-all;
	}

	.qr-state-desc {
		margin: 0;
		font-size: 0.8rem;
		line-height: 1.52;
		color: var(--muted);
		word-break: keep-all;
	}

	.qr-checked-badge {
		width: 44px;
		height: 44px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--toast-success-bg) 85%, transparent);
		color: var(--toast-success-fg);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.qr-spinner {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 2px solid color-mix(in srgb, var(--white) 18%, transparent);
		border-top-color: var(--white);
		animation: qr-spin 0.75s linear infinite;
	}

	@keyframes qr-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.qr-retry-btn {
		margin-top: 0.35rem;
		height: 36px;
		padding: 0 1rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white);
		font: inherit;
		font-size: 0.82rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		cursor: pointer;
	}

	.qr-retry-btn:hover {
		background: var(--surface-3);
	}

	/* ── 참고 이미지 스타일 하단 좌석 지표 컬럼 (Row / Seat / Section) ── */
	.qr-metrics-row {
		margin: 0;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.85rem 2.25rem;
	}

	.qr-metric-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.32rem;
		min-width: 48px;
	}

	.qr-metric-label {
		margin: 0;
		font-size: 0.82rem;
		font-weight: var(--fw-medium);
		color: var(--muted);
		letter-spacing: 0.01em;
	}

	.qr-metric-value {
		margin: 0;
		font-size: 1.28rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.01em;
		font-variant-numeric: tabular-nums;
	}

	.qr-seat-fallback {
		margin: 0;
		font-size: 1.05rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		text-align: center;
	}

	.qr-sub-meta {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.35rem;
		text-align: center;
	}

	.qr-sub-line {
		margin: 0;
		font-size: 0.84rem;
		color: var(--white-3);
		display: flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.qr-live-caption {
		margin: 0;
		font-size: 0.76rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.qr-live-caption strong {
		color: var(--white-2);
		font-weight: var(--fw-semibold);
	}

	.dot {
		opacity: 0.5;
	}

	@media (prefers-reduced-motion: reduce) {
		.indig-qr-dialog-overlay,
		.qr-top-bar,
		.qr-center-stage {
			transition: none;
		}
	}
</style>
