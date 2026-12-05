<script lang="ts">
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import { QrCodeIcon } from '#lib/common/design/icon';
	import QrCanvas from '#lib/common/design/dialog/QrCanvas.svelte';
	import { qrDialog, type QrDialogEntryStatus } from '#lib/common/logic/qrDialog.svelte';
	import { FluidSetting } from '#lib/common/type/fluid';
	import BookingMainStep from '#lib/dedicated/booking/design/BookingMainStep.svelte';
	import type { BookingConcertMeta, QueueStatusDto } from '#lib/dedicated/booking/logic/types';
	import PaymentResultView from '#lib/dedicated/pay/design/PaymentResultView.svelte';
	import type { PaymentReceiptRow } from '#lib/dedicated/pay/logic/paymentResultPage.svelte';
	import type { PaymentConfirmStatus, PaymentView } from '#lib/dedicated/pay/logic/types';
	import type { AlbumCardGroup } from '#lib/layout/4_category/4-3_album/logic/albumCategory.svelte';
	import PcAlbumItem from '#lib/layout/4_category/4-3_album/design/PcAlbumItem.svelte';
	import MbAlbumItem from '#lib/layout/4_category/4-3_album/design/MbAlbumItem.svelte';
	import PcAlbumSkeleton from '#lib/layout/4_category/4-3_album/design/PcAlbumSkeleton.svelte';
	import MbAlbumSkeleton from '#lib/layout/4_category/4-3_album/design/MbAlbumSkeleton.svelte';
	import DistortionWave from "#lib/common/design/rainbow/DistortionWave.svelte";
	import BorderBeam from "#lib/common/design/rainbow/BorderBeam.svelte";


	function makeCoverDataUrl(bg1: string, bg2: string, accent: string, label: string): string {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
			<defs>
				<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
					<stop offset="0%" stop-color="${bg1}"/>
					<stop offset="100%" stop-color="${bg2}"/>
				</linearGradient>
			</defs>
			<rect width="400" height="400" fill="url(#g)"/>
			<circle cx="280" cy="120" r="110" fill="${accent}" opacity="0.35"/>
			<circle cx="110" cy="270" r="85" fill="${accent}" opacity="0.2"/>
			<text x="28" y="64" fill="rgba(255,255,255,0.65)" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="2">${label}</text>
		</svg>`;
		return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	}

	function makeMediaDataUrl(bg1: string, bg2: string, ring: string): string {
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
			<defs>
				<radialGradient id="rg" cx="45%" cy="40%" r="65%">
					<stop offset="0%" stop-color="${bg1}"/>
					<stop offset="100%" stop-color="${bg2}"/>
				</radialGradient>
			</defs>
			<rect width="320" height="320" fill="url(#rg)"/>
			<circle cx="160" cy="160" r="118" fill="none" stroke="${ring}" stroke-width="6" opacity="0.55"/>
			<circle cx="160" cy="160" r="78" fill="none" stroke="${ring}" stroke-width="3" opacity="0.4"/>
		</svg>`;
		return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	}

	const SAMPLE_GROUPS: Array<{ tag: string; group: AlbumCardGroup }> = [
		{
			tag: '1. LP 단독',
			group: {
				key: 'sample-1',
				routeId: 101,
				albumId: 1,
				title: '서울병',
				artistName: '쏜애플',
				frontCoverUrl: makeCoverDataUrl('#7f1d1d', '#1c1917', '#f87171', 'LP ONLY'),
				mediaItems: [
					{
						id: 101,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#991b1b', '#171717', '#fca5a5'),
						price: 48000,
						soldOut: false
					}
				],
				formatPrices: [{ format: 'LP', minPrice: 48000, soldOut: false }],
				isSoldOut: false,
				primaryItem: { id: 101, title: '서울병', artistName: '쏜애플' }
			}
		},
		{
			tag: '2. CD 단독',
			group: {
				key: 'sample-2',
				routeId: 102,
				albumId: 2,
				title: '23',
				artistName: '혁오',
				frontCoverUrl: makeCoverDataUrl('#0f766e', '#042f2e', '#5eead4', 'CD ONLY'),
				mediaItems: [
					{
						id: 102,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: makeMediaDataUrl('#14b8a6', '#134e4a', '#ccfbf1'),
						price: 18500,
						soldOut: false
					}
				],
				formatPrices: [{ format: 'CD', minPrice: 18500, soldOut: false }],
				isSoldOut: false,
				primaryItem: { id: 102, title: '23', artistName: '혁오' }
			}
		},
		{
			tag: '3. 카세트 단독',
			group: {
				key: 'sample-3',
				routeId: 103,
				albumId: 3,
				title: 'Tellusboutyourself',
				artistName: '백예린',
				frontCoverUrl: makeCoverDataUrl('#b45309', '#292524', '#fcd34d', 'CASSETTE'),
				mediaItems: [
					{
						id: 103,
						kind: 'cassette',
						formatLabel: '카세트',
						imageUrl: makeMediaDataUrl('#d97706', '#451a03', '#fde68a'),
						price: 22000,
						soldOut: false
					}
				],
				formatPrices: [{ format: '카세트', minPrice: 22000, soldOut: false }],
				isSoldOut: false,
				primaryItem: { id: 103, title: 'Tellusboutyourself', artistName: '백예린' }
			}
		},
		{
			tag: '4. LP 2종 (블랙 + 컬러)',
			group: {
				key: 'sample-4',
				routeId: 104,
				albumId: 4,
				title: '계몽',
				artistName: '쏜애플',
				frontCoverUrl: makeCoverDataUrl('#4c1d95', '#0f172a', '#c084fc', '2x LP'),
				mediaItems: [
					{
						id: 1041,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#27272a', '#09090b', '#a1a1aa'),
						price: 45000,
						soldOut: false
					},
					{
						id: 1042,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#9333ea', '#3b0764', '#e9d5ff'),
						price: 54000,
						soldOut: false
					}
				],
				formatPrices: [{ format: 'LP', minPrice: 45000, maxPrice: 54000, soldOut: false }],
				isSoldOut: false,
				primaryItem: { id: 1041, title: '계몽', artistName: '쏜애플' }
			}
		},
		{
			tag: '5. LP + CD 조합',
			group: {
				key: 'sample-5',
				routeId: 105,
				albumId: 5,
				title: '검정치마 201',
				artistName: '검정치마',
				frontCoverUrl: makeCoverDataUrl('#1d4ed8', '#0f172a', '#60a5fa', 'LP + CD'),
				mediaItems: [
					{
						id: 1051,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#1e3a8a', '#020617', '#93c5fd'),
						price: 52000,
						soldOut: false
					},
					{
						id: 1052,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: makeMediaDataUrl('#38bdf8', '#0c4a6e', '#e0f2fe'),
						price: 19000,
						soldOut: false
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 52000, soldOut: false },
					{ format: 'CD', minPrice: 19000, soldOut: false }
				],
				isSoldOut: false,
				primaryItem: { id: 1051, title: '검정치마 201', artistName: '검정치마' }
			}
		},
		{
			tag: '6. LP + CD + 카세트 (3종)',
			group: {
				key: 'sample-6',
				routeId: 106,
				albumId: 6,
				title: '사랑으로',
				artistName: '새소년',
				frontCoverUrl: makeCoverDataUrl('#be185d', '#18181b', '#f472b6', 'LP+CD+TAPE'),
				mediaItems: [
					{
						id: 1061,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#9d174d', '#1f1218', '#f9a8d4'),
						price: 49000,
						soldOut: false
					},
					{
						id: 1062,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: makeMediaDataUrl('#ec4899', '#500724', '#fbcfe8'),
						price: 17500,
						soldOut: false
					},
					{
						id: 1063,
						kind: 'cassette',
						formatLabel: '카세트',
						imageUrl: makeMediaDataUrl('#fb7185', '#4c0519', '#ffe4e6'),
						price: 23000,
						soldOut: false
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 49000, soldOut: false },
					{ format: 'CD', minPrice: 17500, soldOut: false },
					{ format: '카세트', minPrice: 23000, soldOut: false }
				],
				isSoldOut: false,
				primaryItem: { id: 1061, title: '사랑으로', artistName: '새소년' }
			}
		},
		{
			tag: '7. 최대 4장 (LP 2 + CD + 카세트)',
			group: {
				key: 'sample-7',
				routeId: 107,
				albumId: 7,
				title: 'POWER ANDRE 99',
				artistName: '실리카겔',
				frontCoverUrl: makeCoverDataUrl('#047857', '#052e16', '#34d399', 'MAX 4 ITEMS'),
				mediaItems: [
					{
						id: 1071,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#065f46', '#022c22', '#6ee7b7'),
						price: 58000,
						soldOut: false
					},
					{
						id: 1072,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#10b981', '#064e3b', '#d1fae5'),
						price: 64000,
						soldOut: false
					},
					{
						id: 1073,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: makeMediaDataUrl('#34d399', '#065f46', '#ecfdf5'),
						price: 21000,
						soldOut: false
					},
					{
						id: 1074,
						kind: 'cassette',
						formatLabel: '카세트',
						imageUrl: makeMediaDataUrl('#059669', '#022c22', '#a7f3d0'),
						price: 25000,
						soldOut: false
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 58000, maxPrice: 64000, soldOut: false },
					{ format: 'CD', minPrice: 21000, soldOut: false },
					{ format: '카세트', minPrice: 25000, soldOut: false }
				],
				isSoldOut: false,
				primaryItem: { id: 1071, title: 'POWER ANDRE 99', artistName: '실리카겔' }
			}
		},
		{
			tag: '8. 부분 품절 (LP 품절 / CD 판매중)',
			group: {
				key: 'sample-8',
				routeId: 108,
				albumId: 8,
				title: '나의 기쁨 나의 노래',
				artistName: '잔나비',
				frontCoverUrl: makeCoverDataUrl('#4338ca', '#1e1b4b', '#818cf8', 'PARTIAL'),
				mediaItems: [
					{
						id: 1081,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: makeMediaDataUrl('#312e81', '#0f172a', '#a5b4fc'),
						price: 55000,
						soldOut: true
					},
					{
						id: 1082,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: makeMediaDataUrl('#6366f1', '#1e1b4b', '#e0e7ff'),
						price: 19500,
						soldOut: false
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 55000, soldOut: true },
					{ format: 'CD', minPrice: 19500, soldOut: false }
				],
				isSoldOut: false,
				primaryItem: { id: 1081, title: '나의 기쁨 나의 노래', artistName: '잔나비' }
			}
		},
		{
			tag: '9. 전체 품절',
			group: {
				key: 'sample-9',
				routeId: 109,
				albumId: 9,
				title: '우리의 밤은 당신의 낮보다 아름답다 (한정판)',
				artistName: '코나',
				frontCoverUrl: makeCoverDataUrl('#3f3f46', '#18181b', '#a1a1aa', 'SOLD OUT'),
				mediaItems: [
					{
						id: 1091,
						kind: 'lp',
						formatLabel: 'LP',
						imageUrl: '',
						price: 62000,
						soldOut: true
					},
					{
						id: 1092,
						kind: 'cd',
						formatLabel: 'CD',
						imageUrl: '',
						price: 20000,
						soldOut: true
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 62000, soldOut: true },
					{ format: 'CD', minPrice: 20000, soldOut: true }
				],
				isSoldOut: true,
				primaryItem: { id: 1091, title: '우리의 밤은 당신의 낮보다 아름답다', artistName: '코나' }
			}
		},
		{
			tag: '10. 이미지 없음 (CSS 가상 디스크 폴백)',
			group: {
				key: 'sample-10',
				routeId: 110,
				albumId: 10,
				title: '아주 긴 앨범 제목이 두 줄을 넘어가면 말줄임 처리가 자연스럽게 되는지 확인하는 테스트 앨범',
				artistName: '아주 긴 아티스트 이름 테스트 밴드 프로젝트',
				frontCoverUrl: makeCoverDataUrl('#c2410c', '#1c1917', '#fb923c', 'CSS FALLBACK'),
				mediaItems: [
					{ id: 1101, kind: 'lp', formatLabel: 'LP', imageUrl: '', price: 46000, soldOut: false },
					{ id: 1102, kind: 'cd', formatLabel: 'CD', imageUrl: '', price: 18000, soldOut: false },
					{
						id: 1103,
						kind: 'cassette',
						formatLabel: '카세트',
						imageUrl: '',
						price: 21000,
						soldOut: false
					}
				],
				formatPrices: [
					{ format: 'LP', minPrice: 46000, soldOut: false },
					{ format: 'CD', minPrice: 18000, soldOut: false },
					{ format: '카세트', minPrice: 21000, soldOut: false }
				],
				isSoldOut: false,
				primaryItem: { id: 1101, title: '테스트', artistName: '테스트' }
			}
		}
	];

	let lastClicked = $state<string>('');

	// ── 입장 QR 버튼 · 다이얼로그 프리뷰 상태 ──
	const QR_FD_BTN_SETTING = new FluidSetting({
		radius: 14,
		inset: 5,
		reach: 24,
		bulge: 3.2,
		bulgeWidth: 16,
		layers: 2,
		layerGap: 1.5,
		waveAmp: 1.4,
		waveLength: 42,
		spin: 1.15,
		pauseWhenIdle: true,
		color: 'var(--surface-2)',
		hoverColor: 'var(--surface-3)',
		pressColor: 'var(--surface-4)',
		waveColor: 'var(--surface-3)',
		hoverWaveColor: 'var(--surface-4)',
		textColor: 'var(--white)',
		borderWidth: 0
	});

	let qrPreviewStatus = $state<QrDialogEntryStatus>('AVAILABLE');
	let qrFdHovered = $state(false);
	let qrCardHovered = $state(false);
	const PREVIEW_QR_TOKEN = 'INDIG-ENTRY-V3.eyJib29raW5nSWQiOjEwNDIsImNvbmNlcnRJZCI6MTAsImV4cCI6MTc5NjAwMDAwMH0.DEMO_SIG';
	const PREVIEW_SEAT_METRICS = [
		{ label: 'Floor', value: '1층' },
		{ label: 'Section', value: 'A' },
		{ label: 'Row', value: 'C' },
		{ label: 'Seat', value: '12' }
	];

	function openPreviewQrDialog() {
		qrDialog.openPreview({
			concertTitle: '아도이 (ADOY) 단독 콘서트 — HER',
			sessionLabel: '2026. 12. 12 (토) 19:00',
			venueName: '예스24 라이브홀',
			seatSummary: '1층 A구역 C열 12번',
			seatMetrics: PREVIEW_SEAT_METRICS,
			entryStatus: qrPreviewStatus,
			qrToken: PREVIEW_QR_TOKEN,
			opensInMs: 42 * 60 * 1000 + 18 * 1000,
			closesInMs: 53 * 60 * 1000 + 40 * 1000,
			checkedInAt: new Date(Date.now() - 12 * 60 * 1000).toISOString()
		});
	}

	// ── 콘서트 대기열 프리뷰 상태 ──
	const MOCK_BOOKING_CONCERT: BookingConcertMeta = {
		id: 10,
		title: '아도이 (ADOY) 단독 콘서트 — HER',
		venueName: '예스24 라이브홀',
		posterUrl: '',
		startsAt: '2026-12-12T10:00:00Z',
		queueEnabled: true,
		maxSeatsPerUser: 4,
		saleStatus: 'ON_SALE',
		sessions: [
			{ id: 7, startsAt: '2026-12-12T10:00:00Z', saleStatus: 'ON_SALE', isClosed: false },
			{ id: 8, startsAt: '2026-12-13T09:00:00Z', saleStatus: 'ON_SALE', isClosed: false }
		]
	};

	let previewQueueState = $state<'WAITING' | 'SOLD_OUT' | 'EXPIRED'>('WAITING');
	let previewQueueRank = $state(128);
	const previewQueueTotal = 1200;
	const previewQueueStatus = $derived<QueueStatusDto>({
		state: previewQueueState,
		rank: previewQueueRank,
		total: previewQueueTotal,
		etaSeconds: Math.max(5, Math.round(previewQueueRank * 1.4)),
		pollAfterMs: 3000
	});
	const EMPTY_SEAT_SET = new Set<number>();

	let previewPaymentStatus = $state<PaymentConfirmStatus>('succeeded');
	let previewPaymentMobile = $state(false);
	let waveSent = $state(false);
	let waveButton = $state<HTMLButtonElement | undefined>(undefined);
	const MOCK_PAYMENT_VIEW: PaymentView = {
		paymentId: 9012,
		orderType: 'TICKET',
		orderRef: 'INDIG-20261130-0015',
		amount: 264000,
		status: 'DONE',
		method: '카드',
		requestedAt: '2026-11-30T13:15:00',
		completedAt: '2026-11-30T13:15:04'
	};
	const MOCK_PAYMENT_RECEIPT_ROWS: readonly PaymentReceiptRow[] = [
		{ label: '주문 번호', value: 'INDIG-20261130-0015', mono: true },
		{ label: '공연명', value: '2026 INDIG 단독 콘서트 〈밤의 파동〉' },
		{ label: '공연 일시', value: '2026.12.20 (일) 18:00' },
		{ label: '공연장', value: '예스24 라이브홀 (서울 광진구)' },
		{ label: '선택 좌석', value: '1층 VIP A구역 3열 12번, 13번 (2매)' },
		{ label: '예매자', value: '김인디' },
		{ label: '수령 방법', value: '모바일 QR 티켓 (입장 2시간 전 활성화)' },
		{ label: '티켓 금액', value: '260,000원' },
		{ label: '예매 수수료', value: '4,000원' },
		{ label: '결제 수단', value: '현대카드 (일시불)' },
		{ label: '결제 일시', value: '2026-11-30 13:15' },
		{ label: '결제 상태', value: '승인 완료' }
	];

	  let sent = $state(false);
  let button = $state<HTMLButtonElement>();

	// ── BorderBeam 전체 화면 오버레이 제어 상태 ──
	let beamSize = $state<'sm' | 'md' | 'line' | 'pulse-outside' | 'pulse-inner'>('md');
	let beamColorVariant = $state<'colorful' | 'mono' | 'ocean' | 'sunset'>('colorful');
	let beamTheme = $state<'dark' | 'light' | 'auto'>('dark');
	let beamBorderRadius = $state(0);
	let beamStaticColors = $state(false);
	let beamActive = $state(true);
	let beamStrength = $state(1);
	let beamDuration = $state(1.96);
	let beamBrightness = $state(1.3);
	let beamSaturation = $state(1.2);
	let beamHueRange = $state(30);
</script>


<svelte:head>
	<title>Album Item Showcase (/test)</title>
</svelte:head>

<!-- 화면 전체를 감싸는 클릭 통과형 BorderBeam 오버레이 -->
<div class="beam-fullscreen-overlay" aria-hidden="true">
	<BorderBeam
		size={beamSize}
		colorVariant={beamColorVariant}
		theme={beamTheme}
		borderRadius={beamBorderRadius}
		staticColors={beamStaticColors}
		active={beamActive}
		strength={beamStrength}
		duration={beamDuration}
		brightness={beamBrightness}
		saturation={beamSaturation}
		hueRange={beamHueRange}
		style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
	>
		<div class="beam-fullscreen-slot" style:border-radius="{beamBorderRadius}px"></div>
	</BorderBeam>
</div>

<div class="test-page">
	<header class="test-header">
		<h1>Album Item Showcase</h1>
		<p>PC · 모바일 앨범 아이템 모든 케이스(단독 · 다중 LP · LP/CD/카세트 조합 · 부분/전체 품절 · 폴백 · 스켈레톤)</p>
		{#if lastClicked}
			<p class="test-clicked">마지막 클릭: <strong>{lastClicked}</strong></p>
		{/if}
	</header>

	<!-- 0-0. distortion-waves (rainbow) 데모 -->
	<section class="test-section">
		<div class="queue-preview-bar">
			<h2 class="section-title">DistortionWave (distortion-waves React Bridge)</h2>
			<div class="queue-preview-controls">
				<button
					type="button"
					class="preview-pill"
					class:is-active={waveSent}
					onclick={() => (waveSent = !waveSent)}
				>
					{waveSent ? '되돌리기' : '결제 파동 실행'}
				</button>
			</div>
		</div>

		<div class="wave-demo-wrap">
			<DistortionWave
				revealed={waveSent}
				source={waveButton}
				type="horizontal"
				palette="green"
				style={{ borderRadius: 24, overflow: 'hidden' }}
			>
				<div class="wave-card-face is-front">
					<span class="wave-eyebrow">결제 대기</span>
					<strong class="wave-title">2026 INDIG 단독 콘서트</strong>
					<p class="wave-desc">VIP석 2매 · 264,000원</p>
				</div>

				{#snippet revealedContent()}
					<div class="wave-card-face is-back">
						<span class="wave-eyebrow is-done">결제 완료</span>
						<strong class="wave-title">예매가 확정되었습니다</strong>
						<p class="wave-desc">주문번호 INDIG-20261130-0015</p>
					</div>
				{/snippet}

				{#snippet overlay()}
					<div class="wave-overlay-bar">
						<button
							bind:this={waveButton}
							type="button"
							class="wave-action-btn"
							onclick={() => (waveSent = !waveSent)}
						>
							{waveSent ? '다시 확인하기' : '264,000원 결제하기'}
						</button>
					</div>
				{/snippet}
			</DistortionWave>
		</div>
	</section>

	<!-- 0-0B. BorderBeam (border-beam React Bridge) 실시간 제어판 -->
	<section class="test-section">
		<div class="queue-preview-bar">
			<h2 class="section-title">BorderBeam Fullscreen Overlay Controls</h2>
			<div class="queue-preview-controls">
				<button
					type="button"
					class="preview-pill"
					class:is-active={beamActive}
					onclick={() => (beamActive = !beamActive)}
				>
					active: {beamActive ? 'ON' : 'OFF'}
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={beamStaticColors}
					onclick={() => (beamStaticColors = !beamStaticColors)}
				>
					staticColors: {beamStaticColors ? 'ON' : 'OFF'}
				</button>
			</div>
		</div>

		<div class="beam-control-panel">
			<div class="beam-control-group">
				<span class="beam-control-label">size</span>
				<div class="queue-preview-controls">
					{#each ['sm', 'md', 'line', 'pulse-outside', 'pulse-inner'] as v (v)}
						<button
							type="button"
							class="preview-pill"
							class:is-active={beamSize === v}
							onclick={() => (beamSize = v as typeof beamSize)}
						>
							{v}
						</button>
					{/each}
				</div>
			</div>

			<div class="beam-control-group">
				<span class="beam-control-label">colorVariant</span>
				<div class="queue-preview-controls">
					{#each ['colorful', 'mono', 'ocean', 'sunset'] as v (v)}
						<button
							type="button"
							class="preview-pill"
							class:is-active={beamColorVariant === v}
							onclick={() => (beamColorVariant = v as typeof beamColorVariant)}
						>
							{v}
						</button>
					{/each}
				</div>
			</div>

			<div class="beam-control-group">
				<span class="beam-control-label">theme</span>
				<div class="queue-preview-controls">
					{#each ['dark', 'light', 'auto'] as v (v)}
						<button
							type="button"
							class="preview-pill"
							class:is-active={beamTheme === v}
							onclick={() => (beamTheme = v as typeof beamTheme)}
						>
							{v}
						</button>
					{/each}
				</div>
			</div>

			<div class="beam-sliders-grid">
				<label class="beam-slider-item">
					<span>borderRadius: <strong>{beamBorderRadius}px</strong></span>
					<input type="range" min="0" max="48" step="1" bind:value={beamBorderRadius} />
				</label>
				<label class="beam-slider-item">
					<span>strength: <strong>{beamStrength.toFixed(2)}</strong></span>
					<input type="range" min="0" max="1" step="0.05" bind:value={beamStrength} />
				</label>
				<label class="beam-slider-item">
					<span>duration: <strong>{beamDuration.toFixed(2)}s</strong></span>
					<input type="range" min="0.5" max="6" step="0.05" bind:value={beamDuration} />
				</label>
				<label class="beam-slider-item">
					<span>brightness: <strong>{beamBrightness.toFixed(2)}</strong></span>
					<input type="range" min="0.4" max="2.5" step="0.05" bind:value={beamBrightness} />
				</label>
				<label class="beam-slider-item">
					<span>saturation: <strong>{beamSaturation.toFixed(2)}</strong></span>
					<input type="range" min="0" max="2.5" step="0.05" bind:value={beamSaturation} />
				</label>
				<label class="beam-slider-item">
					<span>hueRange: <strong>{beamHueRange}°</strong></span>
					<input type="range" min="0" max="180" step="5" bind:value={beamHueRange} />
				</label>
			</div>
		</div>
	</section>

	<!-- 0-A. 입장 QR 버튼 & 다이얼로그 프리뷰 -->
	<section class="test-section">
		<div class="queue-preview-bar">
			<h2 class="section-title">Entry QR Button &amp; Dialog Preview</h2>
			<div class="queue-preview-controls">
				{#each ['AVAILABLE', 'NOT_OPEN', 'CHECKED_IN', 'CLOSED'] as st (st)}
					<button
						type="button"
						class="preview-pill"
						class:is-active={qrPreviewStatus === st}
						onclick={() => (qrPreviewStatus = st as QrDialogEntryStatus)}
					>
						{st}
					</button>
				{/each}
			</div>
		</div>

		<div class="qr-preview-stage">
			<div class="qr-preview-buttons">
				<div class="qr-btn-sample">
					<span class="case-tag">공연 상세 QR 버튼 (FdButton)</span>
					<div
						class="qr-fd-wrap"
						role="presentation"
						onpointerenter={(e) => {
							if (e.pointerType !== 'touch') qrFdHovered = true;
						}}
						onpointerleave={() => {
							qrFdHovered = false;
						}}
					>
						<FdButton
							setting={QR_FD_BTN_SETTING}
							class="test-qr-fd-btn"
							aria-label="입장 QR 다이얼로그 열기"
							onclick={openPreviewQrDialog}
						>
							<QrCodeIcon size={20} strokeWidth={1.9} hovered={qrFdHovered} />
						</FdButton>
					</div>
				</div>

				<div class="qr-btn-sample">
					<span class="case-tag">마이페이지 티켓 카드 QR 버튼</span>
					<button
						type="button"
						class="test-ticket-qr-btn"
						aria-label="입장 QR 다이얼로그 열기"
						onpointerenter={(e) => {
							if (e.pointerType !== 'touch') qrCardHovered = true;
						}}
						onpointerleave={() => {
							qrCardHovered = false;
						}}
						onclick={openPreviewQrDialog}
					>
						<QrCodeIcon size={17} strokeWidth={1.9} hovered={qrCardHovered} />
					</button>
				</div>

				<button type="button" class="qr-open-text-btn" onclick={openPreviewQrDialog}>
					전체화면 QR 다이얼로그 열기 ({qrPreviewStatus})
				</button>
			</div>

			<div class="qr-inline-demo">
				<div class="qr-inline-squircle">
					<QrCanvas token={PREVIEW_QR_TOKEN} size={200} />
				</div>
				<dl class="qr-inline-metrics">
					{#each PREVIEW_SEAT_METRICS as metric (metric.label)}
						<div class="qr-inline-metric">
							<dt>{metric.label}</dt>
							<dd>{metric.value}</dd>
						</div>
					{/each}
				</dl>
			</div>
		</div>
	</section>

	<!-- 0. 콘서트 예매 대기열 프리뷰 -->
	<section class="test-section">
		<div class="queue-preview-bar">
			<h2 class="section-title">Concert Booking Queue Preview (BookingMainStep · phase="queue")</h2>
			<div class="queue-preview-controls">
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewQueueState === 'WAITING'}
					onclick={() => (previewQueueState = 'WAITING')}
				>
					WAITING
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewQueueState === 'SOLD_OUT'}
					onclick={() => (previewQueueState = 'SOLD_OUT')}
				>
					SOLD_OUT
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewQueueState === 'EXPIRED'}
					onclick={() => (previewQueueState = 'EXPIRED')}
				>
					EXPIRED
				</button>

				{#if previewQueueState === 'WAITING'}
					<label class="rank-slider">
						<span>순번: {previewQueueRank}</span>
						<input type="range" min="1" max={previewQueueTotal} bind:value={previewQueueRank} />
					</label>
				{/if}
			</div>
		</div>

		<div class="queue-preview-frame">
			<BookingMainStep
				mobile={false}
				phase="queue"
				lockDocumentScroll={false}
				errorMessage={null}
				concert={MOCK_BOOKING_CONCERT}
				selectedSession={MOCK_BOOKING_CONCERT.sessions[0]}
				selectedSessionId={7}
				queueStatus={previewQueueStatus}
				seatMap={null}
				isLoadingSeats={false}
				activeFloorId=""
				selectedSeats={[]}
				selectedSeatIds={EMPTY_SEAT_SET}
				maxSeats={4}
				totalPrice={0}
				isCreatingBooking={false}
				pendingBooking={null}
				remainingSec={null}
				isCancellingHold={false}
				isMountingWidget={false}
				isWidgetReady={false}
				widgetError={null}
				isRequestingPayment={false}
				onSelectFloor={() => {}}
				onChangeSession={() => {}}
				onToggleSeat={() => {}}
				onRemoveSeat={() => {}}
				onRefreshSeats={() => {}}
				onCreateBooking={() => {}}
				onRequestPayment={() => {}}
				onRetryWidget={() => {}}
				onReturnToSeats={() => {}}
				onGoBack={() => {
					lastClicked = '[Queue Preview] 공연 상세로 돌아가기';
				}}
			/>
		</div>
	</section>

	<!-- 0-2. 결제 승인/완료/실패 결과 프리뷰 -->
	<section class="test-section">
		<div class="queue-preview-bar">
			<h2 class="section-title">Payment Result Preview (PaymentResultView)</h2>
			<div class="queue-preview-controls">
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewPaymentStatus === 'confirming'}
					onclick={() => (previewPaymentStatus = 'confirming')}
				>
					승인 중
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewPaymentStatus === 'succeeded'}
					onclick={() => (previewPaymentStatus = 'succeeded')}
				>
					결제 완료
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewPaymentStatus === 'failed'}
					onclick={() => (previewPaymentStatus = 'failed')}
				>
					결제 실패
				</button>
				<button
					type="button"
					class="preview-pill"
					class:is-active={previewPaymentMobile}
					onclick={() => (previewPaymentMobile = !previewPaymentMobile)}
				>
					모바일 뷰
				</button>
			</div>
		</div>

		<div class="payment-preview-frame" class:is-mobile={previewPaymentMobile}>
			<PaymentResultView
				mobile={previewPaymentMobile}
				status={previewPaymentStatus}
				payment={previewPaymentStatus === 'failed' ? null : MOCK_PAYMENT_VIEW}
				orderName="2026 INDIG 단독 콘서트 · VIP석 2매"
				amount={264000}
				orderRef="INDIG-20261130-0015"
				receiptRows={MOCK_PAYMENT_RECEIPT_ROWS}
				errorCode={previewPaymentStatus === 'failed' ? 'PAY_PROCESS_CANCELED' : null}
				errorMessage={previewPaymentStatus === 'failed'
					? '사용자에 의해 결제가 취소되었거나 승인에 실패했습니다.'
					: null}
				onRetryConfirm={() => {
					lastClicked = '[Payment Preview] 승인 재시도';
				}}
				onGoToOrders={() => {
					lastClicked = '[Payment Preview] 예매/주문 내역으로 이동';
				}}
				onGoToCart={() => {
					lastClicked = '[Payment Preview] 장바구니로 이동';
				}}
				onGoToCheckout={() => {
					lastClicked = '[Payment Preview] 다시 결제하기';
				}}
				onGoHome={() => {
					lastClicked = '[Payment Preview] 홈으로 이동';
				}}
			/>
		</div>
	</section>

	<!-- 1. PC 앨범 아이템 -->
	<section class="test-section">
		<h2 class="section-title">PC Album Items (Hover 테스트)</h2>
		<div class="pc-grid">
			{#each SAMPLE_GROUPS as item (item.group.key)}
				<div class="pc-case">
					<span class="case-tag">{item.tag}</span>
					<PcAlbumItem
						group={item.group}
						interactive={true}
						onSelect={({ group }) => {
							lastClicked = `[PC] ${group.title} (${group.artistName})`;
						}}
					/>
				</div>
			{/each}

			<div class="pc-case">
				<span class="case-tag">11. PC 스켈레톤</span>
				<PcAlbumSkeleton index={0} />
			</div>
		</div>
	</section>

	<!-- 2. 모바일 앨범 아이템 (390px 모바일 폭 프리뷰 · 스크롤 등장/퇴장 테스트) -->
	<section class="test-section">
		<h2 class="section-title">Mobile Album Items (390px 폭 · 스크롤 애니메이션 확인)</h2>
		<div class="mobile-preview-frame">
			{#each SAMPLE_GROUPS as item (item.group.key)}
				<div class="mb-case">
					<span class="case-tag">{item.tag}</span>
					<MbAlbumItem
						group={item.group}
						interactive={true}
						onSelect={({ group }) => {
							lastClicked = `[Mobile] ${group.title} (${group.artistName})`;
						}}
					/>
				</div>
			{/each}

			<div class="mb-case">
				<span class="case-tag">11. Mobile 스켈레톤</span>
				<MbAlbumSkeleton index={0} />
			</div>
		</div>
	</section>
</div>

<style>
	.test-page {
		min-height: 100dvh;
		max-width: var(--content-max-width);
		margin: 0 auto;
		padding: 2.5rem var(--content-padding-x) 6rem;
		box-sizing: border-box;
		color: var(--fg);
	}

	.test-header {
		margin-bottom: 2.5rem;
		padding-bottom: 1.25rem;
		border-bottom: var(--thin-border);
	}

	.test-header h1 {
		margin: 0;
		font-size: 1.75rem;
		font-weight: var(--fw-extrabold);
		color: var(--white);
		letter-spacing: -0.02em;
	}

	.test-header p {
		margin: 0.45rem 0 0;
		font-size: 0.9rem;
		color: var(--muted);
	}

	.test-clicked {
		color: var(--fg) !important;
	}

	.test-section {
		margin-bottom: 4rem;
	}

	.section-title {
		margin: 0 0 1.5rem;
		font-size: 1.12rem;
		font-weight: var(--fw-bold);
		color: var(--white);
	}

	.queue-preview-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-bottom: 1rem;
	}

	.queue-preview-bar .section-title {
		margin: 0;
	}

	.queue-preview-controls {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	.preview-pill {
		height: 30px;
		padding: 0 0.7rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 0.78rem;
		cursor: pointer;
	}

	.preview-pill.is-active {
		background: var(--white);
		border-color: var(--white);
		color: var(--bg);
		font-weight: var(--fw-semibold);
	}

	.rank-slider {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.78rem;
		color: var(--muted);
		margin-left: 0.35rem;
	}

	.queue-preview-frame {
		position: relative;
		height: 520px;
		border: var(--thin-border);
		border-radius: 18px;
		background: var(--bg);
		overflow: hidden;
		transform: translateZ(0);
	}

	.queue-preview-frame :global(.booking-overlay) {
		position: relative;
		inset: auto;
		z-index: 1;
		height: 100%;
	}

	.payment-preview-frame {
		position: relative;
		min-height: 460px;
		border: var(--thin-border);
		border-radius: 18px;
		background: var(--bg);
		padding: 1.5rem;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		transform: translateZ(0);
	}

	.payment-preview-frame.is-mobile {
		max-width: 410px;
		height: 680px;
		margin: 0 auto;
		padding: 0;
	}

	.payment-preview-frame :global(.result-page.is-fullscreen-wave) {
		position: relative;
		inset: auto;
		width: 100%;
		height: 100%;
		min-height: 680px;
	}

	.wave-demo-wrap {
		display: flex;
		justify-content: center;
		padding: 1rem 0;
	}

	.wave-card-face {
		min-height: 240px;
		padding: 2rem 1.75rem 5.25rem;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0.45rem;
		background: var(--surface);
		color: var(--white);
	}

	.wave-card-face.is-back {
		background: var(--surface-1);
	}

	.wave-eyebrow {
		font-size: 0.78rem;
		font-weight: var(--fw-semibold);
		color: var(--muted);
	}

	.wave-eyebrow.is-done {
		color: var(--white-2);
	}

	.wave-title {
		font-size: 1.25rem;
		font-weight: var(--fw-bold);
	}

	.wave-desc {
		margin: 0;
		font-size: 0.9rem;
		color: var(--muted);
	}

	.wave-overlay-bar {
		position: absolute;
		left: 1.5rem;
		right: 1.5rem;
		bottom: 1.25rem;
		display: flex;
		justify-content: flex-end;
	}

	.wave-action-btn {
		height: 40px;
		padding: 0 1.15rem;
		border: none;
		border-radius: 12px;
		background: var(--white);
		color: var(--bg);
		font: inherit;
		font-size: 0.86rem;
		font-weight: var(--fw-bold);
		cursor: pointer;
	}

	.qr-preview-stage {
		border: var(--thin-border);
		border-radius: 18px;
		background: var(--surface-dim);
		padding: 1.75rem;
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 2rem;
	}

	.qr-preview-buttons {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1.25rem;
	}

	.qr-btn-sample {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.qr-fd-wrap {
		display: inline-flex;
	}

	.qr-fd-wrap :global(.fd-wrap) {
		margin: -6px;
	}

	.qr-fd-wrap :global(.fd-btn.test-qr-fd-btn) {
		width: 48px;
		height: 48px;
		padding: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.test-ticket-qr-btn {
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

	.test-ticket-qr-btn:hover {
		background: var(--surface-3);
		border-color: color-mix(in srgb, var(--white) 26%, transparent);
	}

	.test-ticket-qr-btn:active {
		transform: scale(0.95);
	}

	.qr-open-text-btn {
		height: 36px;
		padding: 0 1rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white);
		font: inherit;
		font-size: 0.82rem;
		font-weight: var(--fw-semibold);
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.qr-open-text-btn:hover {
		background: var(--surface-3);
	}

	.qr-inline-demo {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.15rem;
	}

	.qr-inline-squircle {
		padding: 14px;
		border-radius: 26px;
		background: var(--white);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-shadow: 0 16px 36px rgba(0, 0, 0, 0.35);
	}

	.qr-inline-metrics {
		margin: 0;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		gap: 1.75rem;
	}

	.qr-inline-metric {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.2rem;
	}

	.qr-inline-metric dt {
		font-size: 0.72rem;
		color: var(--muted);
	}

	.qr-inline-metric dd {
		margin: 0;
		font-size: 1.05rem;
		font-weight: var(--fw-bold);
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.pc-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
		column-gap: 2rem;
		row-gap: 3.5rem;
		padding-top: 1.75rem;
	}

	.beam-control-panel {
		padding: 1.25rem;
		border-radius: 16px;
		background: var(--surface-2);
		border: 1px solid color-mix(in srgb, var(--white) 8%, transparent);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.beam-control-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.65rem 1rem;
	}

	.beam-control-label {
		min-width: 92px;
		font-size: 0.78rem;
		font-weight: var(--fw-bold);
		color: var(--muted);
	}

	.beam-sliders-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
		gap: 0.85rem 1.25rem;
		padding-top: 0.25rem;
	}

	.beam-slider-item {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.78rem;
		color: var(--muted);
	}

	.beam-slider-item strong {
		color: var(--white);
		font-variant-numeric: tabular-nums;
	}

	.beam-fullscreen-overlay {
		position: fixed;
		inset: 0;
		z-index: 90;
		pointer-events: none;
	}

	.beam-fullscreen-slot {
		width: 100%;
		height: 100%;
		pointer-events: none;
	}

	.pc-case {
		display: flex;
		flex-direction: column;
		gap: 1.6rem;
	}

	.case-tag {
		display: inline-block;
		font-size: 0.74rem;
		font-weight: var(--fw-medium);
		color: var(--muted);
		letter-spacing: -0.01em;
	}

	.mobile-preview-frame {
		width: 100%;
		max-width: 390px;
		padding: 1rem;
		border-radius: 18px;
		border: var(--thin-border);
		background: var(--bg);
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.mb-case {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}
</style>
