import { prefersReducedMotion } from '#lib/common/type/spring';

export type ScrollRevealState = 'visible' | 'above' | 'below';

export interface ScrollRevealOptions {
	/** 커스텀 스크롤 컨테이너 (미지정 시 브라우저 뷰포트) */
	root?: Element | null;
	/** 상단 헤더 높이 등 위쪽 판정 여백 (px, 기본 64) */
	topMargin?: number;
	/** 하단 네비게이션 등 아래쪽 판정 여백 (px, 기본 24) */
	bottomMargin?: number;
	/** 가시성 임계 비율 (0 ~ 1, 기본 0.08) */
	threshold?: number;
	/** 비활성화 시 항상 visible 유지 */
	enabled?: boolean;
	/** 상태 변경 콜백 (선택) */
	onChange?: (state: ScrollRevealState) => void;
}

interface PooledObserver {
	io: IntersectionObserver;
	handlers: Map<Element, (entry: IntersectionObserverEntry) => void>;
}

const rootIds = new WeakMap<Element, number>();
let nextRootId = 1;
const observerPool = new Map<string, PooledObserver>();

function getPoolKey(root: Element | null, topMargin: number, bottomMargin: number, threshold: number): string {
	let rootKey = 'viewport';
	if (root) {
		let id = rootIds.get(root);
		if (!id) {
			id = nextRootId++;
			rootIds.set(root, id);
		}
		rootKey = `el:${id}`;
	}
	return `${rootKey}|${topMargin}|${bottomMargin}|${threshold}`;
}

function acquirePooledObserver(
	root: Element | null,
	topMargin: number,
	bottomMargin: number,
	threshold: number
): { key: string; pool: PooledObserver } {
	const key = getPoolKey(root, topMargin, bottomMargin, threshold);
	let pool = observerPool.get(key);
	if (!pool) {
		const handlers = new Map<Element, (entry: IntersectionObserverEntry) => void>();
		const io = new IntersectionObserver(
			(entries) => {
				for (let i = 0; i < entries.length; i++) {
					const entry = entries[i];
					handlers.get(entry.target)?.(entry);
				}
			},
			{
				root,
				rootMargin: `-${topMargin}px 0px -${bottomMargin}px 0px`,
				threshold
			}
		);
		pool = { io, handlers };
		observerPool.set(key, pool);
	}
	return { key, pool };
}

function releasePooledTarget(key: string, node: Element) {
	const pool = observerPool.get(key);
	if (!pool) return;
	pool.handlers.delete(node);
	pool.io.unobserve(node);
	if (pool.handlers.size === 0) {
		pool.io.disconnect();
		observerPool.delete(key);
	}
}

/**
 * 모바일 목록 아이템·섹션 공용 스크롤 진입/이탈 감지 Svelte action.
 * - 동일 옵션 조합의 노드는 단일 IntersectionObserver 풀을 공유해 O(1) 옵저버·제로 동기 리플로우를 유지합니다.
 * - 노드에 `data-scroll-reveal="visible" | "above" | "below"` 속성을 자동 부여합니다.
 * - `layout.css`의 `.mb-scroll-reveal` 클래스와 함께 사용하면 1줄로 상·하단 스크롤 모션을 적용할 수 있습니다.
 */
export function scrollReveal(node: HTMLElement, initialOptions: ScrollRevealOptions = {}) {
	let activePoolKey: string | null = null;
	let currentState: ScrollRevealState = 'visible';
	let latestOnChange: ((state: ScrollRevealState) => void) | undefined = initialOptions.onChange;

	let prevRoot: Element | null | undefined;
	let prevTopMargin: number | undefined;
	let prevBottomMargin: number | undefined;
	let prevThreshold: number | undefined;
	let prevEnabled: boolean | undefined;

	function setState(next: ScrollRevealState) {
		if (currentState === next && node.dataset.scrollReveal === next) return;
		currentState = next;
		node.dataset.scrollReveal = next;
		latestOnChange?.(next);
	}

	function teardown() {
		if (activePoolKey !== null) {
			releasePooledTarget(activePoolKey, node);
			activePoolKey = null;
		}
	}

	function setup(opts: ScrollRevealOptions) {
		latestOnChange = opts.onChange;
		const enabled = opts.enabled ?? true;
		const root = opts.root ?? null;
		const topMargin = opts.topMargin ?? 64;
		const bottomMargin = opts.bottomMargin ?? 24;
		const threshold = opts.threshold ?? 0.08;

		if (
			prevEnabled === enabled &&
			prevRoot === root &&
			prevTopMargin === topMargin &&
			prevBottomMargin === bottomMargin &&
			prevThreshold === threshold
		) {
			return;
		}

		prevEnabled = enabled;
		prevRoot = root;
		prevTopMargin = topMargin;
		prevBottomMargin = bottomMargin;
		prevThreshold = threshold;

		teardown();

		if (
			!enabled ||
			typeof window === 'undefined' ||
			typeof IntersectionObserver === 'undefined' ||
			prefersReducedMotion()
		) {
			setState('visible');
			return;
		}

		const { key, pool } = acquirePooledObserver(root, topMargin, bottomMargin, threshold);
		activePoolKey = key;
		pool.handlers.set(node, (entry) => {
			if (entry.isIntersecting) {
				setState('visible');
				return;
			}
			const rect = entry.boundingClientRect;
			// display: none(파킹된 Keep-Alive 탭 등) 상태에서는 불필요한 above/below 전이를 건너뜀
			if (rect.width === 0 && rect.height === 0) return;
			const rootTop = entry.rootBounds?.top ?? topMargin;
			setState(rect.top < rootTop ? 'above' : 'below');
		});
		pool.io.observe(node);
	}

	setup(initialOptions);

	return {
		update(nextOptions: ScrollRevealOptions = {}) {
			setup(nextOptions);
		},
		destroy() {
			teardown();
			delete node.dataset.scrollReveal;
		}
	};
}
