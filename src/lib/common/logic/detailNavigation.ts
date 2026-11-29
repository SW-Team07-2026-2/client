import { goto } from '$app/navigation';
import type { CatalogCategoryKey } from '#lib/common/catalog/catalogFeed';
import { catalogFeed } from './catalogFeedState.svelte';

function normalizePath(pathname?: string | null): string {
	if (!pathname) return '';
	return pathname.replace(/\/+$/, '') || '/';
}

/**
 * 앱 내부 SPA 히스토리 깊이 추적기
 * - 외부 링크/새 탭 직접 진입 시 window.history.back()이 외부 사이트로 이탈하는 것을 방지하고,
 *   앱 내부 이동 기록이 있을 때만 브라우저 히스토리 그대로 뒤로가기합니다.
 */
let inAppHistoryDepth = 0;

export function recordAppNavigation(
	type: 'enter' | 'form' | 'leave' | 'link' | 'goto' | 'popstate' | string,
	delta?: number | null
): void {
	if (type === 'popstate') {
		const step = typeof delta === 'number' && Number.isFinite(delta) ? delta : -1;
		inAppHistoryDepth = Math.max(0, inAppHistoryDepth + step);
		return;
	}
	if (type === 'link' || type === 'goto' || type === 'form') {
		inAppHistoryDepth += 1;
	}
}

export function canGoBackInApp(): boolean {
	return inAppHistoryDepth > 0 && typeof window !== 'undefined' && window.history.length > 1;
}

/**
 * 앱 전역 공용 '이전' 버튼 핸들러 (PC · 모바일 단일 원칙)
 * - 앱 내부 이동 히스토리가 있으면 window.history.back() (브라우저 뒤로가기와 100% 동일)
 * - 직접 링크 진입 등으로 이전 기록이 없으면 fallbackPath로 replaceState 이동
 */
export function goBackOrFallback(fallbackPath = '/artist'): void {
	if (canGoBackInApp()) {
		window.history.back();
		return;
	}
	const target = normalizePath(fallbackPath) || '/artist';
	void goto(target, { reset: false, replaceState: true });
}

/**
 * 상세 페이지 내부 링크/버튼에서 다른 상세 페이지로 이동 (PC · 모바일 공통: 일반 히스토리 push)
 */
export function navigateDetailToDetail(targetPath: string): void {
	const normalized = normalizePath(targetPath);
	if (!normalized) return;
	void goto(normalized, { reset: false });
}

export interface CloseDetailStageOptions {
	category: CatalogCategoryKey;
	mobile?: boolean;
	returnPath?: string | null;
	enteredFromOwnList?: boolean;
}

/**
 * 상세 페이지 상단 이전/닫기 버튼(및 PC ESC) 클릭 시 공용 복귀 정책
 * - 앱 내부 이전 기록이 있으면 브라우저 뒤로가기(history.back), 없으면 현재 카테고리 목록으로 복귀
 */
export function closeDetailStage(opts: CloseDetailStageOptions): void {
	const listPath = catalogFeed.buildListHrefWithParams(`/${opts.category}`);
	goBackOrFallback(listPath);
}
