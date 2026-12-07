import { tick } from 'svelte';
import { prefersReducedMotion } from '#lib/common/type/spring';

export type SlideDirection = 1 | -1;
export type SlideAxis = 'x' | 'y';

/** 슬라이드 전환 공통 모션 상수 */
export const SLIDE_MOTION = {
	distance: 100,
	enterDuration: 480,
	exitDuration: 480,
	easeCss: 'cubic-bezier(0.32, 0.72, 0, 1)'
} as const;

/** 이전/다음 인덱스 비교로 슬라이드 방향(1 | -1)을 계산합니다. */
export function resolveSlideDirection(prevIndex: number, nextIndex: number): SlideDirection {
	return nextIndex >= prevIndex ? 1 : -1;
}

export interface KeepAliveSlideParams {
	elementsOut: (HTMLElement | undefined)[];
	elementsIn: (HTMLElement | undefined)[];
	dir: SlideDirection;
	/** 슬라이드 축 ('x': 좌우 카테고리 전환, 'y': 상하 독립 섹션 전환) */
	axis?: SlideAxis;
	startOffsetPx?: number;
	durationOverrideMs?: number;
	onStateChange: (sliding: boolean) => void;
	onFinish: () => void;
}

function createSlideAnim(
	el: HTMLElement | undefined,
	kind: 'in' | 'out',
	dir: SlideDirection,
	axis: SlideAxis,
	startOffsetPx: number,
	durationOverrideMs: number
): Animation | null {
	if (!el) return null;
	el.getAnimations().forEach((a) => a.cancel());

	let startTransform: string;
	let endTransform: string;

	if (axis === 'y') {
		// dir = -1 (메인 -> 상단에서 내려오는 독립 섹션): in은 -100dvh -> 0, out(메인)은 0 -> +100dvh
		// dir =  1 (독립 섹션 -> 메인 복귀): in(메인)은 +100dvh -> 0, out(독립 섹션)은 0 -> -100dvh
		const offsetY = `${(kind === 'in' ? dir : -dir) * SLIDE_MOTION.distance}dvh`;
		startTransform = kind === 'in' ? `translate3d(0, ${offsetY}, 0)` : 'translate3d(0, 0, 0)';
		endTransform = kind === 'in' ? 'translate3d(0, 0, 0)' : `translate3d(0, ${offsetY}, 0)`;
	} else {
		const offsetX = `${(kind === 'in' ? dir : -dir) * SLIDE_MOTION.distance}%`;
		startTransform =
			startOffsetPx !== 0
				? kind === 'in'
					? `translate3d(calc(${dir * SLIDE_MOTION.distance}% + ${startOffsetPx.toFixed(1)}px), 0, 0)`
					: `translate3d(${startOffsetPx.toFixed(1)}px, 0, 0)`
				: kind === 'in'
					? `translate3d(${offsetX}, 0, 0)`
					: 'translate3d(0, 0, 0)';
		endTransform = kind === 'in' ? 'translate3d(0, 0, 0)' : `translate3d(${offsetX}, 0, 0)`;
	}

	const anim = el.animate([{ transform: startTransform }, { transform: endTransform }], {
		duration:
			durationOverrideMs > 0
				? durationOverrideMs
				: kind === 'in'
					? SLIDE_MOTION.enterDuration
					: SLIDE_MOTION.exitDuration,
		easing:
			startOffsetPx !== 0 ? 'cubic-bezier(0.22, 1, 0.36, 1)' : SLIDE_MOTION.easeCss,
		fill: 'both'
	});
	el.style.transform = '';
	el.style.willChange = '';
	anim.pause();
	return anim;
}

/**
 * Keep-Alive 카테고리 패널 및 PC 상세 오버레이를 동일 VSync 프레임으로 동기화해 슬라이드 전환합니다.
 */
export function createKeepAliveSlideController() {
	let activeToken = 0;
	let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
	let activeFinishNow: (() => void) | null = null;

	function finish(
		token: number,
		allEls: (HTMLElement | undefined)[],
		onStateChange: (sliding: boolean) => void,
		onFinish: () => void
	) {
		if (token !== activeToken) return;
		activeToken += 1;
		activeFinishNow = null;
		clearTimeout(fallbackTimer);
		onStateChange(false);
		onFinish();
		const settledToken = activeToken;
		void tick().then(() => {
			if (settledToken !== activeToken) return;
			for (const el of allEls) {
				if (!el) continue;
				if (!el.style.transform) {
					el.getAnimations().forEach((a) => a.cancel());
					el.style.willChange = '';
				}
			}
		});
	}

	function start(params: KeepAliveSlideParams) {
		clearTimeout(fallbackTimer);
		activeFinishNow = null;
		const token = ++activeToken;
		const {
			elementsOut,
			elementsIn,
			dir,
			axis = 'x',
			startOffsetPx = 0,
			durationOverrideMs = 0,
			onStateChange,
			onFinish
		} = params;

		const outEls = elementsOut.filter((el): el is HTMLElement => Boolean(el));
		const inEls = elementsIn.filter((el): el is HTMLElement => Boolean(el));
		const allEls = [...outEls, ...inEls];
		if (prefersReducedMotion() || allEls.length === 0) {
			finish(token, allEls, onStateChange, onFinish);
			return;
		}

		onStateChange(true);
		const outAnims = outEls
			.map((el) => createSlideAnim(el, 'out', dir, axis, startOffsetPx, durationOverrideMs))
			.filter((a): a is Animation => a !== null);
		const inAnims = inEls
			.map((el) => createSlideAnim(el, 'in', dir, axis, startOffsetPx, durationOverrideMs))
			.filter((a): a is Animation => a !== null);
		const anims = [...outAnims, ...inAnims];

		if (anims.length === 0) {
			finish(token, allEls, onStateChange, onFinish);
			return;
		}

		// 연속 스와이프 시 진행 중인 전환을 즉시 정착시켜 다음 드래그가 바로 시작되도록 지원
		activeFinishNow = () => {
			if (token !== activeToken) return;
			activeToken += 1;
			activeFinishNow = null;
			clearTimeout(fallbackTimer);

			// 진입 완료된 현재 패널은 즉시 원위치(0)로 해제하여 새 드래그가 바로 transform 제어
			for (const a of inAnims) a.cancel();
			for (const el of inEls) {
				el.style.transform = '';
				el.style.willChange = '';
			}
			// 퇴장 중이던 이전 패널은 끝 위치(화면 밖)로 스냅해 1프레임 깜빡임 방지 후 tick에서 정리
			for (const a of outAnims) {
				try {
					a.finish();
				} catch {
					a.cancel();
				}
			}

			onStateChange(false);
			onFinish();

			void tick().then(() => {
				for (const el of outEls) {
					// 직후 반대 방향 스와이프로 다시 드래그 중인 패널은 건드리지 않음
					if (!el.style.transform) {
						el.getAnimations().forEach((a) => a.cancel());
						el.style.willChange = '';
					}
				}
			});
		};

		const fallbackMs =
			(durationOverrideMs > 0
				? durationOverrideMs
				: Math.max(SLIDE_MOTION.enterDuration, SLIDE_MOTION.exitDuration)) +
			120;
		fallbackTimer = setTimeout(() => {
			finish(token, allEls, onStateChange, onFinish);
		}, fallbackMs);

		void Promise.all(anims.map((a) => a.ready))
			.then(() => {
				if (token !== activeToken) {
					for (const a of anims) a.cancel();
					return;
				}
				const syncStart =
					typeof document !== 'undefined' ? (document.timeline?.currentTime ?? null) : null;
				for (const a of anims) {
					a.play();
					if (syncStart !== null) {
						a.startTime = syncStart;
					}
				}
				void Promise.allSettled(anims.map((a) => a.finished)).then(() => {
					finish(token, allEls, onStateChange, onFinish);
				});
			})
			.catch(() => {
				finish(token, allEls, onStateChange, onFinish);
			});
	}

	function finishNow() {
		activeFinishNow?.();
	}

	function cancel(onStateChange?: (sliding: boolean) => void) {
		activeToken += 1;
		activeFinishNow = null;
		clearTimeout(fallbackTimer);
		onStateChange?.(false);
	}

	return { start, finishNow, cancel };
}
