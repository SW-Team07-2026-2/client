<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import {
		WelcomeAgreeModal,
		WelcomeArtistSection,
		WelcomeFinishingOverlay,
		WelcomePageController,
		type WelcomeStep
	} from '#lib/dedicated/welcome';

	const ctrl = new WelcomePageController();

	// URL 파라미터 기반 단계 판별 (기본: 'artists', ?step=terms 일 때 약관 모달 오픈)
	const step = $derived<WelcomeStep>(
		page.url.searchParams.get('step') === 'terms' ? 'terms' : 'artists'
	);

	onMount(() => {
		void ctrl.init();
	});

	$effect(() => {
		ctrl.enforceStepGuard(step);
	});
</script>

<svelte:head>
	<title>{step === 'artists' ? 'INDIG - 취향 선택' : 'INDIG - 서비스 이용 동의'}</title>
</svelte:head>

{#if ctrl.allowed}
	<WelcomeArtistSection
		artists={ctrl.visibleArtists}
		bind:selectedIds={ctrl.selectedIds}
		bind:searchQuery={ctrl.searchQuery}
		bind:introDone={ctrl.introDone}
		isSubmitting={ctrl.isSubmitting}
		isLoadingMore={ctrl.isLoadingMore}
		onToggleArtist={ctrl.toggleArtist}
		onAddMore={ctrl.hasNextCatalog ? ctrl.addMoreArtists : undefined}
		onComplete={ctrl.proceedToTerms}
	/>

	{#if step === 'terms' && ctrl.artistsPassed && ctrl.selectedIds.length > 0 && !ctrl.isCompleting}
		<WelcomeAgreeModal
			termsList={ctrl.termsList}
			bind:agreements={ctrl.agreements}
			isSubmitting={ctrl.isSubmitting}
			onBack={ctrl.backToArtists}
			onSubmit={ctrl.submit}
			onCancel={ctrl.cancel}
		/>
	{/if}

	{#if ctrl.isCompleting}
		<WelcomeFinishingOverlay />
	{/if}
{/if}
