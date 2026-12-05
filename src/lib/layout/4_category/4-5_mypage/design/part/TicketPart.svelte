<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import { QrCodeIcon, SquareArrowOutUpRightIcon, TicketIcon } from '#lib/common/design/icon';
	import { Tabs, TabsContent, TabsContents, TabsList, TabsTrigger } from '#lib/common/design/tabs';
	import { FluidSetting } from '#lib/common/type/fluid';
	import {
		canCancelBooking,
		formatCountdown,
		formatKstDateTime,
		formatKstSessionDateTime,
		formatKstTime,
		formatSeatLabel,
		formatTicketPrice,
		getBookingStatusMeta,
		getEntryStatusBadge,
		parseIsoMsCached,
		type BookingDetailDto,
		type BookingSummaryDto,
		type TicketFilterKey,
		type TicketFilterTab
	} from '../../logic/ticketPart.svelte';

	interface Props {
		mobile: boolean;
		bookings: readonly BookingSummaryDto[];
		totalCount: number;
		filterTabs: readonly TicketFilterTab[];
		activeFilter: TicketFilterKey;
		detailsById: Record<number, BookingDetailDto>;
		loadingDetailIds: Record<number, boolean>;
		expandedBookingId: number | null;
		highlightedBookingId?: number | null;
		serverNowMs: number;
		isLoading: boolean;
		isLoadingMore: boolean;
		hasNext: boolean;
		cancellingBookingId: number | null;
		errorMessage: string | null;
		onSelectFilter: (filter: TicketFilterKey) => void;
		onToggleExpand: (bookingId: number) => void;
		onOpenEntryQr: (booking: BookingSummaryDto) => void;
		onCancelBooking: (booking: BookingSummaryDto) => void;
		onOpenConcert: (concertId: number) => void;
		onPrefetchConcert?: (concertId: number) => void;
		onLoadMore: () => void;
		onRetry: () => void;
		onBrowseConcerts: () => void;
	}

	let {
		mobile,
		bookings,
		totalCount,
		filterTabs,
		activeFilter,
		detailsById,
		loadingDetailIds,
		expandedBookingId,
		highlightedBookingId = null,
		serverNowMs,
		isLoading,
		isLoadingMore,
		hasNext,
		cancellingBookingId,
		errorMessage,
		onSelectFilter,
		onToggleExpand,
		onOpenEntryQr,
		onCancelBooking,
		onOpenConcert,
		onPrefetchConcert,
		onLoadMore,
		onRetry,
		onBrowseConcerts
	}: Props = $props();

	const SKELETON_INDICES = [0, 1, 2];

	const ACTION_BTN_SETTING = new FluidSetting({
		radius: 12,
		inset: 4,
		reach: 18,
		bulge: 2.4,
		bulgeWidth: 14,
		layers: 2,
		layerGap: 1.5,
		waveAmp: 1.3,
		waveLength: 42,
		spin: 1.1,
		pauseWhenIdle: true,
		color: 'var(--surface-2)',
		hoverColor: 'var(--surface-3)',
		pressColor: 'var(--surface-4)',
		waveColor: 'var(--surface-3)',
		hoverWaveColor: 'var(--surface-4)',
		textColor: 'var(--white)',
		borderWidth: 0
	});

	function getBookingsForTab(key: TicketFilterKey): readonly BookingSummaryDto[] {
		if (key === 'ALL') return bookings;
		if (key === 'CANCELLED') {
			return bookings.filter((b) => b.status === 'CANCELLED' || b.status === 'EXPIRED');
		}
		return bookings.filter((b) => b.status === key);
	}

	function getRemainingMs(iso?: string | null): number {
		if (!iso) return 0;
		const target = parseIsoMsCached(iso);
		if (Number.isNaN(target)) return 0;
		return Math.max(0, target - serverNowMs);
	}

	let hoveredQrBookingId = $state<number | null>(null);
	let rootEl = $state<HTMLDivElement | null>(null);
	let closingBookingId = $state<number | null>(null);
	let prevExpandedBookingId: number | null = null;
	let closeBookingTimer: ReturnType<typeof setTimeout> | null = null;

	$effect(() => {
		const next = expandedBookingId;
		const prev = prevExpandedBookingId;
		prevExpandedBookingId = next;
		if (prev !== null && prev !== next) {
			if (closeBookingTimer !== null) clearTimeout(closeBookingTimer);
			closingBookingId = prev;
			closeBookingTimer = setTimeout(() => {
				closeBookingTimer = null;
				if (closingBookingId === prev) closingBookingId = null;
			}, 320);
		}
	});

	onDestroy(() => {
		if (closeBookingTimer !== null) clearTimeout(closeBookingTimer);
	});

	$effect(() => {
		const targetId = highlightedBookingId;
		if (targetId == null || !rootEl) return;
		const container = rootEl;
		const isMb = mobile;
		let cancelled = false;
		let rafId = 0;

		const scrollWhenReady = (startedAt: number) => {
			if (cancelled) return;
			// 모바일 3-패널(MbShellStage) 슬라이드 전환 중(.is-locked)에는 window 스크롤이 잠겨 있으므로 해제 후 스크롤
			const stageLocked = Boolean(container.closest('.mb-shell-stage.is-locked'));
			if (stageLocked && performance.now() - startedAt < 700) {
				rafId = requestAnimationFrame(() => scrollWhenReady(startedAt));
				return;
			}
			// 잠금 해제 직후 lockedScrollY 복원 프레임을 1프레임 넘긴 뒤 정확히 window 스크롤
			rafId = requestAnimationFrame(() => {
				if (cancelled) return;
				const candidates = container.querySelectorAll<HTMLElement>(
					`[data-booking-id="${targetId}"]`
				);
				const el =
					Array.from(candidates).find((node) => node.getClientRects().length > 0) ??
					candidates[0];
				if (!el) return;
				const rect = el.getBoundingClientRect();
				const topOffset = isMb ? 76 : 96;
				const targetY = Math.max(0, window.scrollY + rect.top - topOffset);
				window.scrollTo({ top: targetY, behavior: 'smooth' });
			});
		};

		void tick().then(() => {
			if (cancelled) return;
			rafId = requestAnimationFrame(() => scrollWhenReady(performance.now()));
		});

		return () => {
			cancelled = true;
			if (rafId) cancelAnimationFrame(rafId);
		};
	});
</script>

<!-- 마이페이지 > 공연 예매 내역 파트 (v3 입장 QR · 회차 · 서버 시각 기준, 순수 렌더링) -->
<div class="ticket-part" class:is-mobile={mobile} data-part="ticket" bind:this={rootEl}>
	{#if isLoading && totalCount === 0}
		<div class="skeleton-list" aria-busy="true" aria-label="공연 예매 내역 불러오는 중">
			{#each SKELETON_INDICES as idx (idx)}
				<div class="ticket-skeleton-card">
					<div class="skel-row-top">
						<span class="skel-pill skel-w-sm"></span>
						<span class="skel-pill skel-w-xs"></span>
					</div>
					<div class="skel-lines">
						<span class="skel-line skel-w-lg"></span>
						<span class="skel-line skel-w-md"></span>
					</div>
				</div>
			{/each}
		</div>
	{:else if errorMessage && totalCount === 0}
		<div class="state-box" role="alert">
			<p class="state-title">{errorMessage}</p>
			<div class="state-action">
				<FdButton
					type="button"
					setting={ACTION_BTN_SETTING}
					class="ticket-fd-btn"
					onclick={onRetry}
				>
					다시 시도
				</FdButton>
			</div>
		</div>
	{:else if totalCount === 0}
		<div class="state-box">
			<span class="empty-icon" aria-hidden="true">
				<TicketIcon size={28} strokeWidth={1.7} />
			</span>
			<p class="state-title">공연 예매 내역이 없습니다</p>
			<div class="state-action">
				<FdButton
					type="button"
					setting={ACTION_BTN_SETTING}
					class="ticket-fd-btn"
					onclick={onBrowseConcerts}
				>
					공연 둘러보기
				</FdButton>
			</div>
		</div>
	{:else}
		<Tabs
			value={activeFilter}
			onValueChange={(next) => onSelectFilter(next as TicketFilterKey)}
			class="ticket-tabs"
		>
			<TabsList ariaLabel="예매 상태 필터" class="ticket-tabs-list">
				{#each filterTabs as tab (tab.key)}
					<TabsTrigger value={tab.key}>
						<span>{tab.label}</span>
						<span class="filter-count">{tab.count}</span>
					</TabsTrigger>
				{/each}
			</TabsList>

			<TabsContents>
				{#each filterTabs as tab (tab.key)}
					<TabsContent value={tab.key}>
						{@const tabBookings = getBookingsForTab(tab.key)}
						{#if tabBookings.length === 0}
							<div class="state-box is-compact">
								<p class="state-title">해당 상태의 예매 내역이 없습니다</p>
								<button
									type="button"
									class="reset-filter-btn"
									onclick={() => onSelectFilter('ALL')}
								>
									전체 예매 보기
								</button>
							</div>
						{:else}
							<ul class="ticket-list">
								{#each tabBookings as booking (booking.bookingId)}
									{@const statusMeta = getBookingStatusMeta(booking.status)}
									{@const detail = detailsById[booking.bookingId]}
									{@const currentEntryStatus = detail?.entryStatus ?? booking.entryStatus}
									{@const entryBadge = getEntryStatusBadge(currentEntryStatus, booking.status)}
									{@const opensAt = detail?.entryQrOpensAt ?? booking.entryQrOpensAt}
									{@const closesAt = detail?.entryQrClosesAt ?? booking.entryQrClosesAt}
									{@const checkedInAt = detail?.checkedInAt ?? booking.checkedInAt}
									{@const isExpanded = expandedBookingId === booking.bookingId}
									{@const isDetailLoading = Boolean(loadingDetailIds[booking.bookingId])}
									{@const isCancelling = cancellingBookingId === booking.bookingId}
									{@const cancelable = canCancelBooking(booking, serverNowMs)}
									{@const showQrBtn = booking.status === 'CONFIRMED'}
									<li
										class="ticket-card"
										class:is-expanded={isExpanded}
										class:is-highlighted={highlightedBookingId === booking.bookingId}
										data-booking-id={booking.bookingId}
									>
										<!-- 상단 상태 바 -->
										<div class="ticket-card-head">
											<div class="ticket-head-left">
												<span class="status-badge" data-tone={statusMeta.tone}>
													{statusMeta.label}
												</span>
												{#if entryBadge}
													<span class="entry-badge" data-entry-tone={entryBadge.tone}>
														{entryBadge.label}
													</span>
												{/if}
											</div>

											<button
												type="button"
												class="expand-toggle-btn"
												aria-expanded={isExpanded}
												onclick={() => onToggleExpand(booking.bookingId)}
											>
												<span>{isExpanded ? '접기' : '상세 보기'}</span>
												<svg
													class="expand-chevron"
													width="15"
													height="15"
													viewBox="0 0 24 24"
													fill="none"
													stroke="currentColor"
													stroke-width="2"
													stroke-linecap="round"
													stroke-linejoin="round"
													aria-hidden="true"
												>
													<path d="m6 9 6 6 6-6" />
												</svg>
											</button>
										</div>

										<!-- 요약 행 -->
										<div class="ticket-card-summary">
											<button
												type="button"
												class="summary-main-btn"
												onclick={() => onToggleExpand(booking.bookingId)}
											>
												<div class="summary-info">
													<p class="summary-title">{booking.concertTitle}</p>
													<p class="summary-session">
														<span>회차 {formatKstSessionDateTime(booking.startsAt)}</span>
													</p>
													<div class="summary-bottom-row">
														<span class="summary-price">
															{formatTicketPrice(booking.totalPrice)}
														</span>

														{#if currentEntryStatus === 'NOT_OPEN' && opensAt}
															<span class="summary-countdown">
																QR 공개까지 {formatCountdown(getRemainingMs(opensAt))}
															</span>
														{:else if currentEntryStatus === 'AVAILABLE' && closesAt}
															<span class="summary-countdown is-live">
																입장 마감까지 {formatCountdown(getRemainingMs(closesAt))}
															</span>
														{:else if currentEntryStatus === 'CHECKED_IN' && checkedInAt}
															<span class="summary-countdown">
																{formatKstTime(checkedInAt)} 입장 완료
															</span>
														{/if}
													</div>
												</div>
											</button>

											{#if showQrBtn || cancelable}
												<div class="summary-actions">
													{#if showQrBtn}
														<button
															type="button"
															class="ticket-qr-btn"
															aria-label="입장 QR 코드 보기"
															title="입장 QR 코드 보기"
															onpointerenter={(e) => {
																if (e.pointerType !== 'touch') {
																	hoveredQrBookingId = booking.bookingId;
																}
															}}
															onpointerleave={() => {
																if (hoveredQrBookingId === booking.bookingId) {
																	hoveredQrBookingId = null;
																}
															}}
															onclick={() => onOpenEntryQr(booking)}
														>
															<QrCodeIcon
																size={17}
																strokeWidth={1.9}
																hovered={hoveredQrBookingId === booking.bookingId}
															/>
														</button>
													{/if}
													{#if cancelable}
														<button
															type="button"
															class="cancel-ticket-btn"
															disabled={isCancelling}
															onclick={() => onCancelBooking(booking)}
														>
															{#if isCancelling}
																처리 중...
															{:else if booking.status === 'CONFIRMED'}
																예매 취소
															{:else}
																선점 취소
															{/if}
														</button>
													{/if}
												</div>
											{/if}
										</div>

										<!-- 펼침 상세 패널 (펼침 시에만 내부 DOM 마운트) -->
										<div class="ticket-detail-panel" aria-hidden={!isExpanded}>
											<div class="ticket-detail-inner">
												{#if isExpanded || closingBookingId === booking.bookingId}
												<div class="ticket-detail-content">
													{#if isDetailLoading && !detail}
														<p class="detail-loading">티켓 정보를 불러오는 중입니다...</p>
													{:else if detail}
														<!-- 1) 공연 · 좌석 정보 -->
														<div class="detail-block">
																<div class="detail-block-head">
																	<h4 class="detail-block-title">공연 · 좌석 정보</h4>
																	<button
																		type="button"
																		class="concert-link-btn"
																		onpointerenter={(e) => {
																			if (e.pointerType === 'mouse') {
																				onPrefetchConcert?.(detail.concert.id);
																			}
																		}}
																		onpointerdown={() => onPrefetchConcert?.(detail.concert.id)}
																		onclick={() => onOpenConcert(detail.concert.id)}
																	>
																		<span>공연 상세</span>
																		<SquareArrowOutUpRightIcon size={13} />
																	</button>
																</div>

																<dl class="ticket-meta-grid">
																	<div class="meta-pair">
																		<dt>예매 회차</dt>
																		<dd>{formatKstSessionDateTime(detail.concert.startsAt)}</dd>
																	</div>
																	{#if detail.concert.venueName}
																		<div class="meta-pair">
																			<dt>공연장</dt>
																			<dd>{detail.concert.venueName}</dd>
																		</div>
																	{/if}
																	{#if opensAt && closesAt}
																		<div class="meta-pair">
																			<dt>입장 가능 시간</dt>
																			<dd>
																				{formatKstTime(opensAt)} ~ {formatKstTime(closesAt)}
																			</dd>
																		</div>
																	{/if}
																</dl>

																{#if detail.seats && detail.seats.length > 0}
																	<ul class="seat-list">
																		{#each detail.seats as seat (seat.id)}
																			<li class="seat-row">
																				<span class="seat-name">{formatSeatLabel(seat)}</span>
																				<span class="seat-price">
																					{formatTicketPrice(seat.price)}
																				</span>
																			</li>
																		{/each}
																	</ul>
																{/if}
															</div>

															<!-- 3) 예매 · 결제 정보 -->
															<div class="detail-block">
																<h4 class="detail-block-title">예매 정보</h4>
																<dl class="ticket-meta-grid">
																	<div class="meta-pair">
																		<dt>예매번호</dt>
																		<dd class="mono-val">
																			{detail.pgOrderId || `#${detail.bookingId}`}
																		</dd>
																	</div>
																	<div class="meta-pair">
																		<dt>예매일시</dt>
																		<dd>{formatKstDateTime(detail.createdAt)}</dd>
																	</div>
																	<div class="meta-pair">
																		<dt>총 결제 금액</dt>
																		<dd class="strong-val">
																			{formatTicketPrice(detail.totalPrice)}
																		</dd>
																	</div>
																</dl>
																{#if booking.status === 'CONFIRMED' && currentEntryStatus !== 'CHECKED_IN' && currentEntryStatus !== 'CLOSED'}
																	<p class="cancel-policy-note">
																		취소 · 환불은 예매한 회차 시작 24시간 전까지 가능합니다.
																	</p>
																{/if}
															</div>
													{/if}
												</div>
												{/if}
											</div>
										</div>
									</li>
								{/each}
							</ul>
						{/if}
					</TabsContent>
				{/each}
			</TabsContents>
		</Tabs>

		{#if hasNext}
			<div class="load-more-wrap">
				<FdButton
					type="button"
					setting={ACTION_BTN_SETTING}
					class="ticket-fd-btn"
					disabled={isLoadingMore}
					onclick={onLoadMore}
				>
					{isLoadingMore ? '불러오는 중...' : '더 불러오기'}
				</FdButton>
			</div>
		{/if}
	{/if}
</div>

<style>
	.ticket-part {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		width: 100%;
	}

	.ticket-part :global(.ui-tabs.ticket-tabs) {
		gap: 1rem;
	}

	.filter-count {
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
		opacity: 0.7;
	}

	/* ── 스켈레톤 ── */
	.skeleton-list {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.ticket-skeleton-card {
		padding: 1.15rem 1.2rem;
		border-radius: 16px;
		background: var(--surface-dim);
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.skel-row-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.skel-lines {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.skel-pill,
	.skel-line {
		display: block;
		height: 14px;
		border-radius: 7px;
		background: var(--surface-2);
		animation: ticket-skel-pulse 1.4s ease-in-out infinite;
	}

	.skel-w-xs {
		width: 68px;
	}
	.skel-w-sm {
		width: 120px;
	}
	.skel-w-md {
		width: 52%;
	}
	.skel-w-lg {
		width: 76%;
	}

	@keyframes ticket-skel-pulse {
		0%,
		100% {
			opacity: 0.55;
		}
		50% {
			opacity: 0.9;
		}
	}

	/* ── 빈 / 에러 상태 ── */
	.state-box {
		min-height: 260px;
		padding: 3rem 1.25rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.65rem;
	}

	.state-box.is-compact {
		min-height: 180px;
		padding: 2.25rem 1.25rem;
	}

	.empty-icon {
		color: var(--muted);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		margin-bottom: 0.15rem;
	}

	.state-title {
		margin: 0;
		font-size: 0.96rem;
		font-weight: var(--fw-semibold);
		color: var(--white-2);
	}

	.state-action {
		margin-top: 0.55rem;
	}

	.reset-filter-btn {
		margin-top: 0.35rem;
		padding: 0.45rem 0.9rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: transparent;
		color: var(--white-2);
		font: inherit;
		font-size: 0.82rem;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.reset-filter-btn:hover {
		background: var(--surface-1);
		color: var(--white);
	}

	/* ── 예매 카드 리스트 ── */
	.ticket-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
	}

	.ticket-card {
		border-radius: 16px;
		background: var(--surface-dim);
		padding: 1.1rem 1.2rem;
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		box-shadow: inset 0 0 0 1px transparent;
		transition:
			background-color 0.25s ease,
			box-shadow 0.25s ease;
	}

	.ticket-card:not(.is-highlighted):not(.is-expanded) {
		content-visibility: auto;
		contain-intrinsic-size: auto 152px;
	}

	.ticket-card.is-highlighted {
		background: color-mix(in srgb, var(--surface-1) 85%, var(--white) 6%);
		box-shadow:
			inset 0 0 0 1.5px color-mix(in srgb, var(--white) 58%, transparent),
			0 0 0 3px color-mix(in srgb, var(--white) 10%, transparent);
		animation: ticket-focus-pulse 1.6s ease-out 1;
	}

	@keyframes ticket-focus-pulse {
		0% {
			box-shadow:
				inset 0 0 0 1.5px color-mix(in srgb, var(--white) 85%, transparent),
				0 0 0 6px color-mix(in srgb, var(--white) 16%, transparent);
		}
		100% {
			box-shadow:
				inset 0 0 0 1.5px color-mix(in srgb, var(--white) 58%, transparent),
				0 0 0 3px color-mix(in srgb, var(--white) 10%, transparent);
		}
	}

	.ticket-card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-bottom: 0.75rem;
		border-bottom: var(--thin-border);
	}

	.ticket-head-left {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
		min-width: 0;
	}

	.status-badge,
	.entry-badge {
		padding: 0.16rem 0.54rem;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: var(--fw-semibold);
		line-height: 1.35;
	}

	.status-badge[data-tone='confirmed'] {
		background: color-mix(in srgb, var(--white) 14%, transparent);
		color: var(--white);
	}

	.status-badge[data-tone='pending'] {
		background: var(--surface-2);
		color: var(--white-2);
	}

	.status-badge[data-tone='cancelled'] {
		background: color-mix(in srgb, var(--toast-error-bg) 70%, transparent);
		color: var(--toast-error-fg);
	}

	.entry-badge[data-entry-tone='available'] {
		background: var(--white);
		color: var(--bg);
	}

	.entry-badge[data-entry-tone='waiting'] {
		background: var(--surface-2);
		color: var(--white-2);
	}

	.entry-badge[data-entry-tone='checked'] {
		background: color-mix(in srgb, var(--toast-success-bg) 80%, transparent);
		color: var(--toast-success-fg);
	}

	.entry-badge[data-entry-tone='closed'],
	.entry-badge[data-entry-tone='muted'] {
		background: var(--surface-1);
		color: var(--muted);
	}

	.expand-toggle-btn {
		padding: 0.25rem 0.45rem;
		border: none;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.8rem;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		flex-shrink: 0;
		cursor: pointer;
		transition:
			color 0.15s ease,
			background-color 0.15s ease;
	}

	.expand-toggle-btn:hover {
		color: var(--white);
		background: color-mix(in srgb, var(--white) 6%, transparent);
	}

	.expand-chevron {
		transition: transform 0.28s cubic-bezier(0.215, 0.61, 0.355, 1);
	}

	.ticket-card.is-expanded .expand-chevron {
		transform: rotate(180deg);
		color: var(--white);
	}

	/* ── 요약 행 ── */
	.ticket-card-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.9rem;
	}

	.summary-main-btn {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: none;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.summary-info {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
	}

	.summary-title {
		margin: 0;
		font-size: 0.98rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		line-height: 1.35;
		word-break: keep-all;
	}

	.summary-session {
		margin: 0;
		font-size: 0.83rem;
		color: var(--fg);
		font-variant-numeric: tabular-nums;
	}

	.summary-bottom-row {
		margin-top: 0.15rem;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.65rem;
	}

	.summary-price {
		font-size: 0.92rem;
		font-weight: var(--fw-bold);
		color: var(--white-2);
		font-variant-numeric: tabular-nums;
	}

	.summary-countdown {
		font-size: 0.78rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.summary-countdown.is-live {
		color: var(--white);
		font-weight: var(--fw-semibold);
	}

	.summary-actions {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-shrink: 0;
	}

	.ticket-qr-btn {
		width: 34px;
		height: 34px;
		padding: 0;
		border: var(--thin-border);
		border-radius: 10px;
		background: var(--surface-2);
		color: var(--white);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease,
			transform 0.15s ease;
	}

	.ticket-qr-btn:hover {
		background: var(--surface-3);
		border-color: color-mix(in srgb, var(--white) 26%, transparent);
	}

	.ticket-qr-btn:active {
		transform: scale(0.95);
	}

	.cancel-ticket-btn {
		height: 32px;
		padding: 0 0.78rem;
		border: var(--thin-border);
		border-radius: 9px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.78rem;
		font-weight: var(--fw-medium);
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			border-color 0.15s ease,
			color 0.15s ease;
	}

	.cancel-ticket-btn:hover:not(:disabled) {
		background: color-mix(in srgb, var(--toast-error-bg) 70%, transparent);
		border-color: color-mix(in srgb, var(--toast-error-fg) 35%, transparent);
		color: var(--toast-error-fg);
	}

	.cancel-ticket-btn:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	/* ── 펼침 상세 · 입장 QR 패널 ── */
	.ticket-detail-panel {
		display: grid;
		grid-template-rows: 0fr;
		opacity: 0;
		transition:
			grid-template-rows 0.3s cubic-bezier(0.215, 0.61, 0.355, 1),
			opacity 0.24s ease;
	}

	.ticket-card.is-expanded .ticket-detail-panel {
		grid-template-rows: 1fr;
		opacity: 1;
	}

	.ticket-detail-inner {
		overflow: hidden;
		min-height: 0;
	}

	.ticket-detail-content {
		padding-top: 1rem;
		border-top: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 1.2rem;
	}

	.detail-loading {
		margin: 0;
		font-size: 0.83rem;
		color: var(--muted);
	}

	/* ── 상세 정보 블럭 ── */
	.detail-block {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.detail-block-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.detail-block-title {
		margin: 0;
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		color: var(--muted);
	}

	.concert-link-btn {
		padding: 0.2rem 0.45rem;
		border: none;
		border-radius: 7px;
		background: transparent;
		color: var(--white-2);
		font: inherit;
		font-size: 0.78rem;
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.concert-link-btn:hover {
		background: color-mix(in srgb, var(--white) 8%, transparent);
		color: var(--white);
	}

	.ticket-meta-grid {
		margin: 0;
		padding: 0.75rem 0.95rem;
		border-radius: 12px;
		background: var(--surface-1);
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.meta-pair {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
		font-size: 0.82rem;
	}

	.meta-pair dt {
		color: var(--muted);
		flex-shrink: 0;
	}

	.meta-pair dd {
		margin: 0;
		color: var(--fg);
		text-align: right;
		word-break: break-all;
	}

	.meta-pair dd.mono-val {
		font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
		font-size: 0.78rem;
		color: var(--white-2);
	}

	.meta-pair dd.strong-val {
		font-weight: var(--fw-bold);
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.seat-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.seat-row {
		padding: 0.6rem 0.85rem;
		border-radius: 10px;
		background: var(--surface-1);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		font-size: 0.84rem;
	}

	.seat-name {
		color: var(--white-2);
		font-weight: var(--fw-medium);
	}

	.seat-price {
		color: var(--white);
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
	}

	.cancel-policy-note {
		margin: 0.1rem 0 0;
		font-size: 0.76rem;
		color: var(--muted);
	}

	.load-more-wrap {
		display: flex;
		justify-content: center;
		padding-top: 0.35rem;
	}

	.ticket-part :global(.fd-btn.ticket-fd-btn) {
		height: 38px;
		padding: 0 1.25rem;
		font-size: 0.85rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.ticket-part.is-mobile .ticket-card {
		padding: 1rem;
	}

	.ticket-part.is-mobile .ticket-card-summary {
		flex-direction: column;
		align-items: stretch;
		gap: 0.75rem;
	}

	.ticket-part.is-mobile .summary-actions {
		justify-content: flex-end;
	}

	@media (prefers-reduced-motion: reduce) {
		.expand-chevron,
		.ticket-detail-panel {
			transition: none;
		}
		.ticket-card.is-highlighted {
			animation: none;
		}
	}
</style>
