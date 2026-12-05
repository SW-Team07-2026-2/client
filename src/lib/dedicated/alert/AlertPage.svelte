<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { goBackOrFallback, isMobile } from '#lib/common/logic';
	import PcAlertView from './design/pc/PcAlertView.svelte';
	import { AlertController } from './logic/alert.svelte';

	interface Props {
		/** Keep-Alive 파킹 중에는 false, 실제 /alert 활성 시 true */
		active?: boolean;
	}

	let { active = true }: Props = $props();

	const ctrl = new AlertController();
	const mobile = $derived(isMobile.current);
	let hasLoaded = false;
	let wasActive = untrack(() => active);

	$effect(() => {
		const isNowActive = active;
		const isMb = mobile;
		if (isMb) return;

		untrack(() => {
			if (!hasLoaded) {
				hasLoaded = true;
				void ctrl.load();
			} else if (isNowActive && !wasActive) {
				// Keep-Alive 재진입 시 쿨다운을 거쳐 기존 목록을 유지한 채 백그라운드 갱신
				ctrl.refreshIfStale(20_000);
			}
			wasActive = isNowActive;
		});
	});

	onDestroy(() => {
		ctrl.dispose();
	});

	function handleBack() {
		goBackOrFallback('/artist');
	}
</script>

<!-- /alert 라우트 진입점 (PC: 상단 열림 독립 페이지, 모바일: AppShell 우측 패널이 대신 표시됨) -->
{#if !mobile}
	<PcAlertView
		items={ctrl.items}
		loading={ctrl.isLoading}
		loadingMore={ctrl.isLoadingMore}
		hasNext={ctrl.hasNext}
		unreadCount={ctrl.unreadCount}
		errorMessage={ctrl.errorMessage}
		onBack={handleBack}
		onItemClick={ctrl.handleItemClick}
		onMarkAllRead={ctrl.markAllRead}
		onLoadMore={ctrl.loadMore}
	/>
{/if}
