import { getContext, setContext } from 'svelte';

const ROOT_SPLASH_CONTEXT_KEY = Symbol('indig-root-splash');

export type SplashTargetVariant = 'fd-title' | 'exact';

export interface RootSplashContext {
	readonly initialSplash: boolean;
	readonly active: boolean;
	readonly revealed: boolean;
	readonly backdropOpaque: boolean;
	setTargetEl: (el: Element | undefined, variant?: SplashTargetVariant) => void;
	clearTargetEl: (el: Element | undefined) => void;
}

export function setRootSplashContext(context: RootSplashContext): void {
	setContext(ROOT_SPLASH_CONTEXT_KEY, context);
}

export function getRootSplashContext(): RootSplashContext | undefined {
	return getContext<RootSplashContext | undefined>(ROOT_SPLASH_CONTEXT_KEY);
}

export type InitialPreloadCategory = 'artist' | 'concert' | 'album' | 'goods';

const INITIAL_PRELOAD_CATEGORIES: readonly InitialPreloadCategory[] = [
	'artist',
	'concert',
	'album',
	'goods'
];

let splashBackdropOpaqueFlag = false;
let appShellRegisteredForSplash = false;
const renderedCategories = new Set<InitialPreloadCategory>();
const readinessListeners = new Set<() => void>();

export function setInitialSplashBackdropOpaque(opaque: boolean): void {
	splashBackdropOpaqueFlag = opaque;
}

export function isInitialSplashBackdropOpaque(): boolean {
	return splashBackdropOpaqueFlag;
}

/** (user) 메인 앱 셸(MainSection)이 마운트되었음을 스플래시 게이트에 등록 */
export function registerAppShellForSplash(): void {
	appShellRegisteredForSplash = true;
}

function areAllCategoriesRendered(): boolean {
	for (const cat of INITIAL_PRELOAD_CATEGORIES) {
		if (!renderedCategories.has(cat)) return false;
	}
	return true;
}

/** 카테고리 최초 1페이지 DOM 렌더링 및 페인트 안정화 완료 보고 */
export function markCategoryInitialRendered(category: InitialPreloadCategory): void {
	if (renderedCategories.has(category)) return;
	renderedCategories.add(category);
	if (areAllCategoriesRendered()) {
		for (const listener of readinessListeners) {
			listener();
		}
		readinessListeners.clear();
	}
}

function waitTwoFrames(): Promise<void> {
	if (typeof window === 'undefined') return Promise.resolve();
	return new Promise((resolve) => {
		requestAnimationFrame(() => {
			requestAnimationFrame(() => resolve());
		});
	});
}

/**
 * 스플래시 해제 직전, (user) 앱 셸이 활성화된 경우 4개 카테고리(아티스트/공연/앨범/굿즈)
 * 최초 카드 DOM 렌더링이 모두 완료되고 2프레임 안정화될 때까지 대기합니다.
 * - 비로그인 첫 화면(/)·/welcome 등 앱 셸 미마운트 경로는 즉시 통과
 * - 네트워크 장애 시 무한 대기 방지를 위해 maxWaitMs 상한 적용
 */
export function waitForInitialCatalogRender(maxWaitMs = 4000): Promise<void> {
	if (typeof window === 'undefined') return Promise.resolve();
	if (!appShellRegisteredForSplash || areAllCategoriesRendered()) {
		return waitTwoFrames();
	}

	return new Promise((resolve) => {
		let settled = false;
		const finish = () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			readinessListeners.delete(finish);
			void waitTwoFrames().then(resolve);
		};

		readinessListeners.add(finish);
		const timer = setTimeout(finish, maxWaitMs);
	});
}
