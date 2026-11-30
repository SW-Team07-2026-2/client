import { goto } from '$app/navigation';
import { isMobile } from '#lib/common/logic';
import {
	ALBUM_FORM_OPTIONS,
	ARTIST_GENDER_OPTIONS,
	ARTIST_TYPE_OPTIONS,
	CONCERT_REGION_OPTIONS,
	CONCERT_STATUS_OPTIONS,
	CONCERT_TYPE_OPTIONS,
	GENRES,
	GOODS_FORM_OPTIONS,
	cloneContentFilterState,
	createEmptyFilterSlice,
	type ContentFilterState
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
	type: 'click' | 'type' | 'highlight' | 'navigate' | 'set_filter';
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
	return (raw ?? '').replace(/\s+/g, '').toLowerCase();
}

function findDynamicTarget(targetId: string): HTMLElement | null {
	if (typeof document === 'undefined') return null;

	// 1) 동적 카드 선택: card:<키워드> (빈 값 또는 'first'면 첫 번째 표시 카드, 품절 상품 자동 후순위)
	if (targetId.startsWith('card:')) {
		const keyword = normalizeMatchText(targetId.slice(5));
		const allowSoldOut = keyword.includes('품절');
		const scope = document.querySelector('main') ?? document.body;
		const candidates = scope.querySelectorAll<HTMLElement>(
			'a[href^="/artist/"], a[href^="/concert/"], a[href^="/album/"], a[href^="/goods/"], article a, article button'
		);
		const visibleCards: HTMLElement[] = [];
		for (const node of candidates) {
			if (!isElementVisible(node)) continue;
			const rect = node.getBoundingClientRect();
			if (rect.width < 60 && rect.height < 60) continue;
			visibleCards.push(node);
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
		for (const card of orderedCards) {
			const hay = normalizeMatchText(
				card.closest('article')?.textContent || card.textContent || card.getAttribute('aria-label')
			);
			if (hay.includes(keyword)) return card;
		}
		return null;
	}

	// 2) 동적 필터 칩 / 피드 탭 / 드롭다운 옵션 선택: chip:<라벨> 또는 option:<라벨>
	if (targetId.startsWith('chip:') || targetId.startsWith('option:')) {
		const query = normalizeMatchText(targetId.slice(targetId.indexOf(':') + 1));
		if (!query) return null;
		const selector = targetId.startsWith('option:')
			? '[role="option"], [role="menuitem"], button'
			: 'button, [role="tab"], [role="option"], [role="radio"], [role="switch"]';
		const nodes = document.querySelectorAll<HTMLElement>(selector);
		let partialMatch: HTMLElement | null = null;
		for (const node of nodes) {
			if (!isElementVisible(node)) continue;
			// AI 정지 버튼이나 챗봇 내부 버튼은 제외
			if (node.closest('.ai-stop-dock, .morph-chat-panel, .embedded-chat-root')) continue;
			const text = normalizeMatchText(node.textContent || node.getAttribute('aria-label'));
			if (!text) continue;
			if (text === query) return node;
			if (!partialMatch && text.includes(query)) {
				partialMatch = node;
			}
		}
		return partialMatch;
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

	private loop = createSpringLoop({
		springs: [this.sx, this.sy],
		isSettled: () =>
			Math.abs(this.sx.x - this.sx.t) < 0.8 &&
			Math.abs(this.sy.x - this.sy.t) < 0.8 &&
			Math.abs(this.sx.v) < 3 &&
			Math.abs(this.sy.v) < 3,
		onFrame: () => {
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

				if (step.type === 'navigate') {
					await goto(step.target);
					await sleep(340, signal);
					if (!signal.aborted) {
						completedSteps += 1;
						details.push(step.caption || `${step.target} 이동`);
					}
					continue;
				}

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

					// 1) 다른 탭에 있다면 가상 마우스로 네비게이션 탭 클릭 (미발견 시 goto 폴백)
					const targetPath = `/${category}`;
					if (window.location.pathname.replace(/\/+$/, '') !== targetPath) {
						const navBtn = await waitForTarget(`nav-${category}`, 700, signal);
						if (navBtn && !signal.aborted) {
							this.caption = `${category === 'concert' ? '공연' : category === 'artist' ? '아티스트' : category === 'album' ? '앨범' : '굿즈'} 탭 이동`;
							const nRect = navBtn.getBoundingClientRect();
							await this.moveTo(nRect.left + nRect.width / 2, nRect.top + nRect.height / 2, signal);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								nRect.left + nRect.width / 2,
								nRect.top + nRect.height / 2,
								signal
							);
							navBtn.click();
							navBtn.blur();
						} else {
							await goto(targetPath);
						}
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
						const feedEl =
							(await waitForTarget(`chip:${feedLabel}`, 400, signal)) ??
							(mobile ? await waitForTarget('feed-option', 400, signal) : null);
						if (feedEl && !signal.aborted) {
							this.caption = `${feedLabel} 피드 전환`;
							const fdRect = feedEl.getBoundingClientRect();
							await this.moveTo(
								fdRect.left + fdRect.width / 2,
								fdRect.top + fdRect.height / 2,
								signal
							);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								fdRect.left + fdRect.width / 2,
								fdRect.top + fdRect.height / 2,
								signal
							);
							if (!mobile) {
								feedEl.click();
								feedEl.blur();
							}
						}
						ctrl.setFeedMode(f.feedMode);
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
						if (openBtn && !signal.aborted) {
							this.caption = '필터 열기';
							const fRect = openBtn.getBoundingClientRect();
							await this.moveTo(fRect.left + fRect.width / 2, fRect.top + fRect.height / 2, signal);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								fRect.left + fRect.width / 2,
								fRect.top + fRect.height / 2,
								signal
							);
							openBtn.click();
							openBtn.blur();
						} else {
							ctrl.setFilterOpen(category, true);
						}
						await sleep(340, signal);
						if (signal.aborted) break;
					}

					if (hasDrawerFilter && f.reset !== false && ctrl.hasActiveFilters(category)) {
						ctrl.resetCategoryFilter(category);
						await sleep(160, signal);
						if (signal.aborted) break;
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
						const cInit = chipEl.getBoundingClientRect();
						if (cInit.top < 20 || cInit.bottom > window.innerHeight - 20) {
							chipEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
							await sleep(220, signal);
						}
						if (signal.aborted) break;
						const cRect = chipEl.getBoundingClientRect();
						this.caption = `${label} 선택`;
						await this.moveTo(cRect.left + cRect.width / 2, cRect.top + cRect.height / 2, signal);
						if (signal.aborted) break;
						await this.triggerClickEffect(
							cRect.left + cRect.width / 2,
							cRect.top + cRect.height / 2,
							signal
						);
						chipEl.click();
						chipEl.blur();
						await sleep(180, signal);
					}
					if (signal.aborted) break;

					// 4) 날짜 범위 / 가격대 슬라이더는 해당 파트 위로 커서를 이동해 시각적으로 적용
					if (Array.isArray(f.dateRange) && f.dateRange.length === 2) {
						const dateEl = await waitForTarget('filter-date-range', 600, signal);
						if (dateEl && !signal.aborted) {
							const dInit = dateEl.getBoundingClientRect();
							if (dInit.top < 20 || dInit.bottom > window.innerHeight - 20) {
								dateEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
								await sleep(240, signal);
							}
							const dRect = dateEl.getBoundingClientRect();
							this.caption = `${f.dateRange[0]} ~ ${f.dateRange[1]}`;
							await this.moveTo(
								dRect.left + dRect.width / 2,
								dRect.top + dRect.height / 2,
								signal
							);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								dRect.left + dRect.width / 2,
								dRect.top + dRect.height / 2,
								signal
							);
						}
						const cur = cloneContentFilterState(ctrl.getFilterState(category));
						cur.dateRange = [String(f.dateRange[0]), String(f.dateRange[1])];
						ctrl.updateCategoryFilter(category, cur);
						await sleep(480, signal);
						if (signal.aborted) break;
					}

					if (Array.isArray(f.priceRange) && f.priceRange.length === 2) {
						const priceEl = await waitForTarget('filter-price-range', 600, signal);
						if (priceEl && !signal.aborted) {
							const pInit = priceEl.getBoundingClientRect();
							if (pInit.top < 20 || pInit.bottom > window.innerHeight - 20) {
								priceEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
								await sleep(240, signal);
							}
							const pRect = priceEl.getBoundingClientRect();
							this.caption = '가격대 설정';
							await this.moveTo(
								pRect.left + pRect.width / 2,
								pRect.top + pRect.height / 2,
								signal
							);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								pRect.left + pRect.width / 2,
								pRect.top + pRect.height / 2,
								signal
							);
						}
						const cur = cloneContentFilterState(ctrl.getFilterState(category));
						cur.priceRange = [Number(f.priceRange[0]), Number(f.priceRange[1])];
						ctrl.updateCategoryFilter(category, cur);
						await sleep(450, signal);
						if (signal.aborted) break;
					}

					// 누락된 필터가 없도록 최종 상태 동기화 보장 (피드 탭만 전환한 경우 기존 필터 유지)
					if (hasDrawerFilter) {
						const current = ctrl.getFilterState(category);
						const base: ContentFilterState =
							f.reset === false
								? cloneContentFilterState(current)
								: { ...createEmptyFilterSlice(), sort: current.sort };
						const nextState: ContentFilterState = {
							...base,
							...(Array.isArray(f.genres) ? { genres: [...f.genres] } : {}),
							...(Array.isArray(f.artistGenders) ? { artistGenders: [...f.artistGenders] } : {}),
							...(Array.isArray(f.artistTypes) ? { artistTypes: [...f.artistTypes] } : {}),
							...(Array.isArray(f.regions) ? { regions: [...f.regions] } : {}),
							...(Array.isArray(f.statuses) ? { statuses: [...f.statuses] } : {}),
							...(Array.isArray(f.concertTypes) ? { concertTypes: [...f.concertTypes] } : {}),
							...(Array.isArray(f.forms) ? { forms: [...f.forms] } : {}),
							...(Array.isArray(f.priceRange) && f.priceRange.length === 2
								? { priceRange: [Number(f.priceRange[0]), Number(f.priceRange[1])] }
								: {}),
							...(Array.isArray(f.dateRange) && f.dateRange.length === 2
								? { dateRange: [String(f.dateRange[0]), String(f.dateRange[1])] }
								: {}),
							...(typeof f.excludeSoldOut === 'boolean' ? { excludeSoldOut: f.excludeSoldOut } : {})
						};
						ctrl.updateCategoryFilter(category, nextState);
					}

					if (typeof f.q === 'string' && f.q.trim()) {
						ctrl.submitSearch(f.q.trim());
					}

					// 5) 필터 드로어를 닫아 필터링된 결과를 바로 보여줌
					if (ctrl.isFilterOpen(category)) {
						const closeBtn = await waitForTarget('filter-toggle', 500, signal);
						if (closeBtn && !signal.aborted) {
							this.caption = '필터 적용 완료';
							const clRect = closeBtn.getBoundingClientRect();
							await this.moveTo(
								clRect.left + clRect.width / 2,
								clRect.top + clRect.height / 2,
								signal
							);
							if (signal.aborted) break;
							await this.triggerClickEffect(
								clRect.left + clRect.width / 2,
								clRect.top + clRect.height / 2,
								signal
							);
							closeBtn.click();
							closeBtn.blur();
						} else {
							ctrl.setFilterOpen(category, false);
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

				if (!el && mobile && step.target === 'nav-cart') {
					await goto('/cart');
					await sleep(340, signal);
					if (!signal.aborted) {
						completedSteps += 1;
						details.push(step.caption || '장바구니 이동');
					}
					continue;
				}

				if (!el) {
					el = await waitForTarget(step.target, 1600, signal);
				}
				if (signal.aborted) break;
				if (!el) {
					failedError = `화면에서 '${step.target}' 요소를 찾지 못했습니다.`;
					details.push(`${step.caption || step.target} 실패`);
					break;
				}

				const initialRect = el.getBoundingClientRect();
				if (initialRect.top < 20 || initialRect.bottom > window.innerHeight - 20) {
					el.scrollIntoView({ behavior: 'smooth', block: 'center' });
					await sleep(300, signal);
				}
				if (signal.aborted) break;

				const rect = el.getBoundingClientRect();
				const cx = rect.left + rect.width / 2;
				const cy = rect.top + rect.height / 2;

				await this.moveTo(cx, cy, signal);
				if (signal.aborted) break;

				if (step.type === 'highlight') {
					this.setHighlightFromElement(el);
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
					await this.triggerClickEffect(cx, cy, signal);
					if (signal.aborted) break;
					const clickable = resolveClickableElement(el);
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
						await sleep(260, signal);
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
