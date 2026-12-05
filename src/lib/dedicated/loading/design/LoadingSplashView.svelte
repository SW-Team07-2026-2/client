<script lang="ts">
	import titleLoadingSvg from '#lib/assets/title-loading.svg?raw';
	import type { SplashPhase } from '../logic/loadingSplash.svelte';

	interface Props {
		phase: SplashPhase;
		logoTransform: string;
		logoEl?: HTMLDivElement | undefined;
	}

	let { phase, logoTransform, logoEl = $bindable(undefined) }: Props = $props();

	// 외부 CSS 번들 다운로드 전에도 즉시 렌더링되도록 핵심 오버레이 스타일을 SSR HTML에 인라인
	const CRITICAL_STYLE_TAG = `<style>
.indig-splash{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;pointer-events:all;user-select:none}
.indig-splash.is-docking,.indig-splash.is-fading{pointer-events:none}
.indig-splash .splash-backdrop{position:absolute;inset:0;background:var(--bg,#070709);opacity:1;transition:opacity .48s cubic-bezier(.22,1,.36,1)}
.indig-splash.is-docking .splash-backdrop,.indig-splash.is-fading .splash-backdrop{opacity:0}
.indig-splash .splash-logo{position:relative;z-index:1;width:min(74vw,24rem);aspect-ratio:886/239;transform-origin:center center;will-change:transform,opacity;transition:transform .6s cubic-bezier(.22,1,.36,1),opacity .18s ease}
.indig-splash.is-fading .splash-logo{opacity:0}
.indig-splash .splash-spinner{position:absolute;z-index:1;top:calc(50% + clamp(3.75rem,10vh,5.5rem));left:50%;transform:translateX(-50%);color:var(--white-2,#fafafa);pointer-events:none;opacity:1;transition:opacity .22s ease}
.indig-splash .splash-spinner-inner{opacity:0;transform:translateY(6px);animation:indig-spinner-in .28s cubic-bezier(.22,1,.36,1) 3.48s forwards}
.indig-splash.is-docking .splash-spinner,.indig-splash.is-fading .splash-spinner{opacity:0}
@keyframes indig-spinner-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
</style>`;
</script>

<svelte:head>
	{@html CRITICAL_STYLE_TAG}
</svelte:head>

<!-- 첫 진입 스플래시 오버레이: SVG 로고 애니메이션 + 로딩 스피너 (순수 렌더링) -->
<div
	class="indig-splash"
	class:is-docking={phase === 'docking'}
	class:is-fading={phase === 'fading'}
	aria-hidden="true"
>
	<div class="splash-backdrop"></div>

	<div bind:this={logoEl} class="splash-logo" style:transform={logoTransform}>
		{@html titleLoadingSvg}
	</div>

	<!-- SSR에 포함해 JS 로드 전에도 SVG 완성 1초 후(3.48s) 순수 CSS로 자동 노출 -->
	<div class="splash-spinner" aria-hidden="true">
		<div class="splash-spinner-inner">
			<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
				<rect width="10" height="10" x="1" y="1" fill="currentColor" rx="1">
					<animate id="SVG7WybndBt" fill="freeze" attributeName="x" begin="3.48s;SVGo3aOUHlJ.end" dur="0.2s" values="1;13" />
					<animate id="SVGVoKldbWM" fill="freeze" attributeName="y" begin="SVGFpk9ncYc.end" dur="0.2s" values="1;13" />
					<animate id="SVGKsXgPbui" fill="freeze" attributeName="x" begin="SVGaI8owdNK.end" dur="0.2s" values="13;1" />
					<animate id="SVG7JzAfdGT" fill="freeze" attributeName="y" begin="SVG28A4To9L.end" dur="0.2s" values="13;1" />
				</rect>
				<rect width="10" height="10" x="1" y="13" fill="currentColor" rx="1">
					<animate id="SVGUiS2jeZq" fill="freeze" attributeName="y" begin="SVG7WybndBt.end" dur="0.2s" values="13;1" />
					<animate id="SVGU0vu2GEM" fill="freeze" attributeName="x" begin="SVGVoKldbWM.end" dur="0.2s" values="1;13" />
					<animate id="SVGOIboFeLf" fill="freeze" attributeName="y" begin="SVGKsXgPbui.end" dur="0.2s" values="1;13" />
					<animate id="SVG14lAaeuv" fill="freeze" attributeName="x" begin="SVG7JzAfdGT.end" dur="0.2s" values="13;1" />
				</rect>
				<rect width="10" height="10" x="13" y="13" fill="currentColor" rx="1">
					<animate id="SVGFpk9ncYc" fill="freeze" attributeName="x" begin="SVGUiS2jeZq.end" dur="0.2s" values="13;1" />
					<animate id="SVGaI8owdNK" fill="freeze" attributeName="y" begin="SVGU0vu2GEM.end" dur="0.2s" values="13;1" />
					<animate id="SVG28A4To9L" fill="freeze" attributeName="x" begin="SVGOIboFeLf.end" dur="0.2s" values="1;13" />
					<animate id="SVGo3aOUHlJ" fill="freeze" attributeName="y" begin="SVG14lAaeuv.end" dur="0.2s" values="1;13" />
				</rect>
			</svg>
		</div>
	</div>
</div>
