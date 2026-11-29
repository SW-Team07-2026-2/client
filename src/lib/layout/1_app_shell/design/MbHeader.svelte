<script lang="ts">
	interface Props {
		hidden?: boolean;
		scrolled?: boolean;
		logoHiddenForSplash?: boolean;
		logoSvgEl?: SVGSVGElement | undefined;
		onLogoClick?: () => void;
	}

	let {
		hidden = false,
		scrolled = false,
		logoHiddenForSplash = false,
		logoSvgEl = $bindable(undefined),
		onLogoClick
	}: Props = $props();
</script>

<!-- 모바일 상단 고정 블러 헤더 (좌/우는 단일 공유 액터가 안착하는 도크 슬롯, 순수 렌더링) -->
<header
	class="mobile-top-header"
	class:is-hidden={hidden}
	class:is-scrolled={scrolled}
	aria-hidden={hidden || undefined}
	inert={hidden || undefined}
>
	<!-- 좌측: 단일 Bot 액터 도크 슬롯 -->
	<div class="header-left">
		<div class="header-actor-slot" data-shell-anchor="left-from" aria-hidden="true"></div>
	</div>

	<!-- 중앙: 로고 -->
	<div class="header-center">
		<button
			type="button"
			class="logo-wrap"
			class:is-splash-hidden={logoHiddenForSplash}
			data-ai-target="nav-home"
			onclick={() => onLogoClick?.()}
			aria-label="맨 위로 이동"
		>
			<svg
				bind:this={logoSvgEl}
				class="logo-svg"
				viewBox="0 0 878 231"
				fill="none"
				xmlns="http://www.w3.org/2000/svg"
				aria-hidden="true"
			>
				<path
					d="M4.12412e-06 23.1034C-0.00563395 0.00939597 23.0994 0.00375366 23.0994 0.00375366C23.0994 0.00375366 46.1934 0.00956394 46.1988 23.1034C46.2043 46.1971 46.2101 184.795 46.1988 207.9C46.1876 231.005 23.0994 231 23.0994 231C23.0994 231 -0.0112708 231.005 4.12412e-06 207.9C0.011279 184.795 0.0056422 46.1973 4.12412e-06 23.1034Z"
					fill="currentColor"
				/>
				<path
					d="M577.496 23.0996C577.49 0.0056423 600.595 0 600.595 0C600.595 0 623.689 0.00581028 623.695 23.0996C623.7 46.1934 623.706 184.791 623.695 207.896C623.683 231.002 600.595 230.996 600.595 230.996C600.595 230.996 577.485 231.002 577.496 207.896C577.507 184.791 577.501 46.1936 577.496 23.0996Z"
					fill="currentColor"
				/>
				<path
					d="M831.59 23.0996C831.59 23.0996 831.59 46.1992 854.689 46.1992C877.789 46.1992 877.789 69.2988 877.789 69.2988C877.789 69.2988 877.789 92.3984 854.689 92.3984C831.59 92.3984 831.59 69.2988 831.59 69.2988C831.59 69.2988 831.59 46.1992 808.491 46.1992C785.391 46.1992 716.093 46.1992 716.093 46.1992C716.093 46.1992 692.993 46.1992 692.993 69.2988V161.697C692.993 184.797 716.093 184.797 716.093 184.797H808.491L820.04 184.797C820.04 184.797 831.59 184.797 831.59 173.247C831.59 161.697 820.04 161.697 820.04 161.697L808.491 161.697C808.491 161.697 785.391 161.697 785.391 138.598C785.391 115.498 808.491 115.498 808.491 115.498H854.689C854.689 115.498 877.789 115.498 877.789 138.598V161.697V184.797C877.789 184.797 877.789 207.896 854.689 207.896C834.518 207.896 831.59 230.996 808.491 230.996C772.407 230.996 716.093 230.996 716.093 230.996C716.093 230.996 692.993 230.996 692.993 207.896C692.993 190.572 680 186.241 673.503 185.158L666.285 184.436C659.788 183.353 646.795 179.022 646.795 161.697V69.2988C646.795 51.9741 659.788 47.6429 666.285 46.5601L673.503 45.8383C680 44.7555 692.993 40.4243 692.993 23.0996C692.993 0 716.093 2.03952e-07 716.093 2.03952e-07C716.093 2.03952e-07 772.407 5.22546e-07 808.491 2.03952e-07C831.59 0 831.59 23.0996 831.59 23.0996Z"
					fill="currentColor"
				/>
				<path
					d="M69.3098 69.2993C69.3108 46.1998 92.4093 46.1998 92.4093 46.1998C92.4093 46.1998 115.51 46.1998 115.509 23.1002C115.508 0.000556245 138.608 0.000557265 138.608 0.000557265C138.608 0.000557265 207.906 -0.000696581 231.006 0.000557265C254.106 0.00181111 254.105 23.1002 254.105 23.1002C254.105 23.1002 254.105 46.2023 277.205 46.1998C300.304 46.1973 300.304 69.2993 300.304 69.2993C300.304 69.2993 300.304 184.797 300.304 207.897C300.304 230.997 277.205 230.997 277.205 230.997C277.205 230.997 254.105 230.997 254.105 207.897C254.105 184.797 254.105 92.3977 254.105 69.2993C254.105 46.201 231.006 46.1998 231.006 46.1998H138.608C138.608 46.1998 115.51 46.1998 115.509 69.2993C115.508 92.3989 115.509 184.797 115.509 207.897C115.509 230.997 92.4093 230.997 92.4093 230.997C92.4093 230.997 69.3086 230.997 69.3098 207.897C69.3111 184.797 69.3088 92.3989 69.3098 69.2993Z"
					fill="currentColor"
				/>
				<path
					d="M323.403 23.0996C323.403 0 346.502 0 346.502 0H485.099C485.099 0 508.198 0 508.198 23.0996C508.198 46.1992 531.298 46.1992 531.298 46.1992C531.298 46.1992 554.397 46.1992 554.397 69.2988C554.397 92.3984 554.397 138.598 554.397 161.697C554.397 184.797 531.298 184.797 531.298 184.797C531.298 184.797 508.198 184.797 508.198 207.896C508.198 230.996 485.099 230.996 485.099 230.996V184.797C485.099 184.797 508.198 184.797 508.198 161.697C508.198 138.598 508.198 69.2988 508.198 69.2988C508.198 69.2988 508.198 46.1992 485.099 46.1992C461.999 46.1992 392.701 46.1992 392.701 46.1992C392.701 46.1992 369.602 46.1992 369.602 69.2988C369.602 92.3984 369.602 161.697 369.602 161.697C369.602 161.697 369.602 184.797 392.701 184.797C415.801 184.797 485.099 184.797 485.099 184.797V230.996H346.502C346.502 230.996 323.403 230.996 323.403 207.896C323.403 184.797 323.403 46.1992 323.403 23.0996Z"
					fill="currentColor"
				/>
			</svg>
		</button>
	</div>

	<!-- 우측: 단일 BellIcon 액터 도크 슬롯 -->
	<div class="header-right">
		<div class="header-actor-slot" data-shell-anchor="right-from" aria-hidden="true"></div>
	</div>
</header>

<style>
	.mobile-top-header {
		position: sticky;
		top: 0;
		z-index: 50;
		height: 60px;
		width: 100%;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		padding: 0 var(--content-padding-x-mobile);
		box-sizing: border-box;
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		border-bottom: 1px solid transparent;
		transform: translate3d(0, 0, 0);
		will-change: transform;
		transition:
			transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
			border-bottom-color 0.2s ease;
	}

	.mobile-top-header.is-scrolled {
		border-bottom: var(--thin-border);
	}

	.mobile-top-header.is-hidden {
		transform: translate3d(0, -100%, 0);
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.mobile-top-header {
			transition: none;
		}
	}

	.header-left {
		display: flex;
		align-items: center;
		justify-content: flex-start;
		min-width: 0;
	}

	.header-right {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-width: 0;
	}

	.header-actor-slot {
		width: 34px;
		height: 34px;
		flex-shrink: 0;
	}

	.header-center {
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.logo-wrap {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 44px;
		padding: 8px 12px;
		flex-shrink: 0;
		color: var(--white);
		border: none;
		background: transparent;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.logo-wrap.is-splash-hidden {
		opacity: 0;
	}

	.logo-svg {
		view-transition-name: indig-logo;
		display: block;
		height: 28px;
		width: auto;
		aspect-ratio: 878 / 231;
		pointer-events: none;
	}
</style>
