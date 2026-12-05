/**
 * 모든 Fluid 캔버스 컴포넌트(FdDiv · FdImage · FdLine · FdTitle)가 공유하는 전역 경량 코디네이터.
 * - 단일 IntersectionObserver (비가시/파킹 Keep-Alive 탭의 rAF 루프 자동 일시정지)
 * - 단일 document visibilitychange 감시 (백그라운드 탭 rAF 일시정지)
 * - 단일 rAF 코얼레싱 pointermove/pointerup/pointerleave 디스패처 (인스턴스당 전역 리스너 제거)
 * - 단일 유효 dppx 기반 DPR 변화 감시
 */

export interface FluidPointerEntry {
	wrapEl: () => HTMLElement | null | undefined;
	isVisible: () => boolean;
	wantsMove: () => boolean;
	onMove: (e: PointerEvent, barrier: Element | null) => void;
	onUp?: (e: PointerEvent) => void;
	onLeave?: () => void;
}

/* ── 1. 공유 IntersectionObserver (rootMargin: 100px) ── */
let sharedIo: IntersectionObserver | null = null;
const ioHandlers = new Map<Element, (visible: boolean) => void>();

function ensureIo(): IntersectionObserver | null {
	if (sharedIo) return sharedIo;
	if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return null;
	sharedIo = new IntersectionObserver(
		(entries) => {
			for (let i = 0; i < entries.length; i++) {
				const entry = entries[i];
				ioHandlers.get(entry.target)?.(entry.isIntersecting);
			}
		},
		{ rootMargin: '100px' }
	);
	return sharedIo;
}

export function observeFluidVisibility(
	el: Element,
	onChange: (visible: boolean) => void
): () => void {
	const io = ensureIo();
	if (!io) return () => {};
	ioHandlers.set(el, onChange);
	io.observe(el);
	return () => {
		ioHandlers.delete(el);
		io.unobserve(el);
		if (ioHandlers.size === 0 && sharedIo) {
			sharedIo.disconnect();
			sharedIo = null;
		}
	};
}

/* ── 2. 공유 document visibilityState 감시 ── */
const visibilityListeners = new Set<(hidden: boolean) => void>();
let visibilityBound = false;

function handleVisibilityChange() {
	const hidden = document.hidden;
	for (const cb of visibilityListeners) {
		cb(hidden);
	}
}

export function isDocumentHidden(): boolean {
	return typeof document !== 'undefined' && document.hidden;
}

export function subscribeDocumentVisibility(cb: (hidden: boolean) => void): () => void {
	if (typeof document === 'undefined') return () => {};
	visibilityListeners.add(cb);
	if (!visibilityBound) {
		visibilityBound = true;
		document.addEventListener('visibilitychange', handleVisibilityChange);
	}
	return () => {
		visibilityListeners.delete(cb);
		if (visibilityListeners.size === 0 && visibilityBound) {
			visibilityBound = false;
			document.removeEventListener('visibilitychange', handleVisibilityChange);
		}
	};
}

/* ── 3. 공유 포인터 디스패처 (프레임당 최대 1회 rAF 코얼레싱 + barrier 1회 조회) ── */
const pointerEntries = new Set<FluidPointerEntry>();
let pointerListenersBound = false;
let pendingMoveEvent: PointerEvent | null = null;
let moveRaf = 0;

function flushPointerMove() {
	moveRaf = 0;
	const e = pendingMoveEvent;
	pendingMoveEvent = null;
	if (!e || pointerEntries.size === 0) return;

	const target = e.target;
	const targetEl =
		target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
	const barrier = targetEl?.closest('[data-fd-barrier]') ?? null;

	for (const entry of pointerEntries) {
		if (!entry.isVisible() || !entry.wantsMove()) continue;
		entry.onMove(e, barrier);
	}
}

function handleGlobalPointerMove(e: PointerEvent) {
	if (e.pointerType === 'touch') return;
	pendingMoveEvent = e;
	if (!moveRaf) {
		moveRaf = requestAnimationFrame(flushPointerMove);
	}
}

function handleGlobalPointerUp(e: PointerEvent) {
	for (const entry of pointerEntries) {
		entry.onUp?.(e);
	}
}

function handleGlobalPointerLeave() {
	pendingMoveEvent = null;
	if (moveRaf) {
		cancelAnimationFrame(moveRaf);
		moveRaf = 0;
	}
	for (const entry of pointerEntries) {
		entry.onLeave?.();
	}
}

function bindGlobalPointerListeners() {
	if (pointerListenersBound || typeof window === 'undefined') return;
	pointerListenersBound = true;
	window.addEventListener('pointermove', handleGlobalPointerMove, { passive: true });
	window.addEventListener('pointerup', handleGlobalPointerUp, { passive: true });
	document.documentElement.addEventListener('pointerleave', handleGlobalPointerLeave);
}

function unbindGlobalPointerListeners() {
	if (!pointerListenersBound || typeof window === 'undefined') return;
	pointerListenersBound = false;
	if (moveRaf) {
		cancelAnimationFrame(moveRaf);
		moveRaf = 0;
	}
	pendingMoveEvent = null;
	window.removeEventListener('pointermove', handleGlobalPointerMove);
	window.removeEventListener('pointerup', handleGlobalPointerUp);
	document.documentElement.removeEventListener('pointerleave', handleGlobalPointerLeave);
}

export function registerFluidPointer(entry: FluidPointerEntry): () => void {
	if (typeof window === 'undefined') return () => {};
	pointerEntries.add(entry);
	bindGlobalPointerListeners();
	return () => {
		pointerEntries.delete(entry);
		if (pointerEntries.size === 0) {
			unbindGlobalPointerListeners();
		}
	};
}

/** 공유 barrier 결과를 활용해 개별 DOM closest() 반복 호출을 생략하는 고속 차단 판별 */
export function isPointerBlockedWithBarrier(
	target: EventTarget | null,
	selfEl: HTMLElement | null | undefined,
	barrier: Element | null
): boolean {
	if (!barrier || !selfEl) return false;
	if (target instanceof Node && selfEl.contains(target)) return false;
	return !barrier.contains(selfEl);
}

/* ── 4. 공유 DPR 감시 (유효 CSS 단위 dppx 사용) ── */
const dprListeners = new Set<(dpr: number) => void>();
let removeCurrentDprMq: (() => void) | null = null;

function watchDprOnce() {
	removeCurrentDprMq?.();
	removeCurrentDprMq = null;
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
	if (dprListeners.size === 0) return;

	const currentDpr = window.devicePixelRatio || 1;
	const mq = window.matchMedia(`(resolution: ${currentDpr}dppx)`);
	const onChange = () => {
		const nextDpr = window.devicePixelRatio || 1;
		for (const cb of dprListeners) {
			cb(nextDpr);
		}
		watchDprOnce();
	};
	mq.addEventListener('change', onChange);
	removeCurrentDprMq = () => mq.removeEventListener('change', onChange);
}

export function subscribeDprChange(cb: (dpr: number) => void): () => void {
	if (typeof window === 'undefined') return () => {};
	const wasEmpty = dprListeners.size === 0;
	dprListeners.add(cb);
	if (wasEmpty) {
		watchDprOnce();
	}
	return () => {
		dprListeners.delete(cb);
		if (dprListeners.size === 0) {
			removeCurrentDprMq?.();
			removeCurrentDprMq = null;
		}
	};
}
