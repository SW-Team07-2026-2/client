<script lang="ts">
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import { RefreshCcwIcon } from '#lib/common/design/icon';
	import { Tabs, TabsList, TabsTrigger } from '#lib/common/design/tabs';
	import type { FluidSetting } from '#lib/common/type/fluid';
	import {
		formatBookingPrice,
		formatBookingSessionDate,
		formatSelectedSeatLabel
	} from '../../logic/bookingPage.svelte';
	import type {
		BookingConcertMeta,
		SeatFloorDto,
		SeatMapDto,
		SeatNodeDto,
		SelectedSeatItem
	} from '../../logic/types';

	interface Props {
		mobile: boolean;
		concert: BookingConcertMeta | null;
		selectedSessionId: number | null;
		seatMap: SeatMapDto | null;
		isLoadingSeats: boolean;
		activeFloorId: string;
		selectedSeats: readonly SelectedSeatItem[];
		selectedSeatIds: ReadonlySet<number>;
		maxSeats: number;
		totalPrice: number;
		isCreatingBooking: boolean;
		canSubmitSeats: boolean;
		primaryBtnSetting: FluidSetting;
		disabledBtnSetting: FluidSetting;
		onSelectFloor: (floorId: string) => void;
		onChangeSession: (sessionId: number) => void;
		onToggleSeat: (seat: SelectedSeatItem) => void;
		onRemoveSeat: (seatId: number) => void;
		onRefreshSeats: () => void;
		onCreateBooking: () => void;
	}

	let {
		mobile,
		concert,
		selectedSessionId,
		seatMap,
		isLoadingSeats,
		activeFloorId,
		selectedSeats,
		selectedSeatIds,
		maxSeats,
		totalPrice,
		isCreatingBooking,
		canSubmitSeats,
		primaryBtnSetting,
		disabledBtnSetting,
		onSelectFloor,
		onChangeSession,
		onToggleSeat,
		onRemoveSeat,
		onRefreshSeats,
		onCreateBooking
	}: Props = $props();

	const activeFloor = $derived.by<SeatFloorDto | null>(() => {
		const floors = seatMap?.floors ?? [];
		if (floors.length === 0) return null;
		return floors.find((f) => String(f.id) === activeFloorId) ?? floors[0];
	});

	function groupSeatsByRow(seats: readonly SeatNodeDto[]): Array<{ row: string; seats: SeatNodeDto[] }> {
		const map = new Map<string, SeatNodeDto[]>();
		for (const seat of seats) {
			const rowKey = String(seat.row ?? '').trim() || '-';
			const list = map.get(rowKey);
			if (list) list.push(seat);
			else map.set(rowKey, [seat]);
		}
		return Array.from(map.entries())
			.sort(([a], [b]) => a.localeCompare(b, 'ko', { numeric: true }))
			.map(([row, list]) => ({
				row,
				seats: [...list].sort((a, b) =>
					String(a.number).localeCompare(String(b.number), 'ko', { numeric: true })
				)
			}));
	}
</script>

<!-- 예매 2단계: 좌석 선택 스텝 (순수 렌더링) -->
<div class="seats-layout" class:is-mobile={mobile}>
	<div class="seats-stage-col">
		<!-- 다회차 공연 회차 전환 바 -->
		{#if concert && concert.sessions.length > 1}
			<div class="session-bar" role="radiogroup" aria-label="회차 변경">
				{#each concert.sessions as sess, idx (sess.id)}
					<button
						type="button"
						role="radio"
						class="session-pill"
						class:is-selected={selectedSessionId === sess.id}
						aria-checked={selectedSessionId === sess.id}
						disabled={sess.isClosed}
						onclick={() => onChangeSession(sess.id)}
					>
						<span>{idx + 1}회차</span>
						<span>{formatBookingSessionDate(sess.startsAt)}</span>
						{#if sess.isClosed}
							<span class="closed-tag">마감</span>
						{/if}
					</button>
				{/each}
			</div>
		{/if}

		<!-- 층 탭 & 새로고침 -->
		<div class="seat-toolbar">
			{#if seatMap && seatMap.floors.length > 1}
				<Tabs value={activeFloorId} onValueChange={onSelectFloor}>
					<TabsList ariaLabel="층 선택">
						{#each seatMap.floors as floor (floor.id)}
							<TabsTrigger value={String(floor.id)}>{floor.name}</TabsTrigger>
						{/each}
					</TabsList>
				</Tabs>
			{:else if activeFloor}
				<span class="floor-single-label">{activeFloor.name}</span>
			{/if}

			<div class="toolbar-right">
				{#if seatMap}
					<span class="avail-count">
						잔여 <strong>{seatMap.available}</strong> / {seatMap.total}석
					</span>
				{/if}
				<button
					type="button"
					class="refresh-seats-btn"
					disabled={isLoadingSeats}
					onclick={onRefreshSeats}
				>
					<RefreshCcwIcon size={14} />
					<span>새로고침</span>
				</button>
			</div>
		</div>

		<!-- 범례 -->
		<div class="seat-legend" aria-label="좌석 상태 안내">
			<span class="legend-item">
				<i class="legend-dot is-avail"></i>선택 가능
			</span>
			<span class="legend-item">
				<i class="legend-dot is-selected"></i>선택됨
			</span>
			<span class="legend-item">
				<i class="legend-dot is-taken"></i>예매 불가
			</span>
		</div>

		<!-- 무대 & 좌석 배치 -->
		<div class="seat-map-surface">
			<div class="stage-bar" aria-hidden="true">STAGE</div>

			{#if isLoadingSeats && !seatMap}
				<p class="map-empty">좌석 배치도를 불러오는 중입니다...</p>
			{:else if !activeFloor || activeFloor.sections.length === 0}
				<p class="map-empty">표시할 좌석 정보가 없습니다.</p>
			{:else}
				<div class="sections-grid">
					{#each activeFloor.sections as section (section.id)}
						{@const rows = groupSeatsByRow(section.seats)}
						<div class="section-box">
							<div class="section-box-head">
								<h3 class="section-name">{section.name}구역</h3>
								<span class="section-avail">
									잔여 {section.seats.filter((s) => s.status === 'AVAILABLE').length}석
								</span>
							</div>

							<div class="seat-rows">
								{#each rows as rowGroup (rowGroup.row)}
									<div class="seat-row">
										<span class="row-label">{rowGroup.row}</span>
										<div class="row-seats">
											{#each rowGroup.seats as seat (seat.id)}
												{@const isAvail = seat.status === 'AVAILABLE'}
												{@const isPicked = selectedSeatIds.has(seat.id)}
												<button
													type="button"
													class="seat-btn"
													class:is-available={isAvail}
													class:is-selected={isPicked}
													class:is-taken={!isAvail}
													disabled={!isAvail}
													aria-pressed={isPicked}
													title={`${activeFloor.name} ${section.name}구역 ${seat.row}열 ${seat.number}번 · ${formatBookingPrice(seat.price)}`}
													onclick={() =>
														onToggleSeat({
															id: seat.id,
															floorName: activeFloor.name,
															sectionName: section.name,
															row: seat.row,
															number: seat.number,
															price: seat.price
														})}
												>
													{seat.number}
												</button>
											{/each}
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</div>

	<!-- 우측(PC) / 하단(모바일) 선택 좌석 요약 -->
	<aside class="summary-panel" aria-label="선택한 좌석">
		<div class="summary-head">
			<h2 class="summary-heading">선택한 좌석</h2>
			<span class="summary-quota">{selectedSeats.length} / {maxSeats}매</span>
		</div>

		{#if selectedSeats.length === 0}
			<p class="summary-empty">좌석 배치도에서 원하는 좌석을 선택해 주세요.</p>
		{:else}
			<ul class="picked-list">
				{#each selectedSeats as seat (seat.id)}
					<li class="picked-item">
						<span class="picked-label">{formatSelectedSeatLabel(seat)}</span>
						<span class="picked-right">
							<span class="picked-price">{formatBookingPrice(seat.price)}</span>
							<button
								type="button"
								class="picked-remove-btn"
								aria-label="{formatSelectedSeatLabel(seat)} 선택 해제"
								onclick={() => onRemoveSeat(seat.id)}
							>
								×
							</button>
						</span>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="summary-total-row">
			<span>총 결제 금액</span>
			<strong class="summary-total-val">{formatBookingPrice(totalPrice)}</strong>
		</div>

		<FdButton
			type="button"
			fullWidth
			setting={canSubmitSeats ? primaryBtnSetting : disabledBtnSetting}
			disabled={!canSubmitSeats}
			class="booking-primary-fd-btn"
			onclick={onCreateBooking}
		>
			{#if isCreatingBooking}
				좌석 선점 중...
			{:else}
				좌석 선택 완료 · 결제하기
			{/if}
		</FdButton>
	</aside>
</div>

<style>
	.seats-layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 320px;
		gap: 1.5rem;
		align-items: start;
	}

	.seats-layout.is-mobile {
		grid-template-columns: 1fr;
	}

	.seats-stage-col {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.session-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.session-pill {
		padding: 0.45rem 0.78rem;
		border: var(--thin-border);
		border-radius: 10px;
		background: var(--surface);
		color: var(--fg);
		font: inherit;
		font-size: 0.8rem;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		cursor: pointer;
	}

	.session-pill.is-selected {
		background: var(--white);
		border-color: var(--white);
		color: var(--bg);
		font-weight: var(--fw-semibold);
	}

	.session-pill:disabled {
		opacity: 0.42;
		cursor: not-allowed;
	}

	.closed-tag {
		font-size: 0.7rem;
		opacity: 0.8;
	}

	.seat-toolbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.floor-single-label {
		font-size: 0.92rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.toolbar-right {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		margin-left: auto;
	}

	.avail-count {
		font-size: 0.82rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.avail-count strong {
		color: var(--white);
	}

	.refresh-seats-btn {
		height: 32px;
		padding: 0 0.7rem;
		border: var(--thin-border);
		border-radius: 9px;
		background: transparent;
		color: var(--white-2);
		font: inherit;
		font-size: 0.78rem;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		cursor: pointer;
	}

	.refresh-seats-btn:hover:not(:disabled) {
		background: var(--surface);
		color: var(--white);
	}

	.seat-legend {
		display: flex;
		align-items: center;
		gap: 1rem;
		font-size: 0.78rem;
		color: var(--muted);
	}

	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
	}

	.legend-dot {
		width: 12px;
		height: 12px;
		border-radius: 4px;
		display: inline-block;
	}

	.legend-dot.is-avail {
		background: var(--surface-3);
		border: 1px solid color-mix(in srgb, var(--white) 25%, transparent);
	}

	.legend-dot.is-selected {
		background: var(--white);
	}

	.legend-dot.is-taken {
		background: var(--surface-dim);
		opacity: 0.45;
	}

	.seat-map-surface {
		padding: 1.25rem;
		border-radius: 16px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	.stage-bar {
		width: min(360px, 100%);
		margin: 0 auto;
		padding: 0.5rem 1rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.76rem;
		font-weight: var(--fw-bold);
		letter-spacing: 0.18em;
		text-align: center;
	}

	.map-empty {
		margin: 1.5rem 0;
		text-align: center;
		font-size: 0.86rem;
		color: var(--muted);
	}

	.sections-grid {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.section-box {
		padding: 0.95rem 1rem;
		border-radius: 12px;
		background: var(--surface-dim);
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.section-box-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.section-name {
		margin: 0;
		font-size: 0.88rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.section-avail {
		font-size: 0.76rem;
		color: var(--muted);
	}

	.seat-rows {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		overflow-x: auto;
		padding-bottom: 0.2rem;
	}

	.seat-row {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}

	.row-label {
		width: 24px;
		font-size: 0.74rem;
		font-weight: var(--fw-semibold);
		color: var(--muted);
		text-align: center;
		flex-shrink: 0;
	}

	.row-seats {
		display: flex;
		align-items: center;
		gap: 0.32rem;
		flex-wrap: nowrap;
	}

	.seat-btn {
		min-width: 30px;
		height: 30px;
		padding: 0 0.25rem;
		border-radius: 7px;
		border: 1px solid transparent;
		font: inherit;
		font-size: 0.74rem;
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.14s ease,
			border-color 0.14s ease,
			color 0.14s ease,
			transform 0.12s ease;
	}

	.seat-btn.is-available {
		background: var(--surface-2);
		border-color: color-mix(in srgb, var(--white) 16%, transparent);
		color: var(--white-2);
	}

	.seat-btn.is-available:hover {
		background: var(--surface-3);
		border-color: color-mix(in srgb, var(--white) 40%, transparent);
		color: var(--white);
		transform: translateY(-1px);
	}

	.seat-btn.is-selected {
		background: var(--white);
		border-color: var(--white);
		color: var(--bg);
	}

	.seat-btn.is-taken {
		background: var(--surface);
		color: var(--muted);
		opacity: 0.32;
		cursor: not-allowed;
	}

	/* ── 요약 사이드바 ── */
	.summary-panel {
		position: sticky;
		top: 1.5rem;
		padding: 1.2rem;
		border-radius: 16px;
		background: var(--surface);
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.seats-layout.is-mobile .summary-panel {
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

	.summary-empty {
		margin: 0.5rem 0;
		font-size: 0.83rem;
		color: var(--muted);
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

	.picked-right {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
	}

	.picked-price {
		color: var(--white);
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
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

	.seats-layout :global(.fd-btn.booking-primary-fd-btn) {
		height: 44px;
		font-size: 0.9rem;
		font-weight: var(--fw-bold);
	}
</style>
