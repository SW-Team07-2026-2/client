import { prefersReducedMotion } from '#lib/common/type/spring';

export interface HorizontalRailOptions {
	/** 현재 스크롤 가능 상태(좌/우 끝 여부) 갱신 콜백 */
	onEdgeStateChange?: (state: { canScrollLeft: boolean; canScrollRight: boolean }) => void;
	/** 아이템 진입/퇴장 시각 효과 활성화 여부 (기본 true) */
	animateItems?: boolean;
	/** PC 마우스 휠 감도 배율 (기본 1.15) */
	wheelMultiplier?: number;
}

export interface HorizontalRailController {
	/** 지정한 px만큼 부드러운 관성 보간으로 가로 스크롤 */
	scrollBy: (deltaPx: number) => void;
	/** 이벤트 리스너 및 옵저버 정리 */
	destroy: () => void;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const MAX_OVERSCROLL_PX = 52;
const OVERSCROLL_SPRING_K = 320;
const OVERSCROLL_SPRING_DAMPING = 24;

function applyRubberBand(rawDelta: number): number {
	const sign = rawDelta < 0 ? -1 : 1;
	const abs = Math.abs(rawDelta);
	return sign * (MAX_OVERSCROLL_PX * (1 - Math.exp(-abs / 120)));
}

/**
 * 공용 가로 스크롤 레일(HorizontalItemRail) 인터랙션 · 에지 리빌 모션 바인더
 * - PC: 영역 위 마우스 휠 시 페이지 세로 스크롤을 차단(preventDefault)하고 관성 보간 가로 스크롤로 전환
 * - 모바일: 터치 각도가 상하(|dy| > |dx|)면 가로 모션을 무시하고 페이지 세로 스크롤 허용, 좌우면 레일이 스와이프 전담
 * - 모바일 끝단 탄성(러버밴드): 스크롤 끝 도달 또는 스크롤 불가(아이템 1개 등) 상태에서 좌우 스와이프 시 저항감 있게 이동 후 스프링 탄성 복귀
 * - 시각 효과: 좌우 가장자리에서 진입/퇴장하는 아이템에 부드러운 스케일·투명도·방향성 슬라이드 적용
 */
export function attachHorizontalRailMotion(
	scroller: HTMLElement,
	options: HorizontalRailOptions = {}
): HorizontalRailController {
		const animateItems = options.animateItems ?? true;
		const wheelMultiplier = options.wheelMultiplier ?? 1.15;

		let wheelTarget = scroller.scrollLeft;
		let wheelRaf = 0;
		let revealRaf = 0;
		let lastCanLeft = false;
		let lastCanRight = false;

		// 모바일 터치 각도 판별 & 끝단 러버밴드(탄성) 상태
		let touchStartX = 0;
		let touchStartY = 0;
		let touchLastX = 0;
		let touchAxis: 'x' | 'y' | null = null;
		let overscrollAnchorX: number | null = null;
		let overscrollPx = 0;
		let overscrollVel = 0;
		let overscrollSpringRaf = 0;
		let overscrollLastTs = 0;
		let hadOverscrollInTouch = false;

		// PC 드래그 스크롤 상태
		let isMouseDragging = false;
		let mouseStartX = 0;
		let mouseStartScrollLeft = 0;
		let suppressNextClick = false;

		function getTrackEl(): HTMLElement {
			return scroller.querySelector<HTMLElement>(':scope > [data-rail-track]') ?? scroller;
		}

		function applyOverscrollTransform(px: number) {
			const track = getTrackEl();
			if (Math.abs(px) < 0.05) {
				track.style.transform = '';
			} else {
				track.style.transform = `translate3d(${px.toFixed(2)}px, 0px, 0)`;
			}
		}

		function cancelOverscrollSpring() {
			if (overscrollSpringRaf) {
				cancelAnimationFrame(overscrollSpringRaf);
				overscrollSpringRaf = 0;
			}
		}

		function startOverscrollSpring() {
			cancelOverscrollSpring();
			if (Math.abs(overscrollPx) < 0.2) {
				overscrollPx = 0;
				overscrollVel = 0;
				applyOverscrollTransform(0);
				return;
			}
			overscrollLastTs = performance.now();

			const step = (now: number) => {
				const dt = Math.min(0.032, Math.max(0.004, (now - overscrollLastTs) / 1000));
				overscrollLastTs = now;

				const force = -OVERSCROLL_SPRING_K * overscrollPx - OVERSCROLL_SPRING_DAMPING * overscrollVel;
				overscrollVel += force * dt;
				overscrollPx += overscrollVel * dt;

				if (Math.abs(overscrollPx) < 0.25 && Math.abs(overscrollVel) < 4) {
					overscrollPx = 0;
					overscrollVel = 0;
					overscrollSpringRaf = 0;
					applyOverscrollTransform(0);
					return;
				}

				applyOverscrollTransform(overscrollPx);
				overscrollSpringRaf = requestAnimationFrame(step);
			};

			overscrollSpringRaf = requestAnimationFrame(step);
		}

		function getMaxScroll(): number {
			return Math.max(0, scroller.scrollWidth - scroller.clientWidth);
		}

		function emitEdgeState() {
			const maxScroll = getMaxScroll();
			const left = scroller.scrollLeft;
			const canScrollLeft = left > 2;
			const canScrollRight = maxScroll - left > 2;
			if (canScrollLeft !== lastCanLeft || canScrollRight !== lastCanRight) {
				lastCanLeft = canScrollLeft;
				lastCanRight = canScrollRight;
				options.onEdgeStateChange?.({ canScrollLeft, canScrollRight });
			}
		}

		function updateItemReveals() {
			revealRaf = 0;
			emitEdgeState();

			const items = scroller.querySelectorAll<HTMLElement>('[data-rail-item]');
			if (items.length === 0) return;

			if (!animateItems || prefersReducedMotion()) {
				for (const el of items) {
					el.style.opacity = '';
					el.style.transform = '';
					el.style.filter = '';
				}
				return;
			}

			const scrollerRect = scroller.getBoundingClientRect();
			const viewW = scrollerRect.width;
			if (viewW <= 0) return;

			// 가장자리 진입 구간(최대 110px 또는 뷰포트의 18%)에서 부드럽게 등장
			const edgeZone = Math.min(110, viewW * 0.18);

			for (const el of items) {
				const rect = el.getBoundingClientRect();
				const itemW = rect.width;
				if (itemW <= 0) continue;

				const relLeft = rect.left - scrollerRect.left;
				const relRight = rect.right - scrollerRect.left;

				// 좌/우 가장자리 안쪽으로 얼마나 들어왔는지 (0: 완전히 밖, 1: 충분히 안쪽)
				const leftEnter = clamp((relRight) / Math.max(edgeZone, itemW * 0.65), 0, 1);
				const rightEnter = clamp((viewW - relLeft) / Math.max(edgeZone, itemW * 0.65), 0, 1);
				const rawVis = Math.min(leftEnter, rightEnter);
				// easeOutCubic
				const vis = 1 - Math.pow(1 - rawVis, 3);

				if (vis >= 0.995) {
					el.style.opacity = '1';
					el.style.transform = 'translate3d(0px, 0px, 0) scale(1)';
					el.style.filter = 'none';
					continue;
				}

				// 왼쪽 밖이면 -방향, 오른쪽 밖이면 +방향으로 미세 슬라이드
				const sideDir = leftEnter < rightEnter ? -1 : 1;
				const shiftX = (1 - vis) * 14 * sideDir;
				const scale = 0.92 + 0.08 * vis;
				const opacity = 0.22 + 0.78 * vis;
				const blurPx = (1 - vis) * 2.2;

				el.style.opacity = opacity.toFixed(3);
				el.style.transform = `translate3d(${shiftX.toFixed(1)}px, 0px, 0) scale(${scale.toFixed(4)})`;
				el.style.filter = blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
			}
		}

		function scheduleReveal() {
			if (revealRaf) return;
			revealRaf = requestAnimationFrame(updateItemReveals);
		}

		function stepWheelLerp() {
			wheelRaf = 0;
			const maxScroll = getMaxScroll();
			wheelTarget = clamp(wheelTarget, 0, maxScroll);
			const current = scroller.scrollLeft;
			const diff = wheelTarget - current;

			if (Math.abs(diff) < 0.6) {
				scroller.scrollLeft = wheelTarget;
				scheduleReveal();
				return;
			}

			scroller.scrollLeft = current + diff * 0.22;
			scheduleReveal();
			wheelRaf = requestAnimationFrame(stepWheelLerp);
		}

		/** PC 마우스 휠 -> 페이지 세로 스크롤 차단 + 부드러운 가로 스크롤 */
		function handleWheel(e: WheelEvent) {
			const maxScroll = getMaxScroll();
			if (maxScroll <= 1) return;

			// 가로 트랙패드 제스처(deltaX)와 일반 마우스 휠(deltaY) 모두 지원
			const primaryDelta =
				Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
			if (primaryDelta === 0) return;

			// 페이지 자체 세로 스크롤 완전 차단
			e.preventDefault();

			const unitScale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? scroller.clientWidth : 1;
			const deltaPx = primaryDelta * unitScale * wheelMultiplier;

			if (!wheelRaf) {
				wheelTarget = scroller.scrollLeft;
			}
			wheelTarget = clamp(wheelTarget + deltaPx, 0, maxScroll);

			if (prefersReducedMotion()) {
				scroller.scrollLeft = wheelTarget;
				scheduleReveal();
				return;
			}

			if (!wheelRaf) {
				wheelRaf = requestAnimationFrame(stepWheelLerp);
			}
		}

		/** 모바일 터치 각도 판별 + 끝단/스크롤불가 구간 러버밴드 탄성 처리 */
		function handleTouchStart(e: TouchEvent) {
			if (e.touches.length !== 1) return;
			if (wheelRaf) {
				cancelAnimationFrame(wheelRaf);
				wheelRaf = 0;
			}
			cancelOverscrollSpring();
			if (overscrollPx !== 0) {
				overscrollPx = 0;
				overscrollVel = 0;
				applyOverscrollTransform(0);
			}
			touchStartX = e.touches[0].clientX;
			touchStartY = e.touches[0].clientY;
			touchLastX = touchStartX;
			touchAxis = null;
			overscrollAnchorX = null;
			hadOverscrollInTouch = false;
		}

		function handleTouchMove(e: TouchEvent) {
			if (e.touches.length !== 1) return;
			const curX = e.touches[0].clientX;
			const curY = e.touches[0].clientY;
			const dx = Math.abs(curX - touchStartX);
			const dy = Math.abs(curY - touchStartY);

			if (touchAxis === null && (dx > 6 || dy > 6)) {
				// 상하 각도가 우세하면 가로 스와이프 개입 없이 페이지 세로 스크롤에 위임
				touchAxis = dy > dx * 1.15 ? 'y' : 'x';
			}

			if (touchAxis !== 'x') {
				touchLastX = curX;
				return;
			}

			e.stopPropagation();

			if (prefersReducedMotion()) {
				touchLastX = curX;
				return;
			}

			const maxScroll = getMaxScroll();
			const left = scroller.scrollLeft;
			const stepDx = curX - touchLastX;
			touchLastX = curX;

			const noOverflow = maxScroll <= 1;
			const atLeftEdge = left <= 1;
			const atRightEdge = maxScroll - left <= 1;

			if (overscrollAnchorX === null) {
				const pullingPastLeft = atLeftEdge && stepDx > 0;
				const pullingPastRight = atRightEdge && stepDx < 0;
				if (noOverflow || pullingPastLeft || pullingPastRight) {
					// 현재 손가락 위치를 0점으로 잡아 점프 없이 부드럽게 탄성 이동 시작
					overscrollAnchorX = curX - stepDx;
				}
			}

			if (overscrollAnchorX !== null) {
				const rawDelta = curX - overscrollAnchorX;
				const stillOverscrolling =
					noOverflow ||
					(atLeftEdge && rawDelta > 0) ||
					(atRightEdge && rawDelta < 0);

				if (stillOverscrolling) {
					const nextPx = applyRubberBand(rawDelta);
					overscrollPx = nextPx;
					if (Math.abs(nextPx) > 4) {
						hadOverscrollInTouch = true;
					}
					applyOverscrollTransform(nextPx);
					if (e.cancelable) {
						e.preventDefault();
					}
				} else {
					overscrollAnchorX = null;
					overscrollPx = 0;
					applyOverscrollTransform(0);
				}
			}
		}

		function handleTouchEnd() {
			touchAxis = null;
			overscrollAnchorX = null;
			if (hadOverscrollInTouch) {
				suppressNextClick = true;
				setTimeout(() => {
					suppressNextClick = false;
				}, 0);
				hadOverscrollInTouch = false;
			}
			if (overscrollPx !== 0) {
				overscrollVel = 0;
				startOverscrollSpring();
			}
		}

		/** PC 마우스 드래그 스크롤 (포인터 타입이 mouse일 때만) */
		function handlePointerDown(e: PointerEvent) {
			if (e.pointerType !== 'mouse' || e.button !== 0) return;
			if (getMaxScroll() <= 1) return;
			if ((e.target as HTMLElement | null)?.closest('input, textarea, select')) return;

			if (wheelRaf) {
				cancelAnimationFrame(wheelRaf);
				wheelRaf = 0;
			}
			isMouseDragging = true;
			suppressNextClick = false;
			mouseStartX = e.clientX;
			mouseStartScrollLeft = scroller.scrollLeft;
		}

		function handlePointerMove(e: PointerEvent) {
			if (!isMouseDragging) return;
			const dx = e.clientX - mouseStartX;
			if (Math.abs(dx) > 5) {
				suppressNextClick = true;
			}
			scroller.scrollLeft = clamp(mouseStartScrollLeft - dx, 0, getMaxScroll());
			wheelTarget = scroller.scrollLeft;
			scheduleReveal();
		}

		function handlePointerUp() {
			if (!isMouseDragging) return;
			isMouseDragging = false;
			if (suppressNextClick) {
				setTimeout(() => {
					suppressNextClick = false;
				}, 0);
			}
		}

		function handleClickCapture(e: MouseEvent) {
			if (suppressNextClick) {
				e.preventDefault();
				e.stopPropagation();
				suppressNextClick = false;
			}
		}

		function handleScroll() {
			if (!wheelRaf) {
				wheelTarget = scroller.scrollLeft;
			}
			scheduleReveal();
		}

		scroller.addEventListener('wheel', handleWheel, { passive: false });
		scroller.addEventListener('scroll', handleScroll, { passive: true });
		scroller.addEventListener('touchstart', handleTouchStart, { passive: true });
		scroller.addEventListener('touchmove', handleTouchMove, { passive: false });
		scroller.addEventListener('touchend', handleTouchEnd, { passive: true });
		scroller.addEventListener('touchcancel', handleTouchEnd, { passive: true });
		scroller.addEventListener('pointerdown', handlePointerDown);
		window.addEventListener('pointermove', handlePointerMove);
		window.addEventListener('pointerup', handlePointerUp);
		window.addEventListener('pointercancel', handlePointerUp);
		scroller.addEventListener('click', handleClickCapture, true);

		const ro =
			typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => scheduleReveal()) : null;
		ro?.observe(scroller);

		const mo =
			typeof MutationObserver !== 'undefined'
				? new MutationObserver(() => scheduleReveal())
				: null;
		mo?.observe(getTrackEl(), { childList: true });

		function scrollBy(deltaPx: number) {
			const maxScroll = getMaxScroll();
			if (maxScroll <= 1 || deltaPx === 0) return;

			if (!wheelRaf) {
				wheelTarget = scroller.scrollLeft;
			}
			wheelTarget = clamp(wheelTarget + deltaPx, 0, maxScroll);

			if (prefersReducedMotion()) {
				scroller.scrollLeft = wheelTarget;
				scheduleReveal();
				return;
			}

			if (!wheelRaf) {
				wheelRaf = requestAnimationFrame(stepWheelLerp);
			}
		}

		// 초기 프레임 측정
		scheduleReveal();

			return {
				scrollBy,
				destroy() {
					if (wheelRaf) cancelAnimationFrame(wheelRaf);
					if (revealRaf) cancelAnimationFrame(revealRaf);
					cancelOverscrollSpring();
					applyOverscrollTransform(0);
					scroller.removeEventListener('wheel', handleWheel);
					scroller.removeEventListener('scroll', handleScroll);
					scroller.removeEventListener('touchstart', handleTouchStart);
					scroller.removeEventListener('touchmove', handleTouchMove);
					scroller.removeEventListener('touchend', handleTouchEnd);
					scroller.removeEventListener('touchcancel', handleTouchEnd);
					scroller.removeEventListener('pointerdown', handlePointerDown);
					window.removeEventListener('pointermove', handlePointerMove);
					window.removeEventListener('pointerup', handlePointerUp);
					window.removeEventListener('pointercancel', handlePointerUp);
					scroller.removeEventListener('click', handleClickCapture, true);
					ro?.disconnect();
					mo?.disconnect();
				}
			};
		}
