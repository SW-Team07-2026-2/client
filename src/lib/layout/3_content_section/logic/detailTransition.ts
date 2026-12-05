import type { DetailPhase } from '#lib/common/logic/detailOverlayState.svelte';
import { prefersReducedMotion } from '#lib/common/type/spring';

export const DETAIL_SLIDE_UP_MS = 380;
export const DETAIL_SLIDE_DOWN_MS = 340;
export const DETAIL_SLIDE_UP_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const DETAIL_SLIDE_DOWN_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';

export interface DetailMotionSession {
	cancel: () => void;
}

export interface DetailSlideMotionParams {
	phase: DetailPhase;
	itemId?: number | null;
	onExpandFinish: () => void;
	onCloseFinish: () => void;
}

/**
 * 같은 카테고리 내 상세 전환(A -> B) 직전, 현재 화면에 보이는 A의 DOM과 캔버스 픽셀을
 * 읽기 전용 스냅샷 커튼(z-index: 47)으로 복제해 아래로 슬라이드 다운시킵니다.
 */
export function launchDetailExitSnapshot(opts: {
	sourceEl: HTMLElement | null;
	mobile: boolean;
	scrollY: number;
}): DetailMotionSession {
	if (
		prefersReducedMotion() ||
		typeof window === 'undefined' ||
		typeof document === 'undefined' ||
		!opts.sourceEl
	) {
		return { cancel: () => {} };
	}

	const curtain = document.createElement('div');
	curtain.setAttribute('aria-hidden', 'true');
	curtain.setAttribute('inert', '');
	curtain.style.position = 'fixed';
	curtain.style.left = '0';
	curtain.style.right = '0';
	curtain.style.bottom = '0';
	curtain.style.top = opts.mobile ? '0px' : 'var(--pc-header-height, 70px)';
	curtain.style.zIndex = '47';
	curtain.style.overflow = 'hidden';
	curtain.style.pointerEvents = 'none';
	curtain.style.background = 'var(--bg)';
	curtain.style.boxSizing = 'border-box';
	curtain.style.willChange = 'transform, opacity';
	if (!opts.mobile) {
		curtain.style.borderRadius =
			'var(--detail-frame-radius, 22px) var(--detail-frame-radius, 22px) 0 0';
		curtain.style.borderTop = 'var(--detail-frame-border)';
	}

	const clone = opts.sourceEl.cloneNode(true) as HTMLElement;
	clone.style.margin = '0';
	clone.style.pointerEvents = 'none';
	if (opts.scrollY > 0) {
		clone.style.transform = `translate3d(0, -${Math.round(opts.scrollY)}px, 0)`;
	}

	// FdImage 등 현재 뷰포트와 교차하는 원본 Canvas 픽셀만 스냅샷에 1회 복사 (화면 밖 캔버스 readback 생략)
	const srcCanvases = opts.sourceEl.querySelectorAll('canvas');
	const dstCanvases = clone.querySelectorAll('canvas');
	const count = Math.min(srcCanvases.length, dstCanvases.length);
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	for (let i = 0; i < count; i++) {
		const src = srcCanvases[i];
		const dst = dstCanvases[i];
		if (!src.width || !src.height) continue;
		const r = src.getBoundingClientRect();
		if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
		dst.width = src.width;
		dst.height = src.height;
		try {
			const ctx = dst.getContext('2d');
			ctx?.drawImage(src, 0, 0);
		} catch {
			// CORS 오염 캔버스는 무시
		}
	}

	curtain.appendChild(clone);
	document.body.appendChild(curtain);

	let cleaned = false;
	let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
	const cleanup = () => {
		if (cleaned) return;
		cleaned = true;
		if (fallbackTimer !== undefined) {
			clearTimeout(fallbackTimer);
			fallbackTimer = undefined;
		}
		curtain.remove();
	};

	const anim = curtain.animate(
		[
			{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
			{ transform: 'translate3d(0, 100%, 0)', opacity: 0.25 }
		],
		{
			duration: DETAIL_SLIDE_DOWN_MS,
			easing: DETAIL_SLIDE_DOWN_EASING,
			fill: 'forwards'
		}
	);

	anim.onfinish = cleanup;
	fallbackTimer = setTimeout(cleanup, DETAIL_SLIDE_DOWN_MS + 140);

	return {
		cancel: () => {
			anim.cancel();
			cleanup();
		}
	};
}

/**
 * 상세 열림(expanding) · 안착(open) · 닫힘(closing)에 맞춰 뒤쪽 목록 래퍼의 투명도를 전환합니다.
 */
export function syncDetailListFade(
	el: HTMLElement | null,
	phase: DetailPhase,
	prevAnim: Animation | null
): Animation | null {
	prevAnim?.cancel();
	if (!el) return null;

	if (prefersReducedMotion()) {
		el.style.opacity = phase === 'open' || phase === 'expanding' ? '0' : '';
		return null;
	}

	if (phase === 'expanding') {
		// 이미 상세 -> 상세 교체 중이라 뒤쪽 목록이 숨겨져 있다면 다시 1 -> 0으로 깜빡이지 않음
		if (el.style.opacity === '0') {
			return null;
		}
		return el.animate([{ opacity: 1 }, { opacity: 0 }], {
			duration: Math.round(DETAIL_SLIDE_UP_MS * 0.8),
			easing: DETAIL_SLIDE_UP_EASING,
			fill: 'forwards'
		});
	}

	if (phase === 'open') {
		el.style.opacity = '0';
		return null;
	}

	if (phase === 'closing') {
		el.style.opacity = '';
		return el.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: Math.round(DETAIL_SLIDE_DOWN_MS * 0.9),
			easing: DETAIL_SLIDE_DOWN_EASING,
			fill: 'none'
		});
	}

	el.style.opacity = '';
	return null;
}

/**
 * PC · 모바일 공통 상세 프레임 열기 (GPU transform 아래 -> 위 슬라이드 업)
 */
export function runDetailSlideUp(el: HTMLElement, onFinish: () => void): DetailMotionSession {
	if (prefersReducedMotion() || typeof window === 'undefined') {
		onFinish();
		return { cancel: () => {} };
	}

	const anim = el.animate(
		[
			{ transform: 'translate3d(0, 100%, 0)', opacity: 0.4 },
			{ transform: 'translate3d(0, 0, 0)', opacity: 1 }
		],
		{
			duration: DETAIL_SLIDE_UP_MS,
			easing: DETAIL_SLIDE_UP_EASING,
			fill: 'none'
		}
	);

	anim.onfinish = () => onFinish();

	return {
		cancel: () => anim.cancel()
	};
}

/**
 * PC · 모바일 공통 상세 프레임 닫기 (GPU transform 위 -> 아래 슬라이드 다운)
 */
export function runDetailSlideDown(el: HTMLElement, onFinish: () => void): DetailMotionSession {
	if (prefersReducedMotion() || typeof window === 'undefined') {
		onFinish();
		return { cancel: () => {} };
	}

	const anim = el.animate(
		[
			{ transform: 'translate3d(0, 0, 0)', opacity: 1 },
			{ transform: 'translate3d(0, 100%, 0)', opacity: 0.25 }
		],
		{
			duration: DETAIL_SLIDE_DOWN_MS,
			easing: DETAIL_SLIDE_DOWN_EASING,
			fill: 'forwards'
		}
	);

	anim.onfinish = () => onFinish();

	return {
		cancel: () => anim.cancel()
	};
}

/**
 * PC · 모바일 상세 프레임 공용 Svelte action.
 * `phase`가 `expanding`/`closing`으로 바뀔 때 GPU 슬라이드 업/다운을 실행하고 해제 시 정리합니다.
 */
export function detailSlideMotion(node: HTMLElement, initialParams: DetailSlideMotionParams) {
	let activeSession: DetailMotionSession | null = null;
	let lastPhase: DetailPhase | null = null;
	let lastItemId: number | null | undefined = undefined;

	function cancel() {
		activeSession?.cancel();
		activeSession = null;
		// Keep-Alive 상세 프레임 재사용 시 이전 fill: 'forwards' 슬라이드 다운 잔존 애니메이션을 완전히 제거
		for (const anim of node.getAnimations()) {
			anim.cancel();
		}
	}

	function apply(params: DetailSlideMotionParams) {
		const phaseChanged = params.phase !== lastPhase;
		const itemChangedWhileExpanding =
			params.phase === 'expanding' && params.itemId !== lastItemId;
		if (!phaseChanged && !itemChangedWhileExpanding) return;

		lastPhase = params.phase;
		lastItemId = params.itemId;

		if (params.phase === 'expanding') {
			cancel();
			activeSession = runDetailSlideUp(node, () => {
				activeSession = null;
				params.onExpandFinish();
			});
			return;
		}

		if (params.phase === 'closing') {
			cancel();
			activeSession = runDetailSlideDown(node, () => {
				params.onCloseFinish();
			});
			return;
		}

		cancel();
	}

	apply(initialParams);

	return {
		update(nextParams: DetailSlideMotionParams) {
			apply(nextParams);
		},
		destroy() {
			cancel();
		}
	};
}
