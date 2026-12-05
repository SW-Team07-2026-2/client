<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { Tabs, TabsContent, TabsContents } from '#lib/common/design/tabs';
	import LegalFooter from '#lib/common/design/LegalFooter.svelte';
	import { ALERT_ROUTE_PATH, CART_ROUTE_PATH } from '#lib/config/routes';
	import {
		MYPAGE_NAV_GROUPS,
		MYPAGE_ROOT_CHILDREN,
		type MyPageSectionId,
		type MyPageTreeController
	} from './logic/myPageTree.svelte';
	import PcSidebar from './design/PcSidebar.svelte';
	import AccountPart from './design/part/AccountPart.svelte';
	import CollectionPart from './design/part/CollectionPart.svelte';
	import OrderPart from './design/part/OrderPart.svelte';
	import TicketPart from './design/part/TicketPart.svelte';
	import AddressPart from './design/part/AddressPart.svelte';

	interface Props {
		ctrl: MyPageTreeController;
		active?: boolean;
	}

	let { ctrl, active = true }: Props = $props();

	const MYPAGE_SECTION_ORDER = MYPAGE_ROOT_CHILDREN.map((item) => item.id);
	const mountedParts = new SvelteSet<MyPageSectionId>([untrack(() => ctrl.activeSectionId)]);

	$effect.pre(() => {
		mountedParts.add(ctrl.activeSectionId);
	});

	function handlePrefetchSection(id: MyPageSectionId) {
		mountedParts.add(id);
		ctrl.prefetchSection(id);
	}

	// 첫 진입 페인트를 막지 않도록 유휴 시간에 미마운트 파트를 1개씩 순차 마운트
	$effect(() => {
		if (!active || mountedParts.size >= MYPAGE_SECTION_ORDER.length) return;

		let cancelled = false;
		let timer: ReturnType<typeof setTimeout> | null = null;
		let idleHandle: number | null = null;

		const scheduleNext = (delayMs: number) => {
			timer = setTimeout(() => {
				timer = null;
				if (cancelled) return;
				const mountOne = () => {
					if (cancelled) return;
					const nextId = MYPAGE_SECTION_ORDER.find((id) => !mountedParts.has(id));
					if (!nextId) return;
					mountedParts.add(nextId);
					if (mountedParts.size < MYPAGE_SECTION_ORDER.length) {
						scheduleNext(320);
					}
				};
				if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
					idleHandle = (
						window as Window & {
							requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => number;
						}
					).requestIdleCallback(
						() => {
							idleHandle = null;
							mountOne();
						},
						{ timeout: 1000 }
					);
				} else {
					mountOne();
				}
			}, delayMs);
		};

		scheduleNext(260);

		return () => {
			cancelled = true;
			if (timer !== null) clearTimeout(timer);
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

{#snippet renderPart(sectionId: MyPageSectionId)}
	{#if sectionId === 'account'}
		<AccountPart
			email={ctrl.accountCtrl.displayEmail}
			providerLabel={ctrl.accountCtrl.providerLabel}
			followCount={ctrl.accountCtrl.profile?.followCount ?? null}
			collectionCount={ctrl.accountCtrl.profile?.collectionCount ?? null}
			isLoadingProfile={ctrl.accountCtrl.isLoadingProfile}
			profileError={ctrl.accountCtrl.profileError}
			nicknameDraft={ctrl.accountCtrl.nicknameDraft}
			isNicknameDirty={ctrl.accountCtrl.isNicknameDirty}
			nicknameError={ctrl.accountCtrl.nicknameError}
			isSavingNickname={ctrl.accountCtrl.isSavingNickname}
			marketingAgreement={ctrl.accountCtrl.marketingAgreement}
			policyAgreements={ctrl.accountCtrl.policyAgreements}
			isLoadingAgreements={ctrl.accountCtrl.isLoadingAgreements}
			agreementsError={ctrl.accountCtrl.agreementsError}
			isUpdatingMarketing={ctrl.accountCtrl.isUpdatingMarketing}
			termDocs={ctrl.accountCtrl.termDocs}
			loadingTermCodes={ctrl.accountCtrl.loadingTermCodes}
			onResetNickname={ctrl.accountCtrl.resetNicknameDraft}
			onNicknameDraftChange={ctrl.accountCtrl.setNicknameDraft}
			onSaveNickname={ctrl.accountCtrl.saveNickname}
			onToggleMarketing={ctrl.accountCtrl.toggleMarketing}
			onLoadTerm={ctrl.accountCtrl.ensureTermDocument}
			onRetryLoad={() => void ctrl.accountCtrl.load(true)}
			onOpenWithdraw={ctrl.openWithdrawModal}
		/>
	{:else if sectionId === 'collection'}
		<CollectionPart
			mobile={false}
			groups={ctrl.collectionCtrl.groupedAlbums}
			totalCount={ctrl.collectionCtrl.totalCount}
			isLoading={ctrl.collectionCtrl.isLoading}
			isLoadingMore={ctrl.collectionCtrl.isLoadingMore}
			hasNext={ctrl.collectionCtrl.hasNext}
			errorMessage={ctrl.collectionCtrl.errorMessage}
			onSelectAlbum={ctrl.collectionCtrl.selectAlbum}
			onPrefetchAlbum={ctrl.collectionCtrl.prefetchAlbum}
			onLoadMore={() => void ctrl.collectionCtrl.loadMore()}
			onRetry={() => void ctrl.collectionCtrl.load(true)}
			onBrowseAlbums={ctrl.collectionCtrl.browseAlbums}
		/>
	{:else if sectionId === 'order'}
		<OrderPart
			mobile={false}
			orders={ctrl.orderCtrl.orders}
			totalCount={ctrl.orderCtrl.orders.length}
			filterTabs={ctrl.orderCtrl.filterTabs}
			activeFilter={ctrl.orderCtrl.activeFilter}
			detailsById={ctrl.orderCtrl.detailsById}
			loadingDetailIds={ctrl.orderCtrl.loadingDetailIds}
			productsById={ctrl.orderCtrl.productsById}
			expandedOrderId={ctrl.orderCtrl.expandedOrderId}
			highlightedOrderId={ctrl.orderCtrl.highlightedOrderId}
			isLoading={ctrl.orderCtrl.isLoading}
			isLoadingMore={ctrl.orderCtrl.isLoadingMore}
			hasNext={ctrl.orderCtrl.hasNext}
			cancellingOrderId={ctrl.orderCtrl.cancellingOrderId}
			errorMessage={ctrl.orderCtrl.errorMessage}
			onSelectFilter={ctrl.orderCtrl.setFilter}
			onToggleExpand={ctrl.orderCtrl.toggleExpand}
			onCancelOrder={ctrl.orderCtrl.confirmCancel}
			onOpenProduct={ctrl.orderCtrl.openProduct}
			onPrefetchProduct={ctrl.orderCtrl.prefetchProduct}
			onLoadMore={() => void ctrl.orderCtrl.loadMore()}
			onRetry={() => void ctrl.orderCtrl.load(true)}
			onBrowseStore={ctrl.orderCtrl.browseStore}
		/>
	{:else if sectionId === 'ticket'}
		<TicketPart
			mobile={false}
			bookings={ctrl.ticketCtrl.bookings}
			totalCount={ctrl.ticketCtrl.bookings.length}
			filterTabs={ctrl.ticketCtrl.filterTabs}
			activeFilter={ctrl.ticketCtrl.activeFilter}
			detailsById={ctrl.ticketCtrl.detailsById}
			loadingDetailIds={ctrl.ticketCtrl.loadingDetailIds}
			expandedBookingId={ctrl.ticketCtrl.expandedBookingId}
			highlightedBookingId={ctrl.ticketCtrl.highlightedBookingId}
			serverNowMs={ctrl.ticketCtrl.serverNowMs}
			isLoading={ctrl.ticketCtrl.isLoading}
			isLoadingMore={ctrl.ticketCtrl.isLoadingMore}
			hasNext={ctrl.ticketCtrl.hasNext}
			cancellingBookingId={ctrl.ticketCtrl.cancellingBookingId}
			errorMessage={ctrl.ticketCtrl.errorMessage}
			onSelectFilter={ctrl.ticketCtrl.setFilter}
			onToggleExpand={ctrl.ticketCtrl.toggleExpand}
			onOpenEntryQr={ctrl.ticketCtrl.openEntryQr}
			onCancelBooking={ctrl.ticketCtrl.confirmCancel}
			onOpenConcert={ctrl.ticketCtrl.openConcert}
			onPrefetchConcert={ctrl.ticketCtrl.prefetchConcert}
			onLoadMore={() => void ctrl.ticketCtrl.loadMore()}
			onRetry={() => void ctrl.ticketCtrl.load(true)}
			onBrowseConcerts={ctrl.ticketCtrl.browseConcerts}
		/>
	{:else}
		<AddressPart
			mobile={false}
			addresses={ctrl.addressCtrl.addresses}
			isLoading={ctrl.addressCtrl.isLoading}
			errorMessage={ctrl.addressCtrl.errorMessage}
			editingId={ctrl.addressCtrl.editingId}
			label={ctrl.addressCtrl.label}
			shipping={ctrl.addressCtrl.shipping}
			setAsDefault={ctrl.addressCtrl.setAsDefault}
			validationError={ctrl.addressCtrl.validationError}
			isSaving={ctrl.addressCtrl.isSaving}
			isLimitReached={ctrl.addressCtrl.isLimitReached}
			onUpdateLabel={ctrl.addressCtrl.updateLabel}
			onUpdateField={ctrl.addressCtrl.updateField}
			onSearchAddress={ctrl.addressCtrl.searchAddress}
			onToggleDefault={ctrl.addressCtrl.toggleSetAsDefault}
			onStartEdit={ctrl.addressCtrl.startEdit}
			onCancelEdit={ctrl.addressCtrl.cancelEdit}
			onSubmit={() => void ctrl.addressCtrl.submitForm()}
			onDelete={ctrl.addressCtrl.confirmDelete}
			onReorder={(fromIdx, toIdx, commit) => void ctrl.addressCtrl.reorder(fromIdx, toIdx, commit)}
			onNudgePosition={ctrl.addressCtrl.nudgePosition}
			onRetry={() => void ctrl.addressCtrl.load(true)}
		/>
	{/if}
{/snippet}

<!-- PC 전용 마이페이지 섹션: 좌측 Animate UI Docs 스타일 PcSidebar + 우측 공용 Part -->
<div class="pc-mypage-layout">
	<div class="pc-mypage-side">
		<PcSidebar
			groups={MYPAGE_NAV_GROUPS}
			activeSectionId={ctrl.activeSectionId}
			cartHref={CART_ROUTE_PATH}
			alertHref={ALERT_ROUTE_PATH}
			loggingOut={ctrl.loggingOut}
			onSelectSection={ctrl.selectSection}
			onPrefetchSection={handlePrefetchSection}
			onLogout={ctrl.handleLogout}
		/>

		<LegalFooter align="start" class="pc-mypage-legal" />
	</div>

	<div class="pc-mypage-stage">
		<Tabs
			value={ctrl.activeSectionId}
			orientation="vertical"
			order={MYPAGE_SECTION_ORDER}
			class="pc-mypage-tabs"
		>
			<TabsContents class="pc-mypage-tabs-contents">
				{#each MYPAGE_ROOT_CHILDREN as item (item.id)}
					{#if mountedParts.has(item.id) || ctrl.activeSectionId === item.id}
						<TabsContent
							value={item.id}
							keepAlive={true}
							slideDistance={14}
							class="pc-mypage-part-frame"
						>
							{@render renderPart(item.id)}
						</TabsContent>
					{/if}
				{/each}
			</TabsContents>
		</Tabs>
	</div>
</div>

<style>
	.pc-mypage-layout {
		display: grid;
		grid-template-columns: 236px minmax(0, 1fr);
		gap: 1.75rem;
		align-items: start;
		width: 100%;
	}

	.pc-mypage-side {
		position: sticky;
		top: calc(var(--pc-header-height, 70px) + 1.5rem);
		align-self: start;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	:global(.pc-mypage-legal) {
		padding: 0 0.25rem;
	}

	.pc-mypage-stage {
		position: relative;
		z-index: 1;
		min-width: 0;
		min-height: 380px;
		padding: 0.25rem 0.25rem 1.5rem;
	}

	/* 세로 전환 탭이므로 가로 clip을 해제해 보유 음반 호버 시 좌·우측이 잘리지 않도록 함 */
	.pc-mypage-stage :global(.pc-mypage-tabs-contents) {
		overflow-x: visible;
	}
</style>
