<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { Accordion, AccordionItem } from '#lib/common/design/accordion';
	import { ChevronRightIcon, QrCodeIcon, RefreshCcwIcon } from '#lib/common/design/icon';
	import MarkdownViewer from '#lib/common/design/MarkdownViewer.svelte';
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import FdImage from '#lib/common/design/fluid/FdImage.svelte';
	import { createPrimaryCtaSetting } from '#lib/common/design/fluid/ctaPreset';
	import { FluidSetting } from '#lib/common/type/fluid';
	import SlidingPrice from '#lib/common/design/SlidingPrice.svelte';
	import SpringDropdown, {
		type SpringDropdownOption
	} from '#lib/common/design/SpringDropdown.svelte';
	import type { CatalogConcert } from '#lib/common/catalog/concerts';
	import CategoryItemRail from '../../_shared/design/CategoryItemRail.svelte';
	import ProductDetailLayout, {
		type DetailMetaItem
	} from '../../_shared/design/ProductDetailLayout.svelte';
	import type { ConcertSelectPayload } from '../logic/concertCategory.svelte';
	import {
		createWaveRectSetting,
		resolveDetailGlowColor
	} from '../../_shared/logic/detailTheme';
	import type {
		ConcertLineupArtist,
		ConcertSessionOption,
		ConcertVenueDetail
	} from '../logic/concertDetail.svelte';
	import ConcertDetailSkeleton from './ConcertDetailSkeleton.svelte';

	interface Props {
		isLoading: boolean;
		isRefreshing?: boolean;
		errorMessage: string | null;
		title: string;
		typeLabel: string;
		genreLabel: string;
		saleStatusLabel: string;
		isOnSale: boolean;
		isClosed: boolean;
		startsAtText: string;
		endsAtText: string;
		bookingOpenAtText: string;
		price: number | null;
		queueEnabled: boolean;
		maxSeatsPerUser: number | null;
		sessions?: readonly ConcertSessionOption[];
		selectedSessionId?: number | null;
		isCurrentSessionBooked?: boolean;
		bookedSessionIds?: ReadonlySet<number>;
		ctaLabel: string;
		artists: readonly ConcertLineupArtist[];
		venue: ConcertVenueDetail | null;
		description: string;
		requirements: string;
		terms: string;
		posterUrl: string;
		imageUrls: readonly string[];
		accentColor: string;
		similarConcerts?: readonly CatalogConcert[];
		waveActive?: boolean;
		mobile: boolean;
		backLabel?: string;
		onClose: () => void;
		onGoToArtist: (artistId: number) => void;
		onPrefetchArtist?: (artistId: number) => void;
		onSelectSession?: (sessionId: number) => void;
		onStartBooking: () => void;
		onRefreshStatus?: () => void;
		onGoToTicketHistory?: () => void;
		onOpenEntryQr?: () => void;
		onShareLink: () => void;
		onSelectSimilarConcert?: (payload: ConcertSelectPayload) => void;
		onPrefetchSimilarConcert?: (concert: CatalogConcert) => void;
	}

	let {
		isLoading,
		isRefreshing = false,
		errorMessage,
		title,
		typeLabel,
		genreLabel,
		saleStatusLabel,
		isOnSale,
		isClosed,
		startsAtText,
		endsAtText,
		bookingOpenAtText,
		price,
		queueEnabled,
		maxSeatsPerUser,
		sessions = [],
		selectedSessionId = null,
		isCurrentSessionBooked = false,
		bookedSessionIds,
		ctaLabel,
		artists,
		venue,
		description,
		requirements,
		terms,
		posterUrl,
		imageUrls,
		accentColor,
		similarConcerts = [],
		waveActive = true,
		mobile,
		backLabel = '목록으로',
		onClose,
		onGoToArtist,
		onPrefetchArtist,
		onSelectSession,
		onStartBooking,
		onRefreshStatus,
		onGoToTicketHistory,
		onOpenEntryQr,
		onShareLink,
		onSelectSimilarConcert,
		onPrefetchSimilarConcert
	}: Props = $props();

	const HERO_RADIUS = 24;
	const HERO_WAVES_PER_EDGE = 2.5;

	let extractedWaveColor = $state('');
	let heroMediaWidth = $state(320);
	let actionGroupWidth = $state(240);
	let refreshBtnHovered = $state(false);
	let qrBtnHovered = $state(false);

	const QR_ICON_BTN_SETTING = new FluidSetting({
		radius: 14,
		inset: 6,
		reach: 28,
		bulge: 4,
		bulgeWidth: 16,
		layers: 2,
		layerGap: 2.2,
		waveAmp: 2.4,
		waveLength: 52,
		spin: 1.2,
		pauseWhenIdle: true,
		color: 'var(--surface)',
		hoverColor: 'var(--surface-2)',
		pressColor: 'var(--surface-3)',
		waveColor: 'var(--surface-3)',
		hoverWaveColor: 'var(--surface-3)',
		textColor: 'var(--fg)',
		borderWidth: 0
	});

	const glowColor = $derived(resolveDetailGlowColor(extractedWaveColor, accentColor));
	const heroImageSetting = $derived(
		createWaveRectSetting(heroMediaWidth, 4 / 3, HERO_RADIUS, HERO_WAVES_PER_EDGE)
	);
	const showRefreshSlot = $derived(!isCurrentSessionBooked && !isOnSale && !isClosed);
	const showRightActionSlot = $derived(isCurrentSessionBooked || showRefreshSlot);

	// QR/새로고침 슬롯 확장 애니메이션 중 20회 이상 FluidSetting 재할당을 막기 위해 안정된 목표 폭을 24px 단위로 양자화
	const quantizedCtaWidth = $derived.by(() => {
		const raw = Math.max(150, actionGroupWidth - (showRightActionSlot ? 58 : 0));
		return Math.max(144, Math.round(raw / 24) * 24);
	});
	const ctaSetting = $derived(createPrimaryCtaSetting(quantizedCtaWidth, !isOnSale));
	const bookedCtaSetting = $derived(createPrimaryCtaSetting(quantizedCtaWidth, false));
	const activeCtaSetting = $derived(isCurrentSessionBooked ? bookedCtaSetting : ctaSetting);
	const activeCtaDisabled = $derived(
		isCurrentSessionBooked
			? false
			: !isOnSale || (sessions.length > 1 && selectedSessionId === null)
	);
	const activeCtaLabel = $derived(isCurrentSessionBooked ? '예매 내역 보기' : ctaLabel);

	let rightSlotMounted = $state(
		untrack(() => isCurrentSessionBooked || (!isOnSale && !isClosed))
	);
	let rightSlotUnmountTimer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		if (showRightActionSlot) {
			clearTimeout(rightSlotUnmountTimer);
			rightSlotUnmountTimer = undefined;
			rightSlotMounted = true;
		} else if (rightSlotMounted) {
			clearTimeout(rightSlotUnmountTimer);
			rightSlotUnmountTimer = setTimeout(() => {
				rightSlotUnmountTimer = undefined;
				rightSlotMounted = false;
			}, 380);
		}
	});

	onDestroy(() => {
		clearTimeout(rightSlotUnmountTimer);
	});

	function handlePrimaryCtaClick() {
		if (isCurrentSessionBooked) {
			onGoToTicketHistory?.();
		} else {
			onStartBooking();
		}
	}
	const sessionOptions = $derived<SpringDropdownOption[]>(
		sessions.map((sess, idx) => {
			const isBooked = bookedSessionIds?.has(sess.id) ?? false;
			return {
				value: sess.id,
				label: `${idx + 1}회차 · ${sess.startsAtText}`,
				subLabel: isBooked ? '예매 완료' : sess.isClosed ? '마감' : '예매 가능',
				soldOut: sess.isClosed && !isBooked,
				disabled: sess.isClosed && !isBooked
			};
		})
	);

	const metaItems = $derived.by<DetailMetaItem[]>(() => {
		const list: DetailMetaItem[] = [];
		if (saleStatusLabel) {
			list.push({
				label: '예매 상태',
				value: saleStatusLabel,
				tone: isOnSale ? 'accent' : isClosed ? 'muted' : 'default'
			});
		}
		if (typeLabel) {
			list.push({ label: '공연 유형', value: typeLabel });
		}
		if (genreLabel) {
			list.push({ label: '장르', value: genreLabel });
		}
		if (startsAtText) {
			list.push({
				label: '공연 일시',
				value: endsAtText ? `${startsAtText} ~ ${endsAtText}` : startsAtText
			});
		}
		if (venue?.name) {
			list.push({
				label: '공연장',
				value: venue.name,
				sub: venue.region ? `(${venue.region})` : undefined,
				note: venue.address || undefined
			});
		}
		list.push({
			label: '예매 오픈',
			value: bookingOpenAtText || '미정',
			tone: bookingOpenAtText && bookingOpenAtText !== '미정' ? 'default' : 'muted'
		});
		if (maxSeatsPerUser !== null) {
			list.push({
				label: '예매 제한',
				value: `1인 최대 ${maxSeatsPerUser}매`,
				sub: queueEnabled ? '· 대기열 운영' : undefined
			});
		}
		return list;
	});
</script>

<!-- 공연 상세 뷰 (공용 ProductDetailLayout + 3:4 FdImage 포스터 · 라인업 · 공용 메타 표 · 예매 CTA, 순수 렌더링) -->
<ProductDetailLayout
	{mobile}
	{backLabel}
	shareLabel="공연 링크 공유"
	{glowColor}
	{isLoading}
	{errorMessage}
	{title}
	{metaItems}
	visualWidth="clamp(260px, 32cqi, 370px)"
	onBack={onClose}
	onShare={onShareLink}
>
	{#snippet skeleton()}
		<ConcertDetailSkeleton />
	{/snippet}

	{#snippet visual()}
		<div
			class="concert-hero-poster"
			class:is-closed={isClosed}
			bind:clientWidth={heroMediaWidth}
		>
			{#if posterUrl}
				<FdImage
					class="concert-poster-fd"
					src={posterUrl}
					alt={title}
					loading="eager"
					decoding="async"
					objectPosition="50% 50%"
					radius={HERO_RADIUS}
					setting={heroImageSetting}
					active={waveActive}
					disableWave={false}
					bind:extractedWaveColor
					fullWidth
				/>
			{:else}
				<div class="poster-fallback" aria-hidden="true"></div>
			{/if}
		</div>
	{/snippet}

	{#snippet artistSlot()}
		{#if artists.length > 0}
			<div class="lineup-row" aria-label="출연 아티스트">
				{#each artists as artist (artist.id)}
					<button
						type="button"
						class="artist-chip-btn"
						onpointerenter={(e) => {
							if (e.pointerType === 'mouse') onPrefetchArtist?.(artist.id);
						}}
						onpointerdown={() => onPrefetchArtist?.(artist.id)}
						onclick={() => onGoToArtist(artist.id)}
					>
						<span>{artist.name}</span>
						<ChevronRightIcon size={13} />
					</button>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#snippet purchase()}
		<div class="booking-bar">
			{#if sessions.length > 1}
				<div class="booking-session-wrap">
					<SpringDropdown
						options={sessionOptions}
						value={selectedSessionId}
						label="공연 회차 선택"
						placeholder="회차 선택"
						onSelect={(val) => onSelectSession?.(Number(val))}
					/>
				</div>
			{/if}

			<div class="booking-action-group" bind:clientWidth={actionGroupWidth}>
				<div class="booking-cta-wrap">
					<FdButton
						setting={activeCtaSetting}
						fullWidth
						disabled={activeCtaDisabled}
						class="concert-booking-fd-btn"
						onclick={handlePrimaryCtaClick}
					>
						<span class="cta-label-stage">
							{#key activeCtaLabel}
								<span
									class="cta-label-text"
									in:fly={{ y: 8, duration: 220, easing: cubicOut }}
									out:fly={{ y: -8, duration: 150, easing: cubicOut }}
								>
									{activeCtaLabel}
								</span>
							{/key}
						</span>
					</FdButton>
				</div>

				<div
					class="booking-qr-wrap"
					class:is-open={showRightActionSlot}
					aria-hidden={!showRightActionSlot || undefined}
					role="presentation"
					onpointerenter={(e) => {
						if (e.pointerType !== 'touch') {
							if (isCurrentSessionBooked) qrBtnHovered = true;
							else if (showRefreshSlot) refreshBtnHovered = true;
						}
					}}
					onpointerleave={() => {
						qrBtnHovered = false;
						refreshBtnHovered = false;
					}}
				>
					{#if rightSlotMounted}
						{#if isCurrentSessionBooked}
							<FdButton
								setting={QR_ICON_BTN_SETTING}
								class="concert-qr-fd-btn"
								tabindex={showRightActionSlot ? 0 : -1}
								aria-label="입장 QR 코드 보기"
								title="입장 QR 코드 보기"
								onclick={() => onOpenEntryQr?.()}
							>
								<QrCodeIcon size={20} strokeWidth={1.9} hovered={qrBtnHovered} />
							</FdButton>
						{:else}
							<FdButton
								setting={QR_ICON_BTN_SETTING}
								class="concert-qr-fd-btn"
								disabled={!showRefreshSlot || isRefreshing}
								tabindex={showRefreshSlot ? 0 : -1}
								aria-label="예매 상태 새로고침"
								title="예매 상태 새로고침"
								onclick={() => onRefreshStatus?.()}
							>
								<RefreshCcwIcon
									size={20}
									strokeWidth={1.9}
									hovered={refreshBtnHovered || isRefreshing}
								/>
							</FdButton>
						{/if}
					{/if}
				</div>
			</div>

			{#if price !== null}
				<div class="booking-price">
					<SlidingPrice value={price} soldOut={isClosed} soldOutText="판매 종료" />
				</div>
			{/if}
		</div>
	{/snippet}

	{#snippet below()}
		{#if description}
			<section class="detail-section" aria-label="공연 소개">
				<h2 class="section-title">공연 소개</h2>
				<MarkdownViewer content={description} class="concert-md" />
			</section>
		{/if}

		{#if imageUrls.length > 0}
			<section class="detail-section" aria-label="공연 상세 이미지">
				<h2 class="section-title">상세 이미지</h2>
				<div class="gallery-grid">
					{#each imageUrls as url, idx (url + idx)}
						<img
							class="gallery-img"
							src={url}
							alt={`${title} 상세 이미지 ${idx + 1}`}
							loading="lazy"
							decoding="async"
						/>
					{/each}
				</div>
			</section>
		{/if}

		{#if requirements || terms}
			<section class="detail-section" aria-label="관람 안내 및 유의사항">
				<h2 class="section-title">관람 안내 · 유의사항</h2>
				<Accordion multiple={true}>
					{#if requirements}
						<AccordionItem value="requirements" title="입장 · 준비 사항">
							<MarkdownViewer content={requirements} class="concert-md" />
						</AccordionItem>
					{/if}
					{#if terms}
						<AccordionItem value="terms" title="예매 · 취소 약관">
							<MarkdownViewer content={terms} class="concert-md" />
						</AccordionItem>
					{/if}
				</Accordion>
			</section>
		{/if}

		{#if onSelectSimilarConcert}
			<CategoryItemRail
				kind="concert"
				title="추천 공연"
				{mobile}
				items={similarConcerts}
				onSelectConcert={onSelectSimilarConcert}
				onPrefetchConcert={onPrefetchSimilarConcert}
			/>
		{/if}
	{/snippet}
</ProductDetailLayout>

<style>
	.concert-hero-poster {
		width: 100%;
		aspect-ratio: 3 / 4;
	}

	.concert-hero-poster :global(.fd-image-wrap.concert-poster-fd) {
		width: 100%;
		height: 100%;
	}

	.concert-hero-poster.is-closed :global(.fd-image-wrap.concert-poster-fd) {
		opacity: 0.62;
	}

	.poster-fallback {
		width: 100%;
		height: 100%;
		border-radius: 24px;
		background: linear-gradient(155deg, var(--surface-2), var(--surface-dim));
	}

	.lineup-row {
		margin-top: 0.85rem;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.artist-chip-btn {
		height: 32px;
		padding: 0 0.7rem 0 0.8rem;
		border: none;
		border-radius: 999px;
		background: var(--surface);
		color: var(--fg);
		font: inherit;
		font-size: 0.84rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.artist-chip-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}

	.booking-bar {
		width: 100%;
		margin-top: 1.75rem;
		padding-top: 1.5rem;
		border-top: var(--thin-border);
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem;
	}

	.booking-session-wrap {
		flex: 1.25 1 220px;
		min-width: 190px;
	}

	.booking-action-group {
		flex: 1 1 220px;
		min-width: 200px;
		display: flex;
		align-items: center;
	}

	.booking-cta-wrap {
		flex: 1 1 180px;
		min-width: 150px;
	}

	.booking-cta-wrap :global(.fd-wrap) {
		margin: -6px;
		width: calc(100% + 12px);
	}

	.booking-cta-wrap :global(.fd-btn.concert-booking-fd-btn) {
		width: 100%;
		height: 48px;
		padding: 0 1.25rem;
		font-size: 0.95rem;
		font-weight: var(--fw-bold);
	}

	.cta-label-stage {
		display: grid;
		place-items: center;
		width: 100%;
		overflow: hidden;
	}

	.cta-label-text {
		grid-area: 1 / 1;
		white-space: nowrap;
	}

	.booking-qr-wrap {
		flex: 0 0 auto;
		width: 0;
		margin-left: 0;
		opacity: 0;
		transform: scale(0.72);
		pointer-events: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		transition:
			width 0.34s cubic-bezier(0.22, 1, 0.36, 1),
			margin-left 0.34s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.24s ease,
			transform 0.34s cubic-bezier(0.22, 1.15, 0.36, 1);
	}

	.booking-qr-wrap.is-open {
		position: relative;
		z-index: 2;
		width: 48px;
		margin-left: 0.6rem;
		opacity: 1;
		transform: scale(1);
		pointer-events: auto;
	}

	.booking-qr-wrap :global(.fd-wrap) {
		margin: -6px;
	}

	.booking-qr-wrap :global(.fd-btn.concert-qr-fd-btn) {
		width: 48px;
		height: 48px;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	@media (prefers-reduced-motion: reduce) {
		.booking-qr-wrap {
			transition: none;
		}
	}

	.booking-price {
		margin-left: auto;
		flex-shrink: 0;
	}

	.detail-section {
		margin-top: 3rem;
		padding-top: 2rem;
		border-top: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 1rem;
		content-visibility: auto;
		contain-intrinsic-size: auto 320px;
	}

	.section-title {
		margin: 0;
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		letter-spacing: -0.02em;
	}

	.detail-section :global(.concert-md) {
		color: var(--fg);
		font-size: 0.94rem;
		line-height: 1.72;
		word-break: keep-all;
	}

	.gallery-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 0.9rem;
	}

	.gallery-img {
		width: 100%;
		border-radius: 16px;
		object-fit: cover;
		display: block;
		background: var(--surface);
	}
</style>
