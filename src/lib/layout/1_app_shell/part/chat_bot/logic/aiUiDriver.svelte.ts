import { goto } from '$app/navigation';
import { isMobile } from '#lib/common/logic';
import { createSpring, createSpringLoop, prefersReducedMotion } from '#lib/common/type/spring';

export interface AiUiStep {
	type: 'click' | 'type' | 'highlight' | 'navigate';
	target: string;
	text?: string;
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
