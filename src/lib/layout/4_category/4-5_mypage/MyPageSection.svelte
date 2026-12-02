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
				void ctrl.accountCtrl.load(rev > 0);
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

	// 마이페이지 첫 진입 후 유휴 시간에 하위 라우트 청크 + 나머지 파트 목록 데이터를 백그라운드 프리로드
	$effect(() => {
		if (!active || didPreloadSubParts) return;
		didPreloadSubParts = true;

		const timer = setTimeout(() => {
			for (const routeId of MYPAGE_SUB_ROUTE_IDS) {
				void preloadCode(routeId);
			}
			void ctrl.accountCtrl.load();
			void ctrl.collectionCtrl.load();
			void ctrl.orderCtrl.load();
			void ctrl.ticketCtrl.load();
			void ctrl.addressCtrl.load();
		}, 300);

		return () => clearTimeout(timer);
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
		<PcMyPageSection {ctrl} />
	{/if}
</section>

<style>
	.mypage-section-root {
		width: 100%;
	}
</style>
