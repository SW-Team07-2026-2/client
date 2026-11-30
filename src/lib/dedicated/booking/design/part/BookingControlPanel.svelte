<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import {
		ChevronLeftIcon,
		ChevronRightIcon,
		RefreshCcwIcon
	} from '#lib/common/design/icon';
	import SegmentedControl, {
		type SegmentedControlItem
	} from '#lib/common/design/SegmentedControl.svelte';
	import SlidingNumber from '#lib/common/design/SlidingNumber.svelte';
	import SpringDropdown, { type SpringDropdownOption } from '#lib/common/design/SpringDropdown.svelte';
	import type { FluidSetting } from '#lib/common/type/fluid';
	import {
		formatBookingPrice,
		formatBookingSessionDate,
		formatSelectedSeatLabel
	} from '../../logic/bookingPage.svelte';
	import type {
		BookingConcertMeta,
		SelectedSeatItem
	} from '../../logic/types';

	export interface BookingFloorOption {
		id: number;
		name: string;
	}

	interface Props {
		mode?: 'seats' | 'payment';
		concert: BookingConcertMeta | null;
		selectedSessionId: number | null;
		floors: readonly BookingFloorOption[];
		isLoadingSeats: boolean;
		activeFloorId: string;
		selectedSeats: readonly SelectedSeatItem[];
		maxSeats: number;
		totalPrice: number;
		isCreatingBooking: boolean;
		canSubmitSeats: boolean;
		isRequestingPayment?: boolean;
		canSubmitPayment?: boolean;
		isExpanded?: boolean;
		primaryBtnSetting: FluidSetting;
		disabledBtnSetting: FluidSetting;
		onSelectFloor: (floorId: string) => void;
		onChangeSession: (sessionId: number) => void;
		onRemoveSeat: (seatId: number) => void;
		onRefreshSeats: () => void;
		onCreateBooking: () => void;
		onRequestPayment?: () => void;
		onToggleExpand?: () => void;
	}

	let {
		mode = 'seats',
		concert,
		selectedSessionId,
		floors,
		isLoadingSeats,
		activeFloorId,
		selectedSeats,
		maxSeats,
		totalPrice,
		isCreatingBooking,
		canSubmitSeats,
		isRequestingPayment = false,
		canSubmitPayment = false,
		isExpanded = false,
		primaryBtnSetting,
		disabledBtnSetting,
		onSelectFloor,
		onChangeSession,
		onRemoveSeat,
		onRefreshSeats,
		onCreateBooking,
		onRequestPayment,
		onToggleExpand
	}: Props = $props();

	const activeFloorName = $derived.by(() => {
		if (floors.length === 0) return '';
		return (floors.find((f) => String(f.id) === activeFloorId) ?? floors[0])?.name ?? '';
	});

	const floorSegItems = $derived<SegmentedControlItem[]>(
		floors.map((f) => ({
			id: String(f.id),
			label: f.name
		}))
	);

	const sessionOptions = $derived<SpringDropdownOption[]>(
		(concert?.sessions ?? []).map((sess, idx) => ({
			value: sess.id,
			label: `${idx + 1}회차 · ${formatBookingSessionDate(sess.startsAt)}`,
			subLabel: sess.isBooked ? '이미 예매함' : sess.isClosed ? '마감' : undefined,
			soldOut: sess.isClosed,
			disabled: sess.isClosed || Boolean(sess.isBooked)
		}))
	);

	let refreshIconRef = $state<RefreshCcwIcon | null>(null);
	let isRefreshHovered = $state(false);
	let isRefreshBouncing = $state(false);
	let refreshBounceTimer: ReturnType<typeof setTimeout> | null = null;

	function handleRefreshClick() {
		refreshIconRef?.rotate();
		isRefreshBouncing = false;
		requestAnimationFrame(() => {
			isRefreshBouncing = true;
		});
		if (refreshBounceTimer) clearTimeout(refreshBounceTimer);
		refreshBounceTimer = setTimeout(() => {
			isRefreshBouncing = false;
			refreshBounceTimer = null;
		}, 420);
		onRefreshSeats();
	}

	let pickedListEl = $state<HTMLUListElement | null>(null);
	let canScrollLeft = $state(false);
	let canScrollRight = $state(false);

	function updateScrollButtons() {
		if (!pickedListEl) {
			canScrollLeft = false;
			canScrollRight = false;
			return;
		}
		const { scrollLeft, scrollWidth, clientWidth } = pickedListEl;
		canScrollLeft = scrollLeft > 2;
		canScrollRight = scrollLeft + clientWidth < scrollWidth - 2;
	}

	function scrollPickedBy(dir: -1 | 1) {
		if (!pickedListEl) return;
		const step = Math.max(140, pickedListEl.clientWidth * 0.65);
		pickedListEl.scrollBy({ left: dir * step, behavior: 'smooth' });
	}

	$effect(() => {
		void selectedSeats.length;
		void isExpanded;
		untrack(() => {
			requestAnimationFrame(updateScrollButtons);
		});
	});

	let listRo: ResizeObserver | null = null;
	onMount(() => {
		if (pickedListEl) {
			listRo = new ResizeObserver(updateScrollButtons);
			listRo.observe(pickedListEl);
			updateScrollButtons();
		}
	});
	onDestroy(() => {
		listRo?.disconnect();
		if (refreshBounceTimer) clearTimeout(refreshBounceTimer);
	});
	const isPrimaryEnabled = $derived(mode === 'payment' ? canSubmitPayment : canSubmitSeats);
</script>

<!-- 좌석 선택 · 결제 통합 컨트롤 패널 (큰 화면: 우측 전체 높이 / 작은 화면: 하단 고정 높이) -->
<aside
	class="seat-control-panel"
	class:is-expanded={isExpanded}
	class:is-payment={mode === 'payment'}
	aria-label={mode === 'payment' ? '예매 결제 요약' : '좌석 옵션 및 결제'}
>
	<!-- 상단 컨트롤: 좌석 모드(층 · 새로고침 · 회차) / 결제 모드(좁은 화면 선점 좌석 요약 + 펼침 토글) -->
	<div class="control-options" class:is-payment-only-narrow={mode === 'payment'}>
		<div class="floor-toolbar">
			{#if mode === 'seats'}
				{#if floorSegItems.length > 1}
					<SegmentedControl
						items={floorSegItems}
						value={activeFloorId}
						onChange={onSelectFloor}
						ariaLabel="층 선택"
					/>
				{:else if activeFloorName}
					<span class="floor-single-label">{activeFloorName}</span>
				{/if}
			{:else}
				<span class="floor-single-label">선점한 좌석 {selectedSeats.length}매</span>
			{/if}

			<div class="floor-toolbar-actions">
				<button
					type="button"
					class="expand-picked-btn"
					class:is-expanded={isExpanded}
					aria-expanded={isExpanded}
					aria-label={isExpanded ? '선택한 좌석 접기' : '선택한 좌석 한눈에 보기'}
					title={isExpanded ? '선택한 좌석 접기' : '선택한 좌석 한눈에 보기'}
					onclick={() => onToggleExpand?.()}
				>
					<svg
						class="expand-chevron-icon"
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
						<path d="m18 15-6-6-6 6" />
					</svg>
				</button>

				{#if mode === 'seats'}
					<button
						type="button"
						class="refresh-seats-btn"
						class:is-bouncing={isRefreshBouncing}
						disabled={isLoadingSeats}
						aria-label="좌석 새로고침"
						title="좌석 새로고침"
						onmouseenter={() => (isRefreshHovered = true)}
						onmouseleave={() => (isRefreshHovered = false)}
						onclick={handleRefreshClick}
					>
						<RefreshCcwIcon
							bind:this={refreshIconRef}
							size={15}
							hovered={isRefreshHovered || isLoadingSeats}
						/>
					</button>
				{/if}
			</div>
		</div>

		{#if mode === 'seats' && sessionOptions.length > 1}
			<div class="session-dropdown-wrap">
				<SpringDropdown
					options={sessionOptions}
					value={selectedSessionId}
					label="회차 선택"
					placeholder="회차를 선택해 주세요"
					onSelect={(val) => onChangeSession(Number(val))}
				/>
			</div>
		{/if}
	</div>

	<!-- 중단: 선택 좌석 목록 (큰 화면: 세로 리스트 / 작은 화면: 가로 레일 + PC 좌우 버튼) -->
	<div class="picked-section">
		<div class="summary-head">
			<h2 class="summary-heading">{mode === 'payment' ? '선점한 좌석' : '선택한 좌석'}</h2>
			<span class="summary-quota">{selectedSeats.length} / {maxSeats}매</span>
		</div>

		{#if selectedSeats.length === 0}
			<p class="summary-empty">원하는 좌석을 선택해 주세요.</p>
		{:else}
			<div class="picked-rail-shell">
				{#if canScrollLeft && !isExpanded}
					<button
						type="button"
						class="rail-nav-btn is-left"
						aria-label="이전 선택 좌석 보기"
						onclick={() => scrollPickedBy(-1)}
					>
						<ChevronLeftIcon size={15} />
					</button>
				{/if}

				<ul
					bind:this={pickedListEl}
					class="picked-list"
					class:can-scroll-left={canScrollLeft && !isExpanded}
					class:can-scroll-right={canScrollRight && !isExpanded}
					onscroll={updateScrollButtons}
				>
					{#each selectedSeats as seat (seat.id)}
						<li class="picked-item">
							<span class="picked-label">{formatSelectedSeatLabel(seat)}</span>
							<span class="picked-right">
								<span class="picked-price">{formatBookingPrice(seat.price)}</span>
								{#if mode === 'seats'}
									<button
										type="button"
										class="picked-remove-btn"
										aria-label="{formatSelectedSeatLabel(seat)} 선택 해제"
										onclick={() => onRemoveSeat(seat.id)}
									>
										×
									</button>
								{/if}
							</span>
						</li>
					{/each}
				</ul>

				{#if canScrollRight && !isExpanded}
					<button
						type="button"
						class="rail-nav-btn is-right"
						aria-label="다음 선택 좌석 보기"
						onclick={() => scrollPickedBy(1)}
					>
						<ChevronRightIcon size={15} />
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<!-- 하단: 총 결제 금액(큰 화면 전용) + 통합 진행/결제 버튼 -->
	<div class="control-footer">
		{#if mode === 'payment'}
			<p class="policy-caption">
				취소 · 환불은 예매한 회차 시작 24시간 전까지 가능합니다.
			</p>
		{/if}

		<div class="summary-total-row">
			<span>{mode === 'payment' ? '최종 결제 금액' : '총 결제 금액'}</span>
			<strong class="summary-total-val">
				<SlidingNumber value={totalPrice} suffix="원" />
			</strong>
		</div>

		<FdButton
			type="button"
			fullWidth
			setting={isPrimaryEnabled ? primaryBtnSetting : disabledBtnSetting}
			disabled={!isPrimaryEnabled}
			class="booking-primary-fd-btn"
			onclick={() => (mode === 'payment' ? onRequestPayment?.() : onCreateBooking())}
		>
			{#if mode === 'payment'}
				{#if isRequestingPayment}
					결제창 여는 중...
				{:else}
					<SlidingNumber value={totalPrice} suffix="원" inheritSuffixStyle /> 결제하기
				{/if}
			{:else if isCreatingBooking}
				좌석 선점 중...
			{:else}
				<span class="cta-wide-text">좌석 선택 완료 · 결제하기</span>
				<span class="cta-narrow-text">
					{#if selectedSeats.length > 0}
						<SlidingNumber value={totalPrice} suffix="원" inheritSuffixStyle /> 결제하기
					{:else}
						좌석을 선택해 주세요
					{/if}
				</span>
			{/if}
		</FdButton>
	</div>
</aside>

<style>
	.seat-control-panel {
		height: 100%;
		min-height: 0;
		padding: 1.15rem;
		border-radius: 18px 0 0 18px;
		background: var(--surface-dim);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 0.95rem;
	}

	.control-options {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		flex-shrink: 0;
	}

	.control-options.is-payment-only-narrow {
		display: none;
	}

	.seat-control-panel.is-payment .picked-section {
		padding-top: 0;
		border-top: none;
	}

	.policy-caption {
		margin: 0;
		font-size: 0.74rem;
		line-height: 1.45;
		color: var(--muted);
	}

	.session-dropdown-wrap {
		width: 100%;
	}

	.session-dropdown-wrap :global(.dd-trig) {
		background: var(--surface-1);
	}

	.session-dropdown-wrap :global(.dd-menu) {
		background: color-mix(in srgb, var(--surface-1) 94%, var(--bg));
	}

	.floor-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.floor-single-label {
		font-size: 0.88rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.floor-toolbar-actions {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		flex-shrink: 0;
	}

	.expand-picked-btn {
		display: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border: var(--thin-border);
		border-radius: 9px;
		background: transparent;
		color: var(--white-2);
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.expand-picked-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}

	.expand-chevron-icon {
		display: block;
		transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.expand-picked-btn.is-expanded .expand-chevron-icon {
		transform: rotate(180deg);
	}

	.refresh-seats-btn {
		width: 32px;
		height: 32px;
		padding: 0;
		border: var(--thin-border);
		border-radius: 9px;
		background: transparent;
		color: var(--white-2);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.refresh-seats-btn:hover:not(:disabled) {
		background: var(--surface-2);
		color: var(--white);
	}

	.refresh-seats-btn:active:not(:disabled) {
		transform: scale(0.86);
	}

	.refresh-seats-btn.is-bouncing {
		animation: refresh-elastic-pop 0.42s cubic-bezier(0.22, 1, 0.36, 1);
	}

	@keyframes refresh-elastic-pop {
		0% {
			transform: scale(1);
		}
		28% {
			transform: scale(0.82);
		}
		65% {
			transform: scale(1.1);
		}
		85% {
			transform: scale(0.97);
		}
		100% {
			transform: scale(1);
		}
	}

	.picked-section {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding-top: 0.75rem;
		border-top: var(--thin-border);
	}

	.summary-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-shrink: 0;
	}

	.summary-heading {
		margin: 0;
		font-size: 0.92rem;
		font-weight: var(--fw-bold);
		color: var(--white);
	}

	.summary-quota {
		font-size: 0.78rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.summary-empty {
		margin: 0.25rem 0;
		font-size: 0.82rem;
		color: var(--muted);
	}

	.picked-rail-shell {
		position: relative;
		flex: 1;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.picked-list {
		list-style: none;
		margin: 0;
		padding: 0;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.rail-nav-btn {
		display: none;
	}

	.picked-item {
		padding: 0.5rem 0.65rem;
		border-radius: 10px;
		background: var(--surface-1);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.8rem;
		flex-shrink: 0;
	}

	.picked-label {
		color: var(--white-2);
		white-space: nowrap;
	}

	.picked-right {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}

	.picked-price {
		color: var(--white);
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.picked-remove-btn {
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font-size: 1rem;
		line-height: 1;
		cursor: pointer;
	}

	.picked-remove-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}

	.control-footer {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding-top: 0.75rem;
		border-top: var(--thin-border);
	}

	.summary-total-row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-size: 0.84rem;
		color: var(--muted);
	}

	.summary-total-val {
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.seat-control-panel :global(.fd-btn.booking-primary-fd-btn) {
		height: 44px;
		font-size: 0.9rem;
		font-weight: var(--fw-bold);
	}

	.cta-narrow-text {
		display: none;
	}

	/* 좁은 화면(<= 820px): 회차 변경 숨김 + 가로 정렬 좌석 레일(경계 페이드) + 펼침 토글 + 금액 통합 결제 버튼 */
	@container booking-flow (max-width: 820px) {
		.seat-control-panel {
			height: 100%;
			padding: 0.7rem 0.95rem max(0.75rem, env(safe-area-inset-bottom, 0px));
			border-radius: 18px 18px 0 0;
			gap: 0.45rem;
		}

		.expand-picked-btn {
			display: inline-flex;
		}

		.control-options.is-payment-only-narrow {
			display: flex;
		}

		.seat-control-panel.is-payment .picked-section {
			padding-top: 0.4rem;
			border-top: var(--thin-border);
		}

		.policy-caption {
			display: none;
		}

		.session-dropdown-wrap {
			display: none;
		}

		.picked-section {
			padding-top: 0.4rem;
			justify-content: center;
		}

		.summary-head {
			display: none;
		}

		.seat-control-panel.is-expanded .summary-head {
			display: flex;
		}

		.summary-empty {
			margin: 0;
			text-align: center;
			line-height: 34px;
		}

		.picked-rail-shell {
			flex-direction: row;
			align-items: center;
			flex: 0 0 auto;
			height: 34px;
		}

		.seat-control-panel.is-expanded .picked-rail-shell {
			flex-direction: column;
			align-items: stretch;
			flex: 1;
			min-height: 0;
			height: auto;
		}

		.picked-list {
			flex-direction: row;
			align-items: center;
			overflow-y: hidden;
			overflow-x: auto;
			scrollbar-width: none;
			-webkit-overflow-scrolling: touch;
			gap: 0.45rem;
		}

		.picked-list.can-scroll-right:not(.can-scroll-left) {
			-webkit-mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 24px), transparent 100%);
			mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 24px), transparent 100%);
		}

		.picked-list.can-scroll-left:not(.can-scroll-right) {
			-webkit-mask-image: linear-gradient(to right, transparent 0%, #000 24px, #000 100%);
			mask-image: linear-gradient(to right, transparent 0%, #000 24px, #000 100%);
		}

		.picked-list.can-scroll-left.can-scroll-right {
			-webkit-mask-image: linear-gradient(
				to right,
				transparent 0%,
				#000 24px,
				#000 calc(100% - 24px),
				transparent 100%
			);
			mask-image: linear-gradient(
				to right,
				transparent 0%,
				#000 24px,
				#000 calc(100% - 24px),
				transparent 100%
			);
		}

		.seat-control-panel.is-expanded .picked-list {
			flex-direction: column;
			align-items: stretch;
			overflow-x: hidden;
			overflow-y: auto;
			max-height: min(38dvh, 240px);
			gap: 0.4rem;
			-webkit-mask-image: none;
			mask-image: none;
		}

		.picked-list::-webkit-scrollbar {
			display: none;
		}

		.picked-item {
			padding: 0.34rem 0.58rem;
			gap: 0.4rem;
			font-size: 0.76rem;
		}

		.seat-control-panel.is-expanded .picked-item {
			padding: 0.48rem 0.65rem;
			font-size: 0.8rem;
		}

		.control-footer {
			margin-top: auto;
			padding-top: 0.15rem;
			border-top: none;
			gap: 0;
		}

		.summary-total-row,
		.cta-wide-text {
			display: none;
		}

		.cta-narrow-text {
			display: inline;
		}
	}

	/* PC(hover 가능 포인터)에서 좁은 창일 때만 가로 좌석 레일 좌우 이동 버튼 표시 */
	@media (hover: hover) and (pointer: fine) {
		@container booking-flow (max-width: 820px) {
			.rail-nav-btn {
				position: absolute;
				top: 50%;
				transform: translateY(-50%);
				z-index: 3;
				width: 26px;
				height: 26px;
				padding: 0;
				border: var(--thin-border);
				border-radius: 999px;
				background: color-mix(in srgb, var(--surface-2) 92%, transparent);
				color: var(--white);
				display: inline-flex;
				align-items: center;
				justify-content: center;
				cursor: pointer;
			}

			.rail-nav-btn.is-left {
				left: 0;
			}

			.rail-nav-btn.is-right {
				right: 0;
			}
		}
	}
</style>
