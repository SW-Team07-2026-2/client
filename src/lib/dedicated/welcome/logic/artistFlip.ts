import { prefersReducedMotion } from '#lib/common/type/spring';

export interface SlotPosition {
	x: number;
	y: number;
}

export interface GridFlipAnimator {
	registerSlot: (node: HTMLElement, id: string) => {
		update: (newId: string) => void;
		destroy: () => void;
	};
	capturePositions: () => Map<string, SlotPosition>;
	animateInsertion: (
		beforeMap: Map<string, SlotPosition>,
		originId: string,
		addedIds: readonly string[]
	) => void;
}

/**
 * 웰컴 아티스트 그리드 전용 FLIP 삽입 애니메이터
 * - 클릭한 아티스트 위치에서 유사 아티스트 카드가 부드럽게 번지듯(scale + blur + fade) 등장하고,
 *   밀려나는 기존 카드들은 오버슈트 없는 지수 감속 곡선으로 자연스럽게 자리를 이동합니다.
 */
export function createGridFlipAnimator(): GridFlipAnimator {
	const slotElements = new Map<string, HTMLElement>();

	function registerSlot(node: HTMLElement, id: string) {
		slotElements.set(id, node);
		return {
			update(newId: string) {
				if (newId !== id) {
					slotElements.delete(id);
					id = newId;
					slotElements.set(id, node);
				}
			},
			destroy() {
				slotElements.delete(id);
			}
		};
	}

	function capturePositions(): Map<string, SlotPosition> {
		const map = new Map<string, SlotPosition>();
		for (const [id, el] of slotElements.entries()) {
			const r = el.getBoundingClientRect();
			if (r.width === 0 && r.height === 0) continue;
			map.set(id, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
		}
		return map;
	}

	function animateInsertion(
		beforeMap: Map<string, SlotPosition>,
		originId: string,
		addedIds: readonly string[]
	): void {
		if (prefersReducedMotion() || addedIds.length === 0) return;

		const addedSet = new Set(addedIds);
		const originPos = beforeMap.get(originId);
		const vh = typeof window !== 'undefined' ? window.innerHeight : 1000;
		const minVisY = -200;
		const maxVisY = vh + 200;

		// ── Phase 1 (READ ONLY): 모든 레이아웃 측정을 일괄 수행해 layout thrashing 차단 ──
		const moves: Array<{ el: HTMLElement; dx: number; dy: number }> = [];
		for (const [id, el] of slotElements.entries()) {
			if (addedSet.has(id)) continue;
			const prev = beforeMap.get(id);
			if (!prev) continue;

			const rect = el.getBoundingClientRect();
			const curY = rect.top + rect.height / 2;
			// 이전·이후 좌표 모두 화면 밖 먼 영역이면 불필요한 WAAPI 애니메이션 생략
			if (
				(prev.y < minVisY || prev.y > maxVisY) &&
				(rect.bottom < minVisY || rect.top > maxVisY)
			) {
				continue;
			}

			const dx = prev.x - (rect.left + rect.width / 2);
			const dy = prev.y - curY;
			if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
			moves.push({ el, dx, dy });
		}

		const entries: Array<{ el: HTMLElement; dx: number; dy: number; delay: number }> = [];
		let orderIdx = 0;
		for (const id of addedIds) {
			const el = slotElements.get(id);
			if (!el) continue;

			const rect = el.getBoundingClientRect();
			if (rect.bottom < minVisY || rect.top > maxVisY) continue;

			const curX = rect.left + rect.width / 2;
			const curY = rect.top + rect.height / 2;
			const dx = originPos ? (originPos.x - curX) * 0.52 : 0;
			const dy = originPos ? (originPos.y - curY) * 0.52 : 18;
			entries.push({ el, dx, dy, delay: orderIdx * 55 });
			orderIdx += 1;
		}

		// ── Phase 2 (WRITE ONLY): WAAPI 애니메이션 일괄 시작 ──
		for (let i = 0; i < moves.length; i++) {
			const { el, dx, dy } = moves[i];
			el.animate(
				[
					{ transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
					{ transform: 'translate3d(0, 0, 0)' }
				],
				{
					duration: 520,
					easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
				}
			);
		}

		for (let i = 0; i < entries.length; i++) {
			const { el, dx, dy, delay } = entries[i];
			el.animate(
				[
					{
						transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.84)`,
						opacity: 0,
						filter: 'blur(6px)'
					},
					{
						transform: 'translate3d(0, 0, 0) scale(1)',
						opacity: 1,
						filter: 'blur(0px)'
					}
				],
				{
					duration: 580,
					delay,
					easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
					fill: 'both'
				}
			);
		}
	}

	return {
		registerSlot,
		capturePositions,
		animateInsertion
	};
}
