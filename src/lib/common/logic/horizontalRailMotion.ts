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

/**
 * 공용 가로 스크롤 레일(HorizontalItemRail) 인터랙션 · 에지 리빌 모션 바인더
 * - PC: 영역 위 마우스 휠 시 페이지 세로 스크롤을 차단(preventDefault)하고 관성 보간 가로 스크롤로 전환
 * - 모바일: 터치 각도가 상하(|dy| > |dx|)면 가로 모션을 무시하고 페이지 세로 스크롤 허용, 좌우면 레일이 스와이프 전담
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

		// 모바일 터치 각도 판별 상태
		let touchStartX = 0;
		let touchStartY = 0;
		let touchAxis: 'x' | 'y' | null = null;

		// PC 드래그 스크롤 상태
		let isMouseDragging = false;
		let mouseStartX = 0;
		let mouseStartScrollLeft = 0;
		let suppressNextClick = false;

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

			const items = scroller.querySelectorAll<HTMLElement>(':scope > [data-rail-item]');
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

		/** 모바일 터치 각도 판별: 세로 스와이프면 모션 무시, 가로 스와이프면 상위 페이지 스와이프 차단 */
		function handleTouchStart(e: TouchEvent) {
			if (e.touches.length !== 1) return;
			if (wheelRaf) {
				cancelAnimationFrame(wheelRaf);
				wheelRaf = 0;
			}
			touchStartX = e.touches[0].clientX;
			touchStartY = e.touches[0].clientY;
			touchAxis = null;
		}

		function handleTouchMove(e: TouchEvent) {
			if (e.touches.length !== 1) return;
			const dx = Math.abs(e.touches[0].clientX - touchStartX);
			const dy = Math.abs(e.touches[0].clientY - touchStartY);

			if (touchAxis === null && (dx > 6 || dy > 6)) {
				// 상하 각도가 우세하면 가로 스와이프 개입 없이 페이지 세로 스크롤에 위임
				touchAxis = dy > dx * 1.15 ? 'y' : 'x';
			}

			if (touchAxis === 'x') {
				e.stopPropagation();
			}
		}

		function handleTouchEnd() {
			touchAxis = null;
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
		scroller.addEventListener('touchmove', handleTouchMove, { passive: true });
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
		mo?.observe(scroller, { childList: true });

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
