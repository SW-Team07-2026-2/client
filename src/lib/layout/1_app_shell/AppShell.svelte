<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import BellIcon from '#lib/common/design/icon/BellIcon.svelte';
	import { auth } from '#lib/auth';
	import { isMobile } from '#lib/common/logic';
	import { AlertPanel } from '#lib/dedicated/alert';
	import { getRootSplashContext } from '#lib/dedicated/loading';
	import {
		AppShellController,
		MOBILE_NAV_ITEMS,
		type MobileShellPane
	} from './logic/appShell.svelte';
	import {
		AiGhostCursor,
		aiUiDriver,
		Bot,
		ChatBot,
		type BotState,
		type MobileBotBubble
	} from './part/chat_bot';
	import PcHeader from './design/PcHeader.svelte';
	import MbHeader from './design/MbHeader.svelte';
	import MbNavigationBar from './design/MbNavigationBar.svelte';
	import MbShellStage from './design/MbShellStage.svelte';

	interface Props {
		/** 메인 레이아웃(2_main_section)이 들어오는 본문 슬롯 */
		children: Snippet;
		/** true면 모바일 상단 헤더를 스크롤 방향과 무관하게 항상 표시 (상세 페이지 · 결제 플로우 등) */
		mobileHeaderAlwaysVisible?: boolean;
		/** true면 모바일 하단 네비게이션 바를 숨김 (장바구니 · 결제 등 전용 CTA 바 사용 페이지) */
		hideMobileBottomNav?: boolean;
		/** 본문 외 추가 최상위 오버레이 슬롯 */
		overlay?: Snippet;
	}

	let {
		children,
		mobileHeaderAlwaysVisible = false,
		hideMobileBottomNav = false,
		overlay
	}: Props = $props();

	const ctrl = new AppShellController();
	const rootSplash = getRootSplashContext();

	let pcBotOpen = $state(false);
	let botState = $state<BotState>('idle');
	let mobileBotBubble = $state<MobileBotBubble | null>(null);
	let pcLogoWrapEl = $state<HTMLDivElement | undefined>(undefined);
	let mobileLogoSvgEl = $state<SVGSVGElement | undefined>(undefined);
	let mobileBotRef = $state<{ wink?: (side: 'left' | 'right') => void } | null>(null);
	let mobileBellRef = $state<{ ring?: () => void } | null>(null);
	let mobileChatRef = $state<{ triggerReaction?: () => void } | null>(null);

	const mobile = $derived(isMobile.current);
	const isLogoHiddenForSplash = $derived(
		Boolean(rootSplash?.active && !rootSplash.revealed)
	);
	const isMobileHeaderHidden = $derived(
		!mobileHeaderAlwaysVisible && ctrl.isMobileHeaderHidden && !mobileBotBubble
	);

	// 모바일 로그인 상태일 때만 안 읽은 알림 배지(점) 동기화
	$effect(() => {
		const isMb = mobile;
		const loggedIn = auth.isLoggedIn;
		if (!loggedIn) {
			return untrack(() => ctrl.syncMobileAlertBadge(false));
		}
		return untrack(() => ctrl.syncMobileAlertBadge(isMb));
	});

	// SvelteKit shallow routing state 및 직접 /alert 진입과 모바일 3-패널 동기화
	$effect(() => {
		const overlayState = page.state.mobileOverlay;
		const isMb = mobile;
		const path = page.url.pathname;
		untrack(() => {
			ctrl.syncOverlayFromHistoryState(overlayState, isMb, path);
		});
	});

	$effect(() => {
		if (!rootSplash) return;
		if (mobile) {
			if (!mobileLogoSvgEl) return;
			const el = mobileLogoSvgEl;
			rootSplash.setTargetEl(el, 'exact');
			return () => {
				rootSplash.clearTargetEl(el);
			};
		}
		if (!pcLogoWrapEl) return;
		const el = pcLogoWrapEl;
		rootSplash.setTargetEl(el, 'fd-title');
		return () => {
			rootSplash.clearTargetEl(el);
		};
	});

	beforeNavigate((nav) => {
		ctrl.handleBeforeRouteNavigate(
			nav.type === 'popstate',
			nav.from?.url.pathname,
			nav.to?.url.pathname
		);
	});

	afterNavigate((nav) => {
		ctrl.syncAfterNavigate(nav.type === 'popstate');
	});

	$effect(() => {
		const isMb = mobile;
		return untrack(() => ctrl.attachWindowListeners(isMb));
	});

	onMount(() => {
		ctrl.clearStaleOverlayHistoryState();
	});

	function handleMobileBotActorClick(pane: MobileShellPane) {
		const isBusyThinking = botState === 'thinking' || botState === 'talking';
		if (pane === 'center') {
			if (!isBusyThinking) {
				mobileBotRef?.wink?.('right');
				mobileChatRef?.triggerReaction?.();
			}
			ctrl.openMobileOverlay('chatbot');
		} else if (pane === 'left') {
			if (!isBusyThinking) {
				mobileBotRef?.wink?.('left');
				mobileChatRef?.triggerReaction?.();
			}
		}
	}

	function handleMobileBellActorClick(pane: MobileShellPane) {
		mobileBellRef?.ring?.();
		if (pane === 'center') {
			ctrl.openMobileOverlay('notifications');
		}
	}
</script>

<div class="app-shell" class:is-pc={!mobile}>
	{#if mobile}
		<!-- 모바일: 3-패널 수평 슬라이드 무대 + 단일 공유 액터(Bot 1개, BellIcon 1개) -->
		<MbShellStage
			activePane={ctrl.activeMobilePane}
			centerHeaderHidden={isMobileHeaderHidden}
		>
			{#snippet left()}
				<ChatBot
					bind:this={mobileChatRef}
					embedded={true}
					open={ctrl.activeMobilePane === 'left'}
					bind:botState
					bind:mobileBubble={mobileBotBubble}
					onClose={ctrl.closeMobileOverlay}
					onOpen={() => ctrl.openMobileOverlay('chatbot')}
				/>
			{/snippet}

			{#snippet centerHeader()}
				<MbHeader
					hidden={isMobileHeaderHidden}
					scrolled={ctrl.isMobileHeaderScrolled}
					logoHiddenForSplash={isLogoHiddenForSplash}
					bind:logoSvgEl={mobileLogoSvgEl}
					botBubble={ctrl.activeMobilePane === 'center' ? mobileBotBubble : null}
					onBotBubbleClick={() => {
						mobileBotBubble = null;
						ctrl.openMobileOverlay('chatbot');
					}}
					onBotBubbleDismiss={() => {
						mobileBotBubble = null;
					}}
					onLogoClick={ctrl.handleMobileLogoClick}
				/>
			{/snippet}

			{#snippet centerBody()}
				<main class="app-shell-body is-mobile" class:no-bottom-nav={hideMobileBottomNav}>
					{@render children()}
				</main>
			{/snippet}

			{#snippet centerFooter()}
				{#if !hideMobileBottomNav}
					<MbNavigationBar
						items={MOBILE_NAV_ITEMS}
						selectedValue={ctrl.selectedMobileRoute}
						onSelect={ctrl.handleMobileNavSelect}
						onActiveReselect={ctrl.handleMobileActiveReselect}
					/>
				{/if}
			{/snippet}

			{#snippet right()}
				<AlertPanel
					open={ctrl.activeMobilePane === 'right'}
					onClose={ctrl.closeMobileOverlay}
				/>
			{/snippet}

			{#snippet leftActor({ pane })}
				<button
					type="button"
					class="mb-actor-btn is-bot"
					onclick={() => handleMobileBotActorClick(pane)}
					aria-label={pane === 'left' ? 'AI 봇 표정 반응 보기' : 'AI 봇과 대화창 열기'}
				>
					<Bot
						bind:this={mobileBotRef}
						state={botState}
						size={44}
						trackMouse={false}
						disableHoverWave={true}
						activeWave={botState === 'thinking' || botState === 'talking'}
					/>
				</button>
			{/snippet}

			{#snippet rightActor({ pane })}
				<button
					type="button"
					class="mb-actor-btn"
					data-ai-target="nav-alert"
					onclick={() => handleMobileBellActorClick(pane)}
					aria-label={ctrl.hasUnreadAlert ? '읽지 않은 알림 있음' : '알림'}
				>
					<BellIcon bind:this={mobileBellRef} size={22} strokeWidth={2} />
					<span
						class="mb-bell-dot"
						class:is-visible={ctrl.hasUnreadAlert}
						aria-hidden="true"
					></span>
				</button>
			{/snippet}
		</MbShellStage>
	{:else}
		<!-- PC: 상단 고정 헤더 + 본문 + 우측 하단 챗봇 -->
		<PcHeader
			navItems={ctrl.pcNavItems}
			isScrolled={ctrl.isPcHeaderScrolled}
			logoHiddenForSplash={isLogoHiddenForSplash}
			nickname={ctrl.userNickname}
			currentPath={ctrl.currentPathname}
			bind:logoWrapEl={pcLogoWrapEl}
			onNavClick={ctrl.handlePcNavClick}
			onLogout={ctrl.handleLogout}
		/>

		<main class="app-shell-body">
			{@render children()}
		</main>

		<ChatBot bind:open={pcBotOpen} bind:botState />
	{/if}

	{#if overlay}
		{@render overlay()}
	{/if}

	<AiGhostCursor
		visible={aiUiDriver.visible}
		x={aiUiDriver.x}
		y={aiUiDriver.y}
		pressing={aiUiDriver.pressing}
		caption={aiUiDriver.caption}
		ripple={aiUiDriver.ripple}
		highlightRect={aiUiDriver.highlightRect}
		{mobile}
		onStop={aiUiDriver.stop}
	/>
</div>

<style>
	.app-shell {
		min-height: 100dvh;
		width: 100%;
		max-width: 100%;
		display: flex;
		flex-direction: column;
		background-color: var(--bg);
		color: var(--fg);
		overflow-x: clip;
	}

	.app-shell.is-pc {
		min-width: var(--pc-min-width, 630px);
	}

	.app-shell-body {
		flex: 1;
		width: 100%;
	}

	.app-shell-body.is-mobile {
		display: flex;
		flex-direction: column;
		min-height: calc(100dvh - var(--mobile-header-height, 60px));
		box-sizing: border-box;
		padding-bottom: calc(
			var(--mobile-bottom-bar-height, 72px) + 4px + env(safe-area-inset-bottom, 0px)
		);
	}

	.app-shell-body.is-mobile.no-bottom-nav {
		padding-bottom: 0;
	}

	.mb-actor-btn {
		position: relative;
		width: 34px;
		height: 34px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--white);
		overflow: visible;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition: transform 0.15s ease;
		-webkit-tap-highlight-color: transparent;
	}

	.mb-bell-dot {
		position: absolute;
		top: 5px;
		right: 5px;
		width: 7px;
		height: 7px;
		border-radius: 999px;
		background: var(--danger);
		box-shadow: 0 0 0 1.5px var(--bg);
		pointer-events: none;
		opacity: 0;
		transform: scale(0.35);
		transition:
			opacity 0.18s ease,
			transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-bell-dot.is-visible {
		opacity: 1;
		transform: scale(1);
	}

	@media (prefers-reduced-motion: reduce) {
		.mb-bell-dot {
			transition: none;
		}
	}

	.mb-actor-btn:not(.is-bot):active {
		transform: scale(0.92);
	}

	.mb-actor-btn :global(.bot-container) {
		pointer-events: none;
		flex-shrink: 0;
	}
</style>
