import { goto, pushState } from '$app/navigation';
import { page } from '$app/state';
import { auth } from '#lib/auth';
import { catalogFeed } from '#lib/common/logic';
import { ALERT_ROUTE_PATH, isAlertRoute } from '#lib/config/routes';
import { alertBadge } from '#lib/dedicated/alert/logic/alert.svelte';
import {
	cancelSmoothScroll,
	handleSameRouteScrollTop,
	smoothScrollToTop
} from './scrollToTop';
import {
	attachMobileScrollVisibility,
	mobileScrollVisibility,
	showMobileHeader,
	syncMobileScrollAnchor
} from './mobileScrollVisibility.svelte';

export interface AppShellPcNavItem {
	label: string;
	baseHref: string;
	href: string;
	active: boolean;
}

export interface AppShellMobileNavItem {
	label: string;
	value: string;
	icon: 'artist' | 'concert' | 'album' | 'goods' | 'mypage';
}

export type MobileShellPane = 'left' | 'center' | 'right';
export type MobileOverlayKind = 'chatbot' | 'notifications' | null;

const PC_NAV_DEFS = [
	{ label: '아티스트', baseHref: '/artist' },
	{ label: '공연', baseHref: '/concert' },
	{ label: '앨범', baseHref: '/album' },
	{ label: '굿즈', baseHref: '/goods' }
] as const;

export const MOBILE_NAV_ITEMS: readonly AppShellMobileNavItem[] = [
	{ label: '아티스트', value: '/artist', icon: 'artist' },
	{ label: '공연', value: '/concert', icon: 'concert' },
	{ label: '음반∙LP', value: '/album', icon: 'album' },
	{ label: '굿즈', value: '/goods', icon: 'goods' },
	{ label: '마이페이지', value: '/mypage', icon: 'mypage' }
];

const OTHER_CATEGORY_LIST_PATHS = new Set(['/concert', '/album', '/goods', '/mypage']);

function isRouteActive(route: string, pathname: string): boolean {
	return pathname === route || pathname.startsWith(`${route}/`);
}

function resolveMobileRouteValue(pathname: string): string {
	return MOBILE_NAV_ITEMS.find((item) => isRouteActive(item.value, pathname))?.value ?? '/artist';
}

/**
 * 1_app_shell 통합 컨트롤러
 * - PC/모바일 헤더, 하단 네비게이션, 모바일 3-패널(left: 챗봇 / center: 메인 / right: 알림)
 *   상태 및 SvelteKit shallow 뒤로가기 히스토리 관리를 전담합니다.
 */
export class AppShellController {
	scrollY = $state(0);
	activeMobileOverlay = $state<MobileOverlayKind>(null);

	private openingHistoryPending = false;
	private skipHistoryBackOnClose = false;

	get pathname(): string {
		return page.url.pathname;
	}

	/* ── PC 헤더 파생 상태 ── */

	get currentPathname(): string {
		return page.url.pathname;
	}

	get userNickname(): string | null {
		return auth.user?.nickname ?? null;
	}

	handleLogout = async (): Promise<void> => {
		await auth.logout();
		await goto('/', { replaceState: true });
	};

	get pcNavItems(): AppShellPcNavItem[] {
		const currentPath = this.pathname;
		return PC_NAV_DEFS.map((item) => ({
			label: item.label,
			baseHref: item.baseHref,
			href: catalogFeed.getCategoryNavHref(item.baseHref, currentPath),
			active: isRouteActive(item.baseHref, currentPath)
		}));
	}

	get isPcHeaderScrolled(): boolean {
		return this.scrollY > 2;
	}

	/* ── 모바일 헤더 / 하단바 / 3-패널 상태 ── */

	get isMobileHeaderHidden(): boolean {
		return mobileScrollVisibility.hidden;
	}

	get isMobileHeaderScrolled(): boolean {
		return mobileScrollVisibility.scrolled;
	}

	get selectedMobileRoute(): string {
		return resolveMobileRouteValue(this.pathname);
	}

	get profileImageUrl(): string {
		return auth.user?.profileImageUrl ?? '';
	}

	get activeMobilePane(): MobileShellPane {
		if (this.activeMobileOverlay === 'chatbot') return 'left';
		if (this.activeMobileOverlay === 'notifications') return 'right';
		return 'center';
	}

	get hasUnreadAlert(): boolean {
		return auth.isLoggedIn && alertBadge.hasUnread;
	}

	/** 모바일 로그인 상태에서 안 읽은 알림 배지 조회 (로그아웃/PC 시 비활성) */
	syncMobileAlertBadge = (mobile: boolean): (() => void) | void => {
		if (!mobile || !auth.isLoggedIn) {
			if (!auth.isLoggedIn) {
				alertBadge.clear();
			}
			return;
		}

		void alertBadge.refresh();

		if (typeof document === 'undefined') return;
		const handleVisibility = () => {
			if (document.visibilityState === 'visible' && auth.isLoggedIn) {
				void alertBadge.refresh();
			}
		};
		document.addEventListener('visibilitychange', handleVisibility);
		return () => {
			document.removeEventListener('visibilitychange', handleVisibility);
		};
	};

	/* ── PC 네비게이션 액션 ── */

	handlePcNavClick = (e: MouseEvent, targetHref: string): void => {
		handleSameRouteScrollTop(e, targetHref, this.pathname);
	};

	/* ── 모바일 네비게이션 액션 ── */

	handleMobileLogoClick = (): void => {
		smoothScrollToTop();
	};

	handleMobileNavSelect = (nextValue: string): void => {
		const currentPath = this.pathname;
		if (isRouteActive(nextValue, currentPath)) return;

		const targetHref = catalogFeed.getCategoryNavHref(nextValue, currentPath);
		const normalizedFrom = currentPath.replace(/\/+$/, '') || '/';
		const fromOtherCategoryList = OTHER_CATEGORY_LIST_PATHS.has(normalizedFrom);
		void goto(targetHref, { reset: false, replace: fromOtherCategoryList });
	};

	handleMobileActiveReselect = (selectedRoute: string): void => {
		if (this.pathname !== selectedRoute && typeof window !== 'undefined' && window.scrollY <= 10) {
			void goto(selectedRoute, { reset: false });
		} else {
			smoothScrollToTop();
		}
	};

	/* ── 모바일 3-패널 전환 (챗봇=left · 알림=right · 뒤로가기=center) ── */

	private blurActiveElement(): void {
		if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	}

	openMobileOverlay = (kind: Exclude<MobileOverlayKind, null>): void => {
		if (this.activeMobileOverlay === kind) return;
		const wasClosed = this.activeMobileOverlay === null;
		this.skipHistoryBackOnClose = false;
		this.activeMobileOverlay = kind;

		const pageOverlay = page.state.mobileOverlay;
		if (typeof window !== 'undefined' && wasClosed && !pageOverlay && !this.openingHistoryPending) {
			this.openingHistoryPending = true;
			const targetUrl = kind === 'notifications' ? ALERT_ROUTE_PATH : '';
			try {
				/* pushState로 브라우저 URL만 /alert로 반영하고 중앙 MainSection 라우트는 그대로 유지 */
				pushState(targetUrl, { ...page.state, mobileOverlay: kind });
			} finally {
				this.openingHistoryPending = false;
			}
		}
	};

	closeMobileOverlay = (): void => {
		if (!this.activeMobileOverlay) return;
		this.blurActiveElement();
		showMobileHeader();
		const pageOverlay = page.state.mobileOverlay;
		if (typeof window !== 'undefined' && pageOverlay && !this.skipHistoryBackOnClose) {
			window.history.back();
			return;
		}
		this.skipHistoryBackOnClose = false;
		this.activeMobileOverlay = null;
		if (isAlertRoute(this.pathname)) {
			void goto('/artist', { replace: true });
		}
	};

	syncOverlayFromHistoryState = (
		pageOverlay: MobileOverlayKind | undefined,
		mobile = false,
		pathname = this.pathname
	): void => {
		if (mobile && isAlertRoute(pathname)) {
			if (this.activeMobileOverlay !== 'notifications') {
				this.activeMobileOverlay = 'notifications';
			}
			return;
		}
		if (pageOverlay && this.activeMobileOverlay !== pageOverlay) {
			this.skipHistoryBackOnClose = false;
			this.activeMobileOverlay = pageOverlay;
			return;
		}
		if (!pageOverlay && this.activeMobileOverlay !== null && !this.openingHistoryPending) {
			this.blurActiveElement();
			showMobileHeader();
			this.skipHistoryBackOnClose = true;
			this.activeMobileOverlay = null;
		}
	};

	handleBeforeRouteNavigate = (isPopstate: boolean, fromPath?: string, toPath?: string): void => {
		if (fromPath && toPath && fromPath !== toPath) {
			cancelSmoothScroll();
		}
		if (!this.activeMobileOverlay) return;
		if (!isPopstate && fromPath && toPath && fromPath !== toPath) {
			showMobileHeader();
			this.skipHistoryBackOnClose = true;
			this.activeMobileOverlay = null;
		}
	};

	clearStaleOverlayHistoryState = (): void => {
		if (page.state.mobileOverlay && !this.activeMobileOverlay) {
			void goto('', {
				state: { ...page.state, mobileOverlay: undefined },
				shallow: true,
				replace: true
			});
		}
	};

	/* ── 생명주기 연결 ── */

	syncAfterNavigate = (isPopstate: boolean): void => {
		syncMobileScrollAnchor();
		if (isPopstate && typeof document !== 'undefined') {
			const activeEl = document.activeElement as HTMLElement | null;
			if (activeEl?.classList.contains('mobile-dock-btn')) {
				activeEl.blur();
			}
		}
	};

	attachWindowListeners = (): (() => void) => {
		if (typeof window === 'undefined') return () => {};

		const detachMobileScroll = attachMobileScrollVisibility();

		const handleScroll = () => {
			this.scrollY = Math.max(0, window.scrollY);
		};
		handleScroll();
		window.addEventListener('scroll', handleScroll, { passive: true });

		return () => {
			detachMobileScroll();
			window.removeEventListener('scroll', handleScroll);
		};
	};
}
