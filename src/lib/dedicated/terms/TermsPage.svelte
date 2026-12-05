<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goBackOrFallback } from '#lib/common/logic';
	import TermsPageView from './design/TermsPageView.svelte';
	import { TermsPageController } from './logic/termsPage.svelte';

	const ctrl = new TermsPageController();

	$effect(() => {
		ctrl.setRequestedCode(page.url.searchParams.get('code'));
	});

	onMount(() => {
		void ctrl.load();
	});
</script>

<!-- 약관 전문 열람 진입점(Shell): TermsPageController와 TermsPageView 조립 -->
<TermsPageView
	terms={ctrl.sortedTerms}
	activeTerm={ctrl.activeTerm}
	isLoading={ctrl.isLoading}
	errorMessage={ctrl.errorMessage}
	onSelect={ctrl.selectTerm}
	onRetry={() => void ctrl.load(true)}
	onBack={() => goBackOrFallback('/')}
/>
