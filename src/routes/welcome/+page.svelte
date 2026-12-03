<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import {
		WelcomeArtistSection,
		WelcomeFinishingOverlay,
		WelcomePageController,
		type WelcomeStep
	} from '#lib/dedicated/welcome';

	const ctrl = new WelcomePageController();

	// URL 파라미터 기반 단계 판별 (기본: 'artists', ?step=terms 일 때 약관 동의 단계)
	const step = $derived<WelcomeStep>(
		page.url.searchParams.get('step') === 'terms' ? 'terms' : 'artists'
	);

	onMount(() => {
		void ctrl.init();
	});

	onDestroy(() => {
		ctrl.dispose();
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
		{step}
		artists={ctrl.feed.items}
		selectedIds={ctrl.selectedIds}
		searchQuery={ctrl.feed.searchQuery}
		termsList={ctrl.termsList}
		bind:agreements={ctrl.agreements}
		bind:introDone={ctrl.introDone}
		isSubmitting={ctrl.isSubmitting}
		feed={ctrl.feed}
		lastInsertion={ctrl.feed.lastInsertion}
		emptyTitle={ctrl.feed.emptyTitle}
		emptyDescription={ctrl.feed.emptyDescription}
		onSearchChange={ctrl.handleSearchChange}
		onToggleArtist={ctrl.toggleArtist}
		onResetSelection={ctrl.resetSelection}
		onComplete={ctrl.proceedToTerms}
		onBackToArtists={ctrl.backToArtists}
		onSubmitTerms={ctrl.submit}
		onCancelSignup={ctrl.cancel}
	/>

	{#if ctrl.isCompleting}
		<WelcomeFinishingOverlay />
	{/if}
{:else}
	<div class="welcome-boot-screen" aria-hidden="true"></div>
{/if}

<style>
	.welcome-boot-screen {
		min-height: 100dvh;
		width: 100%;
		background-color: var(--bg);
	}
</style>
