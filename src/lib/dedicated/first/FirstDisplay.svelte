<script lang="ts">
	import { onMount, untrack, type Component, type Snippet } from 'svelte';
	import { isMobile } from '#lib/common/logic';
	import { prefersReducedMotion } from '#lib/common/type/spring';
	import { getRootSplashContext } from '#lib/dedicated/loading';
	import { FirstDisplayController } from './logic/firstDisplay.svelte';
	import FirstDisplayView from './design/FirstDisplayView.svelte';
	import type { TopographyProps } from './design/FirstBackground.svelte';

	interface Props {
		children?: Snippet;
	}

	let { children }: Props = $props();

	const ctrl = new FirstDisplayController();
	const rootSplash = getRootSplashContext();
	const shouldRunSplash = rootSplash?.initialSplash ?? false;

	let titleWrapEl = $state<HTMLDivElement | undefined>(undefined);
	let WebglBg = $state<Component<TopographyProps> | null>(null);
	const showSplash = $derived(rootSplash?.active ?? false);
	const titleRevealed = $derived(rootSplash?.revealed ?? true);

	// 고사양 WebGL2 배경(FirstBackground)은 모바일·모션축소 환경에서 번들 다운로드 차단 (동적 임포트)
	$effect(() => {
		if (isMobile.current || prefersReducedMotion()) {
			WebglBg = null;
			return;
		}
		let cancelled = false;
		void import('./design/FirstBackground.svelte').then((mod) => {
			if (!cancelled) {
				WebglBg = mod.default;
			}
		});
		return () => {
			cancelled = true;
		};
	});

	$effect(() => {
		if (!rootSplash) return;
		const el = titleWrapEl;
		rootSplash.setTargetEl(el, 'fd-title');
		return () => {
			rootSplash.clearTargetEl(el);
		};
	});

	$effect(() => {
		const enabled = !children && !showSplash && ctrl.isLoggedIn && ctrl.isVerified;
		return untrack(() => ctrl.scheduleArtistWarmup(enabled));
	});

	onMount(() => {
		document.documentElement.classList.add('no-scrollbar-gutter');
		const detach = ctrl.attachLifecycle(() => Boolean(children));
		return () => {
			document.documentElement.classList.remove('no-scrollbar-gutter');
			detach();
		};
	});
</script>

<FirstDisplayView
	skipIntro={shouldRunSplash}
	{titleRevealed}
	isLoggedIn={ctrl.isLoggedIn}
	nickname={ctrl.nickname}
	isLoading={ctrl.isLoading}
	bind:titleWrapEl
	onContinue={ctrl.continueToArtist}
	onKakaoLogin={ctrl.startKakaoLogin}
	{children}
>
	{#snippet background()}
		{#if WebglBg}
			<WebglBg
				color="#ddd"
				lineCount={17}
				lineWidth={0.7}
				elevation={0.35}
				foreground={0.15}
				tilt={24}
				speed={0.35}
				direction="forward"
				glow={0.85}
				depthOfField={0}
				fog={0.06}
				hoverEffect="light"
				clickEffect="pulse"
				scale={0.85}
				detail={1}
				morph={0.35}
				brightness={1.5}
				opacity={0.87}
				mouseStrength={0.35}
				trail={0.16}
				parallax={1}
			/>
		{/if}
	{/snippet}
</FirstDisplayView>
