import { isMobile } from '#lib/common/logic';
import {
	ALBUM_FORM_OPTIONS,
	ARTIST_GENDER_OPTIONS,
	ARTIST_TYPE_OPTIONS,
	CONCERT_REGION_OPTIONS,
	CONCERT_STATUS_OPTIONS,
	CONCERT_TYPE_OPTIONS,
	DEFAULT_PRICE_MAX,
	DEFAULT_PRICE_MIN,
	GENRES,
	GOODS_FORM_OPTIONS,
	cloneContentFilterState
} from '#lib/common/type/filterOptions';
import { createSpring, createSpringLoop, prefersReducedMotion } from '#lib/common/type/spring';
import {
	getActiveContentSectionController,
	type FilterableCategoryKey
} from '#lib/layout/3_content_section/logic/contentSection.svelte';

export interface AiUiFilterPayload {
	reset?: boolean;
	q?: string;
	feedMode?: 'recommend' | 'popular' | 'follow';
	genres?: string[];
	artistGenders?: string[];
	artistTypes?: string[];
	regions?: string[];
	statuses?: string[];
	concertTypes?: string[];
	forms?: string[];
	priceRange?: [number, number] | null;
	dateRange?: [string, string] | null;
	excludeSoldOut?: boolean;
}

export interface AiUiStep {
	type: 'click' | 'type' | 'highlight' | 'set_filter';
	target: string;
	text?: string;
	filters?: AiUiFilterPayload;
	caption?: string;
}

export interface AiUiRunResult {
	status: 'completed' | 'aborted' | 'failed';
	completed_steps: number;
	total_steps: number;
	details: string[];
	error?: string | null;
}

export interface HighlightRect {
	left: number;
	top: number;
	width: number;
	height: number;
	radius: number;
}

const PC_PROFILE_MENU_TARGETS = new Set(['nav-mypage', 'nav-cart', 'nav-alert']);

const FILTER_CODE_TO_LABEL: Record<string, string> = Object.fromEntries([
	...GENRES.map((o) => [o.value, o.label]),
	...ARTIST_GENDER_OPTIONS.map((o) => [o.value, o.label]),
	...ARTIST_TYPE_OPTIONS.map((o) => [o.value, o.label]),
	...CONCERT_REGION_OPTIONS.map((o) => [o.value, o.label]),
	...CONCERT_STATUS_OPTIONS.map((o) => [o.value, o.label]),
	...CONCERT_TYPE_OPTIONS.map((o) => [o.value, o.label]),
	...ALBUM_FORM_OPTIONS.map((o) => [o.value, o.label]),
	...GOODS_FORM_OPTIONS.map((o) => [o.value, o.label])
]);

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted) {
			resolve();
			return;
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', onAbort);
			resolve();
		}, ms);
		const onAbort = () => {
			clearTimeout(timer);
			resolve();
		};
		signal?.addEventListener('abort', onAbort, { once: true });
	});
}

function isElementVisible(el: HTMLElement): boolean {
	if (el.closest('[inert], [aria-hidden="true"]')) return false;
	const style = window.getComputedStyle(el);
	if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) < 0.05) {
		return false;
	}
	const rect = el.getBoundingClientRect();
	if (rect.width <= 2 || rect.height <= 2) return false;
	// Keep-Alive 슬라이드로 화면 좌/우 바깥에 숨겨진 비활성 카테고리 요소 제외
	return rect.right > 0 && rect.left < window.innerWidth;
}

function normalizeMatchText(raw: string | null | undefined): string {
	return (raw ?? '')
		.replace(/[\s\-_()[\]·•/.,:!?'"`~]+/g, '')
		.toLowerCase();
}

function tokenizeMatchText(raw: string | null | undefined): string[] {
	return (raw ?? '')
		.replace(/[\-_()[\]·•/.,:!?'"`~]+/g, ' ')
		.toLowerCase()
		.split(/\s+/)
		.map((t) => t.trim())
		.filter((t) => t.length > 0);
}

function findDynamicTarget(targetId: string): HTMLElement | null {
	if (typeof document === 'undefined') return null;

	// 1) 동적 카드 선택: card:/artist/7 (정확한 경로 매칭) 또는 card:<키워드> ('first'면 첫 카드, 품절 상품 자동 후순위)
	if (targetId.startsWith('card:')) {
		const rawCardQuery = targetId.slice(5).trim();
		const keyword = normalizeMatchText(rawCardQuery);
		const allowSoldOut = keyword.includes('품절');
		const scope = document.querySelector('main') ?? document.body;
		const candidates = scope.querySelectorAll<HTMLElement>(
			'[data-ai-card], a[href^="/artist/"], a[href^="/concert/"], a[href^="/album/"], a[href^="/goods/"], article a, article button'
		);
		const visibleCards: HTMLElement[] = [];
		const seen = new Set<HTMLElement>();
		for (const node of candidates) {
			if (seen.has(node) || !isElementVisible(node)) continue;
			const rect = node.getBoundingClientRect();
			if (rect.width < 60 && rect.height < 60) continue;
			seen.add(node);
			visibleCards.push(node);
		}
		// 정확한 상세 경로 매칭 (예: card:/concert/123, card:/goods/45, card:/album/52)
		if (rawCardQuery.startsWith('/')) {
			const cleanPath = rawCardQuery.split('?')[0].replace(/\/+$/, '');
			for (const card of visibleCards) {
				const cardAttr = (card.getAttribute('data-ai-card') ?? '').split('?')[0].replace(/\/+$/, '');
				const href = (card.getAttribute('href') ?? '').split('?')[0].replace(/\/+$/, '');
				if (cardAttr === cleanPath || href === cleanPath) return card;
			}
			// 폴백: 앨범 카드는 대표 판본(routeId) 외에 소속 albumId 및 형제 판본 경로도 매칭 허용
			const albumIdMatch = cleanPath.match(/^\/album\/(\d+)$/);
			for (const card of visibleCards) {
				const aliases = (card.getAttribute('data-ai-card-aliases') ?? '')
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean);
				if (aliases.includes(cleanPath)) return card;
				if (albumIdMatch && card.getAttribute('data-ai-album-id') === albumIdMatch[1]) {
					return card;
				}
			}
			return null;
		}
		const isSoldOutCard = (card: HTMLElement): boolean => {
			if (card.matches(':disabled, [aria-disabled="true"]')) return true;
			if (card.closest('.is-sold-out, .sold-out')) return true;
			const text = normalizeMatchText(card.closest('article')?.textContent || card.textContent);
			return text.includes('품절');
		};
		const orderedCards = allowSoldOut
			? visibleCards
			: [
				...visibleCards.filter((c) => !isSoldOutCard(c)),
				...visibleCards.filter((c) => isSoldOutCard(c))
			];

		if (!keyword || keyword === 'first') {
			return orderedCards[0] ?? null;
		}
		// 1차: 정규화 부분 문자열 매칭
		for (const card of orderedCards) {
			const hay = normalizeMatchText(
				`${card.closest('article')?.textContent ?? ''} ${card.textContent ?? ''} ${card.getAttribute('aria-label') ?? ''}`
			);
			if (hay.includes(keyword)) return card;
		}
		// 2차: 어순·기호 차이를 허용하는 토큰 매칭 (예: '혁오 로고 캡 차콜' <-> '로고 캡 - 차콜 혁오')
		const tokens = tokenizeMatchText(rawCardQuery);
		if (tokens.length > 0) {
			let bestCard: HTMLElement | null = null;
			let bestRatio = 0;
			for (const card of orderedCards) {
				const hay = normalizeMatchText(
					`${card.closest('article')?.textContent ?? ''} ${card.textContent ?? ''} ${card.getAttribute('aria-label') ?? ''}`
				);
				if (!hay) continue;
				const matched = tokens.filter((tok) => hay.includes(tok)).length;
				const ratio = matched / tokens.length;
				if (matched === tokens.length) return card;
				if (ratio >= 0.6 && ratio > bestRatio) {
					bestRatio = ratio;
					bestCard = card;
				}
			}
			if (bestCard) return bestCard;
		}
		return null;
	}

	// 2) 동적 필터 칩 / 피드 탭 / 드롭다운 옵션 선택: chip:<라벨> 또는 option:<라벨>
	if (targetId.startsWith('chip:') || targetId.startsWith('option:')) {
		const rawQuery = targetId.slice(targetId.indexOf(':') + 1).trim();
		const query = normalizeMatchText(rawQuery);
		if (!query) return null;
		const roundMatch = rawQuery.match(/(\d+)\s*회차/);
		const roundToken = roundMatch ? `${roundMatch[1]}회차` : null;
		const queryTokens = tokenizeMatchText(rawQuery);

		const matchFromNodes = (nodes: NodeListOf<HTMLElement>): HTMLElement | null => {
			let partialMatch: HTMLElement | null = null;
			let roundHit: HTMLElement | null = null;
			let bestTokenNode: HTMLElement | null = null;
			let bestTokenScore = 0;

			for (const node of nodes) {
				if (!isElementVisible(node)) continue;
				if (node.closest('.ai-stop-dock, .morph-chat-panel, .embedded-chat-root')) continue;
				const labelEl = node.querySelector<HTMLElement>('.dd-opt-label');
				const labelText = normalizeMatchText(labelEl?.textContent);
				const fullText = normalizeMatchText(node.textContent || node.getAttribute('aria-label'));
				if (labelText && labelText === query) return node;
				if (fullText && fullText === query) return node;
				if (!partialMatch && labelText && labelText.includes(query)) {
					partialMatch = node;
				} else if (!partialMatch && fullText && fullText.includes(query)) {
					partialMatch = node;
				}
				if (roundToken && !roundHit && (labelText.includes(roundToken) || fullText.includes(roundToken))) {
					roundHit = node;
				}
				if (queryTokens.length > 1) {
					const hay = labelText || fullText;
					if (hay) {
						const matched = queryTokens.filter((t) => hay.includes(t)).length;
						const score = matched / queryTokens.length;
						if (score >= 0.4 && score > bestTokenScore) {
							bestTokenScore = score;
							bestTokenNode = node;
						}
					}
				}
			}
			return partialMatch ?? roundHit ?? bestTokenNode;
		};

		if (targetId.startsWith('option:')) {
			// 드롭다운 실제 옵션([role="option"], [role="menuitem"])만 탐색
			// (일반 button 폴백을 두면 드롭다운이 닫힌 상태에서 하단 추천 카드 버튼에 오매칭됨)
			return matchFromNodes(
				document.querySelectorAll<HTMLElement>('[role="option"], [role="menuitem"]')
			);
		}

		return matchFromNodes(
			document.querySelectorAll<HTMLElement>(
				'button, [role="tab"], [role="option"], [role="radio"], [role="switch"]'
			)
		);
	}

	return null;
}

function resolveClickableElement(el: HTMLElement): HTMLElement {
	if (el.matches('button, a, input, label, [role="button"], [role="menuitem"], [role="tab"], [role="option"]')) {
		return el;
	}
	return (
		el.querySelector<HTMLElement>(
			'button:not(:disabled), a[href], [role="button"], [role="option"]'
		) ?? el
	);
}

function findVisibleTarget(targetId: string): HTMLElement | null {
	if (typeof document === 'undefined') return null;
	if (
		targetId.startsWith('card:') ||
		targetId.startsWith('chip:') ||
		targetId.startsWith('option:')
	) {
		return findDynamicTarget(targetId);
	}
	const nodes = document.querySelectorAll<HTMLElement>(`[data-ai-target="${CSS.escape(targetId)}"]`);
	for (const node of nodes) {
		if (isElementVisible(node)) return node;
	}
	return null;
}

async function waitForTarget(
	targetId: string,
	timeoutMs: number,
	signal: AbortSignal
): Promise<HTMLElement | null> {
	const deadline = Date.now() + timeoutMs;
	while (!signal.aborted && Date.now() < deadline) {
		const found = findVisibleTarget(targetId);
		if (found) return found;
		await sleep(60, signal);
	}
	return signal.aborted ? null : findVisibleTarget(targetId);
}

function setNativeInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
	const proto =
		input instanceof HTMLTextAreaElement
			? HTMLTextAreaElement.prototype
			: HTMLInputElement.prototype;
	const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
	if (descriptor?.set) {
		descriptor.set.call(input, value);
	} else {
		input.value = value;
	}
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

function resolveVisualAnchor(el: HTMLElement): HTMLElement {
	const targetAttr = el.getAttribute('data-ai-target');
	if (targetAttr === 'filter-date-range' || targetAttr === 'filter-price-range') {
		return el;
	}
	if (
		el instanceof HTMLButtonElement ||
		el instanceof HTMLAnchorElement ||
		el instanceof HTMLInputElement ||
		el instanceof HTMLTextAreaElement ||
		el instanceof HTMLSelectElement ||
		el.matches(
			'[role="button"], [role="radio"], [role="tab"], [role="option"], [role="switch"], [role="gridcell"]'
		)
	) {
		return el;
	}
	const inner = el.querySelector<HTMLElement>(
		'input:not([type="hidden"]), textarea, button, a[href], [role="button"]'
	);
	return inner && isElementVisible(inner) ? inner : el;
}

function waitForRectStable(
	el: HTMLElement,
	maxWaitMs: number,
	signal: AbortSignal
): Promise<void> {
	if (typeof requestAnimationFrame === 'undefined' || signal.aborted) {
		return Promise.resolve();
	}
	return new Promise((resolve) => {
		const deadline = performance.now() + maxWaitMs;
		let last = el.getBoundingClientRect();
		let stableFrames = 0;
		let rafId = 0;

		const finish = () => {
			if (rafId) cancelAnimationFrame(rafId);
			signal.removeEventListener('abort', onAbort);
			resolve();
		};
		const onAbort = () => finish();
		signal.addEventListener('abort', onAbort, { once: true });

		const check = () => {
			if (signal.aborted || !el.isConnected || performance.now() >= deadline) {
				finish();
				return;
			}
			const next = el.getBoundingClientRect();
			const moved =
				Math.abs(next.left - last.left) +
				Math.abs(next.top - last.top) +
				Math.abs(next.width - last.width) +
				Math.abs(next.height - last.height);
			last = next;
			if (moved < 0.6) {
				stableFrames += 1;
				if (stableFrames >= 2) {
					finish();
					return;
				}
			} else {
				stableFrames = 0;
			}
			rafId = requestAnimationFrame(check);
		};
		rafId = requestAnimationFrame(check);
	});
}

/**
 * AI 가상 마우스(Ghost Cursor) 및 UI 자동 조작 드라이버
 * - 조작 중 최상단 투명 차단 레이어로 사용자 오조작을 방지하고 정지 버튼/ESC로만 중단 허용
 * - 완료/중단/실패 결과를 구조화된 AiUiRunResult로 반환해 AI 마무리 응답에 연결
 */
class AiUiDriver {
	visible = $state(false);
	x = $state(0);
	y = $state(0);
	pressing = $state(false);
	caption = $state('');
	ripple = $state<{ x: number; y: number; key: number } | null>(null);
	highlightRect = $state<HighlightRect | null>(null);
	isRunning = $state(false);

	private runAbort: AbortController | null = null;
	private abortedByUser = false;
	private rippleSeq = 0;
	private sx = createSpring(0, 210, 24);
	private sy = createSpring(0, 210, 24);
	private moveResolver: (() => void) | null = null;
	private trackedAnchor: HTMLElement | null = null;

	private loop = createSpringLoop({
		springs: [this.sx, this.sy],
		isSettled: () =>
			Math.abs(this.sx.x - this.sx.t) < 0.8 &&
			Math.abs(this.sy.x - this.sy.t) < 0.8 &&
			Math.abs(this.sx.v) < 3 &&
			Math.abs(this.sy.v) < 3,
		onFrame: () => {
			if (this.trackedAnchor && this.trackedAnchor.isConnected) {
				const r = this.trackedAnchor.getBoundingClientRect();
				if (r.width > 2 && r.height > 2) {
					this.sx.t = r.left + r.width / 2;
					this.sy.t = r.top + r.height / 2;
				}
			}
			this.x = this.sx.x;
			this.y = this.sy.x;
		},
		onSnap: () => {
			this.x = this.sx.x;
			this.y = this.sy.x;
			const resolve = this.moveResolver;
			this.moveResolver = null;
			resolve?.();
		}
	});

	private snapTo(nx: number, ny: number) {
		this.loop.stop();
		this.sx.x = this.sx.t = nx;
		this.sx.v = 0;
		this.sy.x = this.sy.t = ny;
		this.sy.v = 0;
		this.x = nx;
		this.y = ny;
	}

	private moveTo(nx: number, ny: number, signal: AbortSignal): Promise<void> {
		if (signal.aborted) return Promise.resolve();
		if (prefersReducedMotion()) {
			this.snapTo(nx, ny);
			return Promise.resolve();
		}

		return new Promise<void>((resolve) => {
			const done = () => {
				signal.removeEventListener('abort', onAbort);
				this.moveResolver = null;
				resolve();
			};
			const onAbort = () => {
				this.loop.stop();
				done();
			};
			signal.addEventListener('abort', onAbort, { once: true });
			this.moveResolver = done;
			this.sx.t = nx;
			this.sy.t = ny;
			this.loop.wake();
		});
	}

	private async moveToElement(
		el: HTMLElement,
		signal: AbortSignal
	): Promise<{ anchor: HTMLElement; cx: number; cy: number }> {
		const anchor = resolveVisualAnchor(el);
		const initial = anchor.getBoundingClientRect();
		if (initial.top < 20 || initial.bottom > window.innerHeight - 20) {
			anchor.scrollIntoView({ behavior: 'smooth', block: 'center' });
			await waitForRectStable(anchor, 420, signal);
		} else {
			await waitForRectStable(anchor, 180, signal);
		}
		if (signal.aborted) {
			const r = anchor.getBoundingClientRect();
			return { anchor, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
		}

		const startRect = anchor.getBoundingClientRect();
		this.trackedAnchor = anchor;
		try {
			await this.moveTo(
				startRect.left + startRect.width / 2,
				startRect.top + startRect.height / 2,
				signal
			);
		} finally {
			this.trackedAnchor = null;
		}

		const finalRect = anchor.getBoundingClientRect();
		const cx = finalRect.left + finalRect.width / 2;
		const cy = finalRect.top + finalRect.height / 2;
		if (!signal.aborted && (Math.abs(this.x - cx) > 1.5 || Math.abs(this.y - cy) > 1.5)) {
			this.snapTo(cx, cy);
		}
		return { anchor, cx, cy };
	}

	private setHighlightFromElement(el: HTMLElement) {
		const rect = el.getBoundingClientRect();
		const style = window.getComputedStyle(el);
		const parsedRadius = parseFloat(style.borderRadius);
		this.highlightRect = {
			left: rect.left - 3,
			top: rect.top - 3,
			width: rect.width + 6,
			height: rect.height + 6,
			radius: Number.isFinite(parsedRadius) ? Math.min(parsedRadius + 3, 999) : 14
		};
	}

	private async triggerClickEffect(cx: number, cy: number, signal: AbortSignal) {
		this.pressing = true;
		this.ripple = { x: cx, y: cy, key: ++this.rippleSeq };
		await sleep(130, signal);
		this.pressing = false;
	}

	/** 사용자가 정지 버튼 또는 ESC로 수동 중단 */
	stop = () => {
		this.abortedByUser = true;
		this.cancel();
	};

	cancel = () => {
		if (this.runAbort) {
			this.runAbort.abort();
			this.runAbort = null;
		}
		this.loop.stop();
		this.trackedAnchor = null;
		this.moveResolver?.();
		this.moveResolver = null;
		this.visible = false;
		this.pressing = false;
		this.highlightRect = null;
		this.ripple = null;
		this.caption = '';
		this.isRunning = false;
	};

	async runSequence(
		steps: AiUiStep[],
		options: { closeChat?: () => void } = {}
	): Promise<AiUiRunResult> {
		const totalSteps = steps?.length ?? 0;
		if (typeof window === 'undefined' || totalSteps === 0) {
			return {
				status: 'failed',
				completed_steps: 0,
				total_steps: totalSteps,
				details: [],
				error: '실행할 UI 단계가 없습니다.'
			};
		}

		this.cancel();
		this.abortedByUser = false;
		const abortCtrl = new AbortController();
		this.runAbort = abortCtrl;
		const { signal } = abortCtrl;
		this.isRunning = true;

		const details: string[] = [];
		let completedSteps = 0;
		let failedError: string | null = null;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				this.stop();
			}
		};
		window.addEventListener('keydown', onKeyDown, true);

		try {
			const mobile = isMobile.current;
			if (options.closeChat) {
				options.closeChat();
				await sleep(mobile ? 340 : 300, signal);
			}
			if (signal.aborted) {
				return {
					status: 'aborted',
					completed_steps: completedSteps,
					total_steps: totalSteps,
					details
				};
			}

			const startX = mobile ? 36 : Math.max(40, window.innerWidth - 76);
			const startY = mobile ? 36 : Math.max(40, window.innerHeight - 76);
			this.snapTo(startX, startY);
			this.visible = true;

			for (const step of steps) {
				if (signal.aborted) break;

				this.caption = step.caption || '';

				if (step.type === 'set_filter') {
					const rawCat = step.target.replace(/^\/+/, '').toLowerCase();
					const category: FilterableCategoryKey | null =
						rawCat === 'artist' || rawCat === 'concert' || rawCat === 'album' || rawCat === 'goods'
							? rawCat
							: null;
					if (!category) {
						failedError = `지원하지 않는 필터 카테고리입니다: ${step.target}`;
						details.push(`${step.caption || step.target} 실패`);
						break;
					}

					// 1) 다른 탭에 있다면 반드시 가상 마우스로 네비게이션 탭 클릭
					const targetPath = `/${category}`;
					if (window.location.pathname.replace(/\/+$/, '') !== targetPath) {
						const navBtn = await waitForTarget(`nav-${category}`, 900, signal);
						if (!navBtn) {
							failedError = `화면에서 '${category}' 탭 버튼을 찾지 못했습니다.`;
							details.push(`${step.caption || category} 이동 실패`);
							break;
						}
						this.caption = `${category === 'concert' ? '공연' : category === 'artist' ? '아티스트' : category === 'album' ? '앨범' : '굿즈'} 탭 이동`;
						const { cx: nx, cy: ny } = await this.moveToElement(navBtn, signal);
						if (signal.aborted) break;
						await this.triggerClickEffect(nx, ny, signal);
						navBtn.click();
						navBtn.blur();
						await sleep(380, signal);
						if (signal.aborted) break;
					}

					const ctrl = getActiveContentSectionController();
					if (!ctrl) {
						failedError = '현재 화면의 필터 컨트롤러를 찾지 못했습니다.';
						details.push(`${step.caption || '필터 적용'} 실패`);
						break;
					}

					const f = step.filters ?? {};
					if (f.feedMode === 'recommend' || f.feedMode === 'popular' || f.feedMode === 'follow') {
						const feedLabel =
							f.feedMode === 'recommend' ? '추천' : f.feedMode === 'popular' ? '인기' : '팔로우';
						if (!mobile) {
							const feedEl = await waitForTarget(`chip:${feedLabel}`, 700, signal);
							if (feedEl && !signal.aborted) {
								this.caption = `${feedLabel} 피드 전환`;
								const { cx: fdx, cy: fdy } = await this.moveToElement(feedEl, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(fdx, fdy, signal);
								feedEl.click();
								feedEl.blur();
							}
						} else {
							const feedMenuBtn = await waitForTarget('feed-option', 700, signal);
							if (feedMenuBtn && !signal.aborted) {
								this.caption = '피드 메뉴 열기';
								const { cx: fmx, cy: fmy } = await this.moveToElement(feedMenuBtn, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(fmx, fmy, signal);
								resolveClickableElement(feedMenuBtn).click();
								await sleep(260, signal);
								if (signal.aborted) break;
								const optEl = await waitForTarget(`option:${feedLabel}`, 700, signal);
								if (optEl && !signal.aborted) {
									this.caption = `${feedLabel} 피드 선택`;
									const { cx: ox, cy: oy } = await this.moveToElement(optEl, signal);
									if (signal.aborted) break;
									await this.triggerClickEffect(ox, oy, signal);
									optEl.click();
									optEl.blur();
								}
							}
						}
						await sleep(220, signal);
						if (signal.aborted) break;
					}

					// 2) 필터 드로어를 실제로 열어 사용자가 적용 과정을 볼 수 있게 함
					const hasDrawerFilter = Boolean(
						f.reset !== undefined ||
						(Array.isArray(f.regions) && f.regions.length > 0) ||
						(Array.isArray(f.genres) && f.genres.length > 0) ||
						(Array.isArray(f.artistGenders) && f.artistGenders.length > 0) ||
						(Array.isArray(f.artistTypes) && f.artistTypes.length > 0) ||
						(Array.isArray(f.concertTypes) && f.concertTypes.length > 0) ||
						(Array.isArray(f.forms) && f.forms.length > 0) ||
						(Array.isArray(f.statuses) && f.statuses.length > 0) ||
						(Array.isArray(f.dateRange) && f.dateRange.length === 2) ||
						(Array.isArray(f.priceRange) && f.priceRange.length === 2) ||
						typeof f.excludeSoldOut === 'boolean'
					);
					if (hasDrawerFilter && !ctrl.isFilterOpen(category)) {
						const openBtn = await waitForTarget('filter-toggle', 900, signal);
						if (!openBtn) {
							failedError = '화면에서 필터 버튼을 찾지 못했습니다.';
							details.push('필터 열기 실패');
							break;
						}
						this.caption = '필터 열기';
						const { cx: fx, cy: fy } = await this.moveToElement(openBtn, signal);
						if (signal.aborted) break;
						await this.triggerClickEffect(fx, fy, signal);
						openBtn.click();
						openBtn.blur();
						await sleep(340, signal);
						if (signal.aborted) break;
					}

					if (hasDrawerFilter && f.reset !== false && ctrl.hasActiveFilters(category)) {
						const resetBtn = await waitForTarget('filter-reset', 600, signal);
						if (resetBtn && !signal.aborted) {
							this.caption = '기존 필터 초기화';
							const { cx: rx, cy: ry } = await this.moveToElement(resetBtn, signal);
							if (signal.aborted) break;
							await this.triggerClickEffect(rx, ry, signal);
							resetBtn.click();
							resetBtn.blur();
							await sleep(200, signal);
							if (signal.aborted) break;
						}
					}

					// 3) 칩/토글 필터는 실제 화면의 칩 버튼을 가상 마우스로 클릭
					const chipCodes: string[] = [
						...(Array.isArray(f.regions) ? f.regions : []),
						...(Array.isArray(f.genres) ? f.genres : []),
						...(Array.isArray(f.artistGenders) ? f.artistGenders : []),
						...(Array.isArray(f.artistTypes) ? f.artistTypes : []),
						...(Array.isArray(f.concertTypes) ? f.concertTypes : []),
						...(Array.isArray(f.forms) ? f.forms : []),
						...(Array.isArray(f.statuses) ? f.statuses.filter((s) => s !== 'CLOSED') : [])
					];
					const chipLabels: string[] = chipCodes
						.map((code) => FILTER_CODE_TO_LABEL[code] ?? code)
						.filter(Boolean);
					if (Array.isArray(f.statuses) && f.statuses.includes('CLOSED')) {
						chipLabels.push('종료된 공연 포함');
					}
					if (f.excludeSoldOut) {
						chipLabels.push('품절 제외');
					}

					for (const label of chipLabels) {
						if (signal.aborted) break;
						const chipEl = await waitForTarget(`chip:${label}`, 500, signal);
						if (!chipEl) continue;
						this.caption = `${label} 선택`;
						const { cx: chipX, cy: chipY } = await this.moveToElement(chipEl, signal);
						if (signal.aborted) break;
						await this.triggerClickEffect(chipX, chipY, signal);
						chipEl.click();
						chipEl.blur();
						await sleep(140, signal);
					}
					if (signal.aborted) break;

					// 4) 날짜 범위: 실제 달력의 시작일 셀 -> 종료일 셀을 가상 마우스로 직접 클릭
					if (Array.isArray(f.dateRange) && f.dateRange.length === 2) {
						const startIso = String(f.dateRange[0]);
						const endIso = String(f.dateRange[1]);
						const dateEl = await waitForTarget('filter-date-range', 700, signal);
						if (dateEl && !signal.aborted) {
							const clickDateCell = async (iso: string, label: string) => {
								const findVisibleCell = (): HTMLElement | null => {
									const cells = dateEl.querySelectorAll<HTMLElement>(
										`[data-date="${CSS.escape(iso)}"]`
									);
									for (const c of cells) {
										if (isElementVisible(c)) return c;
									}
									return null;
								};

								// 현재 달력에 해당 날짜가 없으면 이전/다음 달 화살표를 클릭해 이동
								for (let hop = 0; hop < 12 && !signal.aborted; hop++) {
									if (findVisibleCell()) break;
									const anyCell = Array.from(
										dateEl.querySelectorAll<HTMLElement>('[data-date]')
									).find((c) => isElementVisible(c));
									const shownIso = anyCell?.dataset.date ?? '';
									if (!shownIso) break;
									const goNext = iso > shownIso;
									const arrow = dateEl.querySelector<HTMLButtonElement>(
										goNext ? 'button[aria-label="다음 달"]' : 'button[aria-label="이전 달"]'
									);
									if (!arrow || arrow.disabled) break;
									this.caption = goNext ? '다음 달 이동' : '이전 달 이동';
									const { cx: ax, cy: ay } = await this.moveToElement(arrow, signal);
									if (signal.aborted) return;
									await this.triggerClickEffect(ax, ay, signal);
									arrow.click();
									arrow.blur();
									await sleep(340, signal);
								}

								const cell = findVisibleCell();
								if (!cell || signal.aborted) return;
								this.caption = label;
								const { cx, cy } = await this.moveToElement(cell, signal);
								if (signal.aborted) return;
								await this.triggerClickEffect(cx, cy, signal);
								cell.dispatchEvent(
									new PointerEvent('pointerdown', {
										bubbles: true,
										cancelable: true,
										clientX: cx,
										clientY: cy,
										button: 0,
										pointerId: 1
									})
								);
								cell.dispatchEvent(
									new PointerEvent('pointerup', {
										bubbles: true,
										cancelable: true,
										clientX: cx,
										clientY: cy,
										button: 0,
										pointerId: 1
									})
								);
								await sleep(220, signal);
							};

							await clickDateCell(startIso, `시작일 ${startIso}`);
							if (!signal.aborted && endIso !== startIso) {
								await clickDateCell(endIso, `종료일 ${endIso}`);
							}
						}
						if (!signal.aborted) {
							const cur = cloneContentFilterState(ctrl.getFilterState(category));
							if (!cur.dateRange || cur.dateRange[0] !== startIso || cur.dateRange[1] !== endIso) {
								cur.dateRange = [startIso, endIso];
								ctrl.updateCategoryFilter(category, cur);
							}
							await sleep(260, signal);
						}
						if (signal.aborted) break;
					}

					// 가격대 슬라이더: 트랙 위의 최소가 위치 -> 최대가 위치로 커서 이동하며 적용
					if (Array.isArray(f.priceRange) && f.priceRange.length === 2) {
						const lo = Number(f.priceRange[0]);
						const hi = Number(f.priceRange[1]);
						const priceEl = await waitForTarget('filter-price-range', 700, signal);
						if (priceEl && !signal.aborted) {
							const pInit = priceEl.getBoundingClientRect();
							if (pInit.top < 20 || pInit.bottom > window.innerHeight - 20) {
								priceEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
								await waitForRectStable(priceEl, 420, signal);
							}
							const track = priceEl.querySelector<HTMLElement>('.range-track') ?? priceEl;
							const tRect = track.getBoundingClientRect();
							const span = Math.max(1, DEFAULT_PRICE_MAX - DEFAULT_PRICE_MIN);
							const loRatio = Math.max(0, Math.min(1, (lo - DEFAULT_PRICE_MIN) / span));
							const hiRatio = Math.max(0, Math.min(1, (hi - DEFAULT_PRICE_MIN) / span));
							const ty = tRect.top + tRect.height / 2;

							if (lo > DEFAULT_PRICE_MIN) {
								const lx = tRect.left + tRect.width * loRatio;
								this.caption = `최소 ${lo.toLocaleString('ko-KR')}원`;
								await this.moveTo(lx, ty, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(lx, ty, signal);
							}
							if (hi < DEFAULT_PRICE_MAX) {
								const hx = tRect.left + tRect.width * hiRatio;
								this.caption = `최대 ${hi.toLocaleString('ko-KR')}원`;
								await this.moveTo(hx, ty, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(hx, ty, signal);
							}
						}
						const cur = cloneContentFilterState(ctrl.getFilterState(category));
						cur.priceRange = [lo, hi];
						ctrl.updateCategoryFilter(category, cur);
						await sleep(360, signal);
						if (signal.aborted) break;
					}

					// 5) 필터 드로어를 가상 마우스로 닫아 필터링된 결과를 바로 보여줌
					if (ctrl.isFilterOpen(category)) {
						const closeBtn = await waitForTarget('filter-toggle', 700, signal);
						if (closeBtn && !signal.aborted) {
							this.caption = '필터 적용 완료';
							const { cx: clx, cy: cly } = await this.moveToElement(closeBtn, signal);
							if (signal.aborted) break;
							await this.triggerClickEffect(clx, cly, signal);
							closeBtn.click();
							closeBtn.blur();
						}
						await sleep(220, signal);
						if (signal.aborted) break;
					}

					// 6) 검색어가 있으면 가상 마우스로 검색창 클릭 후 한 글자씩 타이핑
					if (typeof f.q === 'string' && f.q.trim()) {
						const queryText = f.q.trim();
						const searchEl = await waitForTarget('search-input', 700, signal);
						if (searchEl && !signal.aborted) {
							this.caption = `'${queryText}' 검색`;
							const { cx: sx, cy: sy } = await this.moveToElement(searchEl, signal);
							if (signal.aborted) break;
							await this.triggerClickEffect(sx, sy, signal);
							if (signal.aborted) break;

							const resolveSearchInput = (): HTMLInputElement | HTMLTextAreaElement | null =>
								searchEl instanceof HTMLInputElement || searchEl instanceof HTMLTextAreaElement
									? searchEl
									: searchEl.querySelector<HTMLInputElement | HTMLTextAreaElement>(
										'input, textarea'
									);

							let inputEl = resolveSearchInput();
							if (!inputEl) {
								const trigger =
									searchEl.querySelector<HTMLElement>('button, [role="button"]') ?? searchEl;
								trigger.click();
								const deadline = Date.now() + 700;
								while (!signal.aborted && Date.now() < deadline) {
									inputEl = resolveSearchInput();
									if (inputEl) break;
									await sleep(40, signal);
								}
							} else {
								inputEl.click();
							}

							if (inputEl && !signal.aborted) {
								inputEl.focus();
								if (prefersReducedMotion()) {
									setNativeInputValue(inputEl, queryText);
								} else {
									let acc = '';
									for (const ch of queryText) {
										if (signal.aborted) break;
										acc += ch;
										setNativeInputValue(inputEl, acc);
										await sleep(42, signal);
									}
								}
								if (!signal.aborted) {
									inputEl.dispatchEvent(
										new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
									);
								}
							}
						}
					}

					await sleep(260, signal);
					if (!signal.aborted) {
						completedSteps += 1;
						details.push(step.caption || '필터 적용');
					}
					continue;
				}

				let el = await waitForTarget(step.target, 900, signal);

				// PC 프로필 드롭다운 내부 항목이면 먼저 프로필 메뉴를 클릭해 펼친 뒤 탐색
				if (!el && !mobile && PC_PROFILE_MENU_TARGETS.has(step.target)) {
					const menuTrigger = findVisibleTarget('profile-menu');
					if (menuTrigger) {
						const mRect = menuTrigger.getBoundingClientRect();
						await this.moveTo(mRect.left + mRect.width / 2, mRect.top + mRect.height / 2, signal);
						if (signal.aborted) break;
						await this.triggerClickEffect(
							mRect.left + mRect.width / 2,
							mRect.top + mRect.height / 2,
							signal
						);
						menuTrigger.click();
						menuTrigger.blur();
						await sleep(280, signal);
						el = await waitForTarget(step.target, 1400, signal);
					}
				}

				if (!el && step.target === 'filter-reset') {
					const ctrl = getActiveContentSectionController();
					const seg = window.location.pathname.replace(/^\/+/, '').split('/')[0]?.toLowerCase() ?? '';
					const activeCat: FilterableCategoryKey | null =
						seg === 'artist' || seg === 'concert' || seg === 'album' || seg === 'goods'
							? seg
							: null;
					if (ctrl && activeCat && !ctrl.hasActiveFilters(activeCat)) {
						completedSteps += 1;
						details.push('적용된 필터가 없어 이미 초기화된 상태');
						continue;
					}
				}

				if (!el && !mobile && step.target === 'alert-close') {
					el = findVisibleTarget('detail-back');
				}

						if (
							!el &&
							(step.target.startsWith('mypage-menu-') ||
								(mobile && (step.target === 'nav-cart' || step.target === 'bgm-toggle')))
						) {
							// 1) 모바일 마이페이지 상세 화면 내부에 있다면 먼저 뒤로가기 버튼으로 허브 복귀
							const backBtn = mobile ? findVisibleTarget('mypage-back') : null;
							if (backBtn) {
								this.caption = '마이페이지 목록으로';
								const { cx: bx, cy: by } = await this.moveToElement(backBtn, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(bx, by, signal);
								backBtn.click();
								backBtn.blur();
								await sleep(340, signal);
								el = await waitForTarget(step.target, 1000, signal);
							}
							// 2) 다른 탭(/concert 등)에 있다면 먼저 마이페이지 탭 클릭
							if (!el && !signal.aborted) {
								let mypageTab = findVisibleTarget('nav-mypage');
								if (!mypageTab && !mobile) {
									const menuTrigger = findVisibleTarget('profile-menu');
									if (menuTrigger) {
										const { cx: pmx, cy: pmy } = await this.moveToElement(menuTrigger, signal);
										if (signal.aborted) break;
										await this.triggerClickEffect(pmx, pmy, signal);
										menuTrigger.click();
										menuTrigger.blur();
										await sleep(280, signal);
										mypageTab = await waitForTarget('nav-mypage', 1000, signal);
									}
								}
								if (mypageTab && !signal.aborted) {
									this.caption = '마이페이지 열기';
									const { cx: mx, cy: my } = await this.moveToElement(mypageTab, signal);
									if (signal.aborted) break;
									await this.triggerClickEffect(mx, my, signal);
									mypageTab.click();
									mypageTab.blur();
									await sleep(360, signal);
									el = await waitForTarget(step.target, 1400, signal);
								}
							}
						}

						// 드롭다운을 열지 않고 바로 option:<라벨>을 호출한 경우, 열려 있는 드롭다운이 없으면 자동 오픈
						if (!el && step.target.startsWith('option:')) {
							for (const ddTarget of ['detail-option-select', 'detail-primary-option']) {
								const ddEl = findVisibleTarget(ddTarget);
								if (!ddEl || signal.aborted) continue;
								const trig = resolveClickableElement(ddEl);
								if (trig.getAttribute('aria-expanded') === 'true') continue;
								this.caption = '옵션 목록 열기';
								const { cx: ddx, cy: ddy } = await this.moveToElement(ddEl, signal);
								if (signal.aborted) break;
								await this.triggerClickEffect(ddx, ddy, signal);
								trig.click();
								await sleep(360, signal);
								el = await waitForTarget(step.target, 700, signal);
								if (el) break;
								// 해당 드롭다운에 없는 옵션이면 닫고 다음 드롭다운 탐색
								trig.click();
								await sleep(200, signal);
							}
						}

						if (!el) {
							// 검색 디바운스(500ms) + API 로딩 + 전환 애니메이션을 고려해 card: 타겟은 충분히 대기
							const waitMs = step.target.startsWith('card:') ? 3600 : 1800;
							el = await waitForTarget(step.target, waitMs, signal);
						}
						if (signal.aborted) break;
						if (!el) {
							failedError = `화면에서 '${step.target}' 요소를 찾지 못했습니다.`;
							details.push(`${step.caption || step.target} 실패`);
							break;
						}

						const { anchor, cx, cy } = await this.moveToElement(el, signal);
						if (signal.aborted) break;

						if (step.type === 'highlight') {
							this.setHighlightFromElement(anchor);
							await sleep(1500, signal);
							this.highlightRect = null;
							if (!signal.aborted) {
								completedSteps += 1;
								details.push(step.caption || `${step.target} 강조 안내`);
							}
							continue;
						}

						this.highlightRect = null;
						await sleep(90, signal);
						if (signal.aborted) break;

						if (step.type === 'click') {
							const beforePath = window.location.pathname;
							let clickable = resolveClickableElement(el);
							const isDisabledEl = (node: HTMLElement): boolean =>
								(node instanceof HTMLButtonElement && node.disabled) ||
								node.getAttribute('aria-disabled') === 'true';

							// 옵션/형태 변경 직후 비동기 재고 로딩 중일 수 있으므로 잠시(최대 900ms) 활성화 대기
							if (isDisabledEl(clickable)) {
								const enableDeadline = Date.now() + 900;
								while (!signal.aborted && Date.now() < enableDeadline) {
									await sleep(90, signal);
									const refreshed = findVisibleTarget(step.target);
									if (refreshed) {
										el = refreshed;
										clickable = resolveClickableElement(el);
										if (!isDisabledEl(clickable)) break;
									}
								}
							}
							if (signal.aborted) break;

							// 품절·조건 미충족 등으로 비활성화된 버튼 클릭 시 성공으로 오보고하지 않고 즉시 실패 반환 (AI 재시도 유도)
							if (isDisabledEl(clickable)) {
								failedError = `'${step.target}' 버튼이 비활성화(현재 선택된 형태/옵션이 품절) 상태입니다. 앨범 상세에서는 먼저 'detail-primary-option' 클릭 후 판매 중인 형태(예: 'option:CD', 'option:LP', 'option:카세트')를 선택한 뒤 수량('detail-qty-plus')과 장바구니 담기('detail-add-cart')를 실행하세요.`;
								details.push(`${step.caption || step.target} 비활성화됨`);
								break;
							}
							await this.triggerClickEffect(cx, cy, signal);
							if (signal.aborted) break;
							clickable.click();
							clickable.blur();
							if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
								document.activeElement.blur();
							}
							await sleep(400, signal);
							if (signal.aborted) break;

							// 카드 클릭 후 상세 페이지가 실제로 열렸는지 검증 (품절/비활성 카드 오작동 방지)
							if (step.target.startsWith('card:')) {
								const openedDetail =
									window.location.pathname !== beforePath || Boolean(findVisibleTarget('detail-back'));
								if (!openedDetail) {
									failedError = `'${step.target}' 카드를 클릭했지만 상세 페이지가 열리지 않았습니다 (품절 또는 비활성 항목일 수 있습니다).`;
									details.push(`${step.caption || step.target} 상세 진입 실패`);
									break;
								}
							}

							completedSteps += 1;
							details.push(step.caption || `${step.target} 클릭`);
							continue;
						}

						if (step.type === 'type') {
							await this.triggerClickEffect(cx, cy, signal);
							if (signal.aborted) break;

							const resolveInput = (): HTMLInputElement | HTMLTextAreaElement | null =>
								el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
									? el
									: el.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');

							let inputEl = resolveInput();
							if (!inputEl) {
								// FdContentSearchInput처럼 닫힘 상태 버튼 클릭 후 <input>이 마운트되는 경우 내부 버튼 클릭
								const trigger = el.querySelector<HTMLElement>('button, [role="button"]') ?? el;
								trigger.click();
								const waitDeadline = Date.now() + 700;
								while (!signal.aborted && Date.now() < waitDeadline) {
									inputEl = resolveInput();
									if (inputEl) break;
									await sleep(40, signal);
								}
							} else {
								inputEl.click();
							}
							if (signal.aborted) break;

							if (!inputEl) {
								failedError = `'${step.target}' 내부 입력창을 찾지 못했습니다.`;
								details.push(`${step.caption || step.target} 입력 실패`);
								break;
							}

							inputEl.focus();
							const textToType = step.text || '';
							if (prefersReducedMotion()) {
								setNativeInputValue(inputEl, textToType);
							} else {
								let acc = '';
								for (const ch of textToType) {
									if (signal.aborted) break;
									acc += ch;
									setNativeInputValue(inputEl, acc);
									await sleep(42, signal);
								}
							}
							if (!signal.aborted) {
								inputEl.dispatchEvent(
									new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })
								);
								completedSteps += 1;
								details.push(step.caption || `'${textToType}' 입력`);
								// 검색창 입력 시 500ms 디바운스 이후 API 요청이 발사되도록 충분히 대기
								await sleep(step.target === 'search-input' ? 680 : 260, signal);
							}
						}
					}

					if (!signal.aborted && !failedError) {
						await sleep(420, signal);
					}
				} finally {
					window.removeEventListener('keydown', onKeyDown, true);
					if (this.runAbort === abortCtrl) {
						this.visible = false;
						this.pressing = false;
						this.highlightRect = null;
						this.ripple = null;
						this.caption = '';
						this.isRunning = false;
						this.runAbort = null;
					}
				}

				if (this.abortedByUser || signal.aborted) {
					return {
						status: 'aborted',
						completed_steps: completedSteps,
						total_steps: totalSteps,
						details
					};
				}
				if (failedError) {
					return {
						status: 'failed',
						completed_steps: completedSteps,
						total_steps: totalSteps,
						details,
						error: failedError
					};
				}
				return {
					status: 'completed',
					completed_steps: completedSteps,
					total_steps: totalSteps,
					details
				};
			}
		}

export const aiUiDriver = new AiUiDriver();
