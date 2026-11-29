<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { qrDialog } from '#lib/common/logic/qrDialog.svelte';
	import QrDialog from './QrDialog.svelte';

	const active = $derived(qrDialog.current);
	const qrValid = $derived.by(() => {
		void qrDialog.serverNowMs;
		return qrDialog.isQrValid();
	});

	$effect(() => {
		const stateSession = page.state.qrDialogOpen;
		untrack(() => {
			qrDialog.syncFromPageState(stateSession);
		});
	});
</script>

<!-- 전역 QrDialog 뷰포트 (AlertDialogViewport와 동일하게 루트 레이아웃에 1회 마운트) -->
{#if active}
	<QrDialog
		entry={active}
		{qrValid}
		getRemainingMs={qrDialog.getRemainingMs}
		onClose={() => qrDialog.close()}
		onRetry={() => qrDialog.retry()}
	/>
{/if}
