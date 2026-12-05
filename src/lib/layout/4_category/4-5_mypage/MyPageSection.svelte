<script lang="ts">
	import { untrack } from 'svelte';
	import { preloadCode } from '$app/navigation';
	import { page } from '$app/state';
	import { isMobile } from '#lib/common/logic';
	import type { MainSectionDescriptor } from '../../2_main_section/logic/sectionRegistry';
	import { albumDetailState } from '../4-3_album/logic/albumDetailState.svelte';
	import { MyPageTreeController } from './logic/myPageTree.svelte';
	import PcMyPageSection from './PcMyPageSection.svelte';
	import MbMyPageSection from './MbMyPageSection.svelte';

	interface Props {
		section: MainSectionDescriptor;
		active: boolean;
	}

	let { section, active }: Props = $props();

	const ctrl = new MyPageTreeController(untrack(() => isMobile.current));
	let wasActive = false;
	let didPreloadSubParts = false;
	let lastFocusedTargetKey: string | null = null;

	$effect.pre(() => {
		const isNowActive = active;
		const entering = isNowActive && !wasActive;
		wasActive = isNowActive;
		ctrl.syncFromPathname(page.url.pathname, {
			mobile: isMobile.current,
			enteringFromOtherCategory: entering
		});
	});

	$effect(() => {
		if (!active) return;
		const pathname = page.url.pathname;
		const mobile = isMobile.current;
		untrack(() => {
			ctrl.ensureSubRouteUrl(pathname, mobile);
		});
	});

	$effect(() => {
		// 앨범 상세에서 보유 음반이 변경되었을 때 마이페이지 진입·활성 상태에서 즉시 재조회하도록 추적
		const rev = albumDetailState.collectionRevision;
		if (!active) {
			lastFocusedTargetKey = null;
			return;
		}
		if (isMobile.current && !ctrl.narrowDetailOpen) return;

		const sectionId = ctrl.activeSectionId;
		const rawBookingId = sectionId === 'ticket' ? page.url.searchParams.get('bookingId') : null;
		const rawOrderId = sectionId === 'order' ? page.url.searchParams.get('orderId') : null;

		untrack(() => {
			if (sectionId === 'account') {
				lastFocusedTargetKey = null;
				ctrl.accountCtrl.syncCollectionRevision(rev);
			} else if (sectionId === 'collection') {
				lastFocusedTargetKey = null;
				void ctrl.collectionCtrl.load();
			} else if (sectionId === 'order') {
				const orderId = rawOrderId ? Number(rawOrderId) : NaN;
				if (Number.isInteger(orderId) && orderId > 0) {
					const key = `order:${orderId}`;
					if (lastFocusedTargetKey !== key) {
						lastFocusedTargetKey = key;
						void ctrl.orderCtrl.focusOrder(orderId);
					}
				} else {
					lastFocusedTargetKey = null;
					void ctrl.orderCtrl.load();
				}
			} else if (sectionId === 'ticket') {
				const bookingId = rawBookingId ? Number(rawBookingId) : NaN;
				if (Number.isInteger(bookingId) && bookingId > 0) {
					const key = `ticket:${bookingId}`;
					if (lastFocusedTargetKey !== key) {
						lastFocusedTargetKey = key;
						void ctrl.ticketCtrl.focusBooking(bookingId);
					}
				} else {
					lastFocusedTargetKey = null;
					void ctrl.ticketCtrl.load();
				}
			} else if (sectionId === 'address') {
				lastFocusedTargetKey = null;
				void ctrl.addressCtrl.load();
			}
		});
	});

	$effect(() => {
		const isTicketVisible =
			active && ctrl.activeSectionId === 'ticket' && (!isMobile.current || ctrl.narrowDetailOpen);
		if (!isTicketVisible) {
			untrack(() => ctrl.ticketCtrl.deactivate());
			return;
		}
		untrack(() => ctrl.ticketCtrl.activate());
		return () => {
			ctrl.ticketCtrl.deactivate();
		};
	});

	const MYPAGE_SUB_ROUTE_IDS = [
		'/(user)/mypage/account',
		'/(user)/mypage/collection',
		'/(user)/mypage/order',
		'/(user)/mypage/ticket',
		'/(user)/mypage/address'
	] as const;

	// 가벼운 파트부터 순차 워밍업 (order는 상세 배치 호출이 크므로 마지막에 배치)
	const WARMUP_SECTION_ORDER = ['account', 'address', 'ticket', 'collection', 'order'] as const;

	// 마이페이지 진입 후 유휴 시간에 하위 라우트 청크 + 나머지 파트 데이터를 1개씩 순차 프리로드
	$effect(() => {
		if (!active || didPreloadSubParts) return;

		let cancelled = false;
		let stepTimer: ReturnType<typeof setTimeout> | null = null;
		let idleHandle: number | null = null;

		const scheduleIdle = (cb: () => void, delayMs: number) => {
			stepTimer = setTimeout(() => {
				stepTimer = null;
				if (cancelled) return;
				if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
					idleHandle = (
						window as Window & {
							requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => number;
						}
					).requestIdleCallback(
						() => {
							idleHandle = null;
							if (!cancelled) cb();
						},
						{ timeout: 1200 }
					);
				} else {
					cb();
				}
			}, delayMs);
		};

		let idx = 0;
		const runNextWarmup = () => {
			if (cancelled) return;
			if (idx === 0) {
				for (const routeId of MYPAGE_SUB_ROUTE_IDS) {
					void preloadCode(routeId);
				}
			}
			if (idx >= WARMUP_SECTION_ORDER.length) {
				didPreloadSubParts = true;
				return;
			}
			const target = WARMUP_SECTION_ORDER[idx++];
			ctrl.prefetchSection(target);
			scheduleIdle(runNextWarmup, 420);
		};

		scheduleIdle(runNextWarmup, 380);

		return () => {
			cancelled = true;
			if (stepTimer !== null) clearTimeout(stepTimer);
			if (
				idleHandle !== null &&
				typeof window !== 'undefined' &&
				'cancelIdleCallback' in window
			) {
				(window as Window & { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
					idleHandle
				);
			}
		};
	});
</script>

<!-- 4_category / 4-5_mypage 진입점(Shell): 디바이스 판별에 따라 PcMyPageSection · MbMyPageSection 조립 -->
<section
	class="mypage-section-root"
	data-category="mypage"
	data-node={ctrl.currentId}
	data-active={active ? 'true' : 'false'}
	aria-label={section.label}
>
	{#if isMobile.current}
		<MbMyPageSection {ctrl} {active} />
	{:else}
		<PcMyPageSection {ctrl} {active} />
	{/if}
</section>

<style>
	.mypage-section-root {
		width: 100%;
	}
</style>
