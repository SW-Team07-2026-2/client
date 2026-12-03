<script lang="ts">
	/**
	 * Kokonut UI Typewriter (v1.1.0) Svelte 5 포팅
	 * - 자연스러운 타이핑 속도 분산, QWERTY 인접 키 오타 교정,
	 *   backspace / select 삭제 모드, 뷰포트 이탈 자동 일시정지,
	 *   reduced-motion 대응 및 레이아웃 시프트 방지 그리드 구조를 지원합니다.
	 */
	import { untrack } from 'svelte';

	export interface TypewriterSequence {
		text: string;
		deleteAfter?: boolean;
		pauseAfter?: number;
	}

	export interface TypewriterProgress {
		sequenceIndex: number;
		charIndex: number;
		textLength: number;
		deleting: boolean;
	}

	export type TypewriterElement = 'div' | 'p' | 'span' | 'h1' | 'h2' | 'h3';

	interface Props {
		sequences?: TypewriterSequence[];
		typingSpeed?: number;
		startDelay?: number;
		autoLoop?: boolean;
		loopDelay?: number;
		deleteSpeed?: number;
		pauseBeforeDelete?: number;
		naturalVariance?: boolean;
		/**
		 * 문구 삭제 방식:
		 * - `'backspace'`: 한 글자씩 백스페이스 삭제
		 * - `'select'`: 오른쪽에서 왼쪽으로 드래그 선택 후 한 번에 삭제
		 */
		deleteMode?: 'backspace' | 'select';
		/**
		 * 인접 키 오타 후 백스페이스 교정 시뮬레이션.
		 * `true`면 글자당 약 4% 확률, 숫자를 넘기면 해당 확률(0~1) 적용.
		 */
		typos?: boolean | number;
		/** 속도 분산과 오타 패턴을 재현하기 위한 난수 시드 */
		seed?: number;
		/** 타이핑 일시 정지 여부 (WCAG 2.2.2) */
		paused?: boolean;
		/** 루트 HTML 요소 태그 */
		as?: TypewriterElement;
		/** 루트 래퍼 추가 클래스 */
		class?: string;
		/** 텍스트 컨테이너 추가 클래스 */
		textClassName?: string;
		/** 글자 입력/삭제 진행 콜백 */
		onProgress?: (progress: TypewriterProgress) => void;
		/** autoLoop=false 시 모든 시퀀스 완료 콜백 (reduced-motion 시 즉시 호출) */
		onComplete?: () => void;
		/** autoLoop=false 완료 후 커서 숨김 여부 */
		hideCaretOnComplete?: boolean;
		/** 초기 시퀀스를 건너뛰고 마지막 문구가 이미 작성된 상태로 시작할지 여부 */
		startCompleted?: boolean;
		/** 값이 변경되면 현재 텍스트를 지우고 새 텍스트를 타이핑하는 동적 전환 텍스트 */
		transitionText?: string;
	}

	const DEFAULT_SEQUENCES: TypewriterSequence[] = [
		{ text: 'Typewriter', deleteAfter: true },
		{ text: 'Multiple Words', deleteAfter: true },
		{ text: 'Auto Loop', deleteAfter: false }
	];

	const NEXT_SEQUENCE_DELAY = 100;
	const CARET_IDLE_MS = 500;
	const TYPO_NOTICE_MS = 250;
	const DEFAULT_TYPO_RATE = 0.04;
	const SELECT_SWEEP_MS = 120;
	const SELECT_HOLD_MS = 220;

	const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

	/** QWERTY 키보드에서 인접한 키 목록을 원래 대소문자에 맞춰 반환 */
	function neighbours(char: string): string {
		const lower = char.toLowerCase();
		const row = KEY_ROWS.findIndex((keys) => keys.includes(lower));
		if (row === -1) return '';
		const col = KEY_ROWS[row].indexOf(lower);
		const around = [
			KEY_ROWS[row][col - 1],
			KEY_ROWS[row][col + 1],
			KEY_ROWS[row - 1]?.[col],
			KEY_ROWS[row + 1]?.[col]
		]
			.filter(Boolean)
			.join('');
		return char === lower ? around : around.toUpperCase();
	}

	/** Park-Miller 시드 의사난수 생성기 (0 ~ 1) */
	function createRandom(seed: number): () => number {
		let state = (Math.abs(Math.floor(seed)) % 2_147_483_646) + 1;
		return () => {
			state = (state * 16_807) % 2_147_483_647;
			return (state - 1) / 2_147_483_646;
		};
	}

	function getTypingDelay(
		typingSpeed: number,
		naturalVariance: boolean,
		random: () => number
	): number {
		if (!naturalVariance) return typingSpeed;
		const roll = random();
		if (roll < 0.1) return typingSpeed * 2;
		if (roll > 0.9) return typingSpeed * 0.5;
		return typingSpeed * (0.6 + random() * 0.8);
	}

	class Stopped extends Error {}

	interface Position {
		sequence: number;
		char: number;
		deleting: boolean;
	}

	interface Screen {
		text: string;
		selected: number;
	}

	let {
		sequences = DEFAULT_SEQUENCES,
		typingSpeed = 50,
		startDelay = 200,
		autoLoop = true,
		loopDelay = 1000,
		deleteSpeed = 30,
		pauseBeforeDelete = 1000,
		naturalVariance = true,
		deleteMode = 'backspace',
		typos = false,
		seed = 7,
		paused = false,
		as = 'div',
		class: className = '',
		textClassName = '',
		onProgress,
		onComplete,
		hideCaretOnComplete = false,
		startCompleted = false,
		transitionText
	}: Props = $props();

	const initialStartCompleted = untrack(() => startCompleted);
	const initialText = untrack(() =>
		initialStartCompleted ? (transitionText ?? sequences.at(-1)?.text ?? '') : ''
	);

	let screen = $state<Screen>({ text: initialText, selected: 0 });
	let containerEl = $state<HTMLSpanElement | null>(null);
	let caretEl = $state<HTMLSpanElement | null>(null);
	let isInView = $state(true);
	let shouldReduceMotion = $state(false);
	let isCompleted = $state(initialStartCompleted);

	const position: Position = {
		sequence: initialStartCompleted ? Math.max(0, untrack(() => sequences.length) - 1) : 0,
		char: initialText.length,
		deleting: false
	};
	let randomFn: () => number = untrack(() => createRandom(seed));
	let latestSequences: TypewriterSequence[] = untrack(() => sequences);
	let lastHandledTransition: string | undefined = untrack(() => transitionText);
	let initialRunDone = initialStartCompleted;

	const isRunning = $derived(!paused && isInView);
	const finalText = $derived(sequences.at(-1)?.text ?? '');
	const srText = $derived(sequences.map((s) => s.text).join(', '));
	const kept = $derived(screen.text.slice(0, screen.text.length - screen.selected));
	const selected = $derived(screen.text.slice(kept.length));

	$effect(() => {
		latestSequences = sequences;
	});

	$effect(() => {
		randomFn = createRandom(seed);
	});

	// OS 모션 감소 설정 반응형 추적
	$effect(() => {
		if (typeof window === 'undefined') return;
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		shouldReduceMotion = mq.matches;
		const onChange = (e: MediaQueryListEvent) => {
			shouldReduceMotion = e.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// 뷰포트 가시성 감지 (화면 밖에서는 타이핑 일시 정지)
	$effect(() => {
		const el = containerEl;
		if (!el || typeof IntersectionObserver === 'undefined') return;
		const observer = new IntersectionObserver((entries) => {
			isInView = entries[0]?.isIntersecting ?? true;
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	// 모션 감소 시 마지막 문구를 정적으로 표시
	$effect(() => {
		if (shouldReduceMotion) {
			screen = { text: transitionText ?? finalText, selected: 0 };
			if (!paused) {
				isCompleted = true;
				onComplete?.();
			}
		}
	});

	// 메인 타이핑 루프 (초기 시퀀스 실행)
	$effect(() => {
		if (shouldReduceMotion || !isRunning || initialRunDone) return;

		// 반응형 의존성 명시 추적
		const currentTypingSpeed = typingSpeed;
		const currentDeleteSpeed = deleteSpeed;
		const currentPauseBeforeDelete = pauseBeforeDelete;
		const currentAutoLoop = autoLoop;
		const currentLoopDelay = loopDelay;
		const currentStartDelay = startDelay;
		const currentNaturalVariance = naturalVariance;
		const currentDeleteMode = deleteMode;
		const currentTypos = typos;

		let typoRate = 0;
		if (typeof currentTypos === 'number') {
			typoRate = currentTypos;
		} else if (currentTypos) {
			typoRate = DEFAULT_TYPO_RATE;
		}

		const timers = new Set<ReturnType<typeof setTimeout>>();
		let idleTimer: ReturnType<typeof setTimeout> | undefined;
		let stopped = false;

		const wait = (ms: number) =>
			new Promise<void>((resolve, reject) => {
				if (stopped) {
					reject(new Stopped());
					return;
				}
				const timer = setTimeout(() => {
					timers.delete(timer);
					if (stopped) {
						reject(new Stopped());
					} else {
						resolve();
					}
				}, ms);
				timers.add(timer);
			});

		const keystroke = () => {
			const caret = untrack(() => caretEl);
			if (!caret) return;
			caret.dataset.idle = 'false';
			clearTimeout(idleTimer);
			idleTimer = setTimeout(() => {
				caret.dataset.idle = 'true';
			}, CARET_IDLE_MS);
		};

		const show = (text: string, sel = 0) => {
			screen = { text, selected: sel };
		};

		const typeChar = async (text: string) => {
			const wrongKeys = neighbours(text[position.char]);
			if (wrongKeys && randomFn() < typoRate) {
				const wrong = wrongKeys[Math.floor(randomFn() * wrongKeys.length)];
				show(text.slice(0, position.char) + wrong);
				keystroke();
				await wait(TYPO_NOTICE_MS + currentTypingSpeed);
				show(text.slice(0, position.char));
				keystroke();
				await wait(currentTypingSpeed * 1.5);
			}
			position.char += 1;
			show(text.slice(0, position.char));
			keystroke();
			onProgress?.({
				sequenceIndex: position.sequence,
				charIndex: position.char,
				textLength: text.length,
				deleting: false
			});
			await wait(getTypingDelay(currentTypingSpeed, currentNaturalVariance, randomFn));
		};

		const erase = async (text: string) => {
			if (currentDeleteMode === 'select') {
				const length = position.char;
				const step = SELECT_SWEEP_MS / Math.max(length, 1);
				for (let sel = 1; sel <= length; sel++) {
					show(text.slice(0, length), sel);
					keystroke();
					await wait(step);
				}
				await wait(SELECT_HOLD_MS);
				position.char = 0;
				show('');
				keystroke();
				onProgress?.({
					sequenceIndex: position.sequence,
					charIndex: 0,
					textLength: text.length,
					deleting: true
				});
				return;
			}
			while (position.char > 0) {
				position.char -= 1;
				show(text.slice(0, position.char));
				keystroke();
				onProgress?.({
					sequenceIndex: position.sequence,
					charIndex: position.char,
					textLength: text.length,
					deleting: true
				});
				await wait(currentDeleteSpeed);
			}
		};

		const advance = async (delay: number): Promise<boolean> => {
			const isLast = position.sequence >= latestSequences.length - 1;
			if (isLast && !currentAutoLoop) {
				initialRunDone = true;
				isCompleted = true;
				onComplete?.();
				return false;
			}
			position.sequence = isLast ? 0 : position.sequence + 1;
			position.char = 0;
			position.deleting = false;
			await wait(isLast ? currentLoopDelay : delay);
			show('');
			return true;
		};

		const phrase = async (): Promise<boolean> => {
			const list = latestSequences;
			if (position.sequence >= list.length) {
				position.sequence = 0;
				position.char = 0;
				position.deleting = false;
			}
			const sequence = list[position.sequence];
			if (!sequence) return false;

			const { text } = sequence;
			position.char = Math.min(position.char, text.length);
			show(text.slice(0, position.char));

			if (!position.deleting) {
				while (position.char < text.length) {
					await typeChar(text);
				}
				const pause = sequence.pauseAfter ?? currentPauseBeforeDelete;
				const isLast = position.sequence === list.length - 1;
				if (!(sequence.deleteAfter || (isLast && currentAutoLoop))) {
					return advance(pause);
				}
				await wait(pause);
				position.deleting = true;
			}
			await erase(text);
			return advance(NEXT_SEQUENCE_DELAY);
		};

		const run = async () => {
			try {
				await wait(currentStartDelay);
				while (await phrase()) {
					// 다음 문구로 계속 진행
				}
			} catch (error) {
				if (!(error instanceof Stopped)) {
					throw error;
				}
			}
		};

		run();

		return () => {
			stopped = true;
			for (const timer of timers) {
				clearTimeout(timer);
			}
			clearTimeout(idleTimer);
			const caret = untrack(() => caretEl);
			if (caret) {
				caret.dataset.idle = 'true';
			}
		};
	});

	// 동적 전환 텍스트(transitionText) 변경 시: 현재 텍스트 지우기 -> 새 텍스트 타이핑
	$effect(() => {
		const target = transitionText;
		if (target === undefined || target === lastHandledTransition) return;
		lastHandledTransition = target;
		initialRunDone = true;

		if (shouldReduceMotion) {
			screen = { text: target, selected: 0 };
			isCompleted = true;
			onComplete?.();
			return;
		}

		const currentTypingSpeed = typingSpeed;
		const currentDeleteSpeed = deleteSpeed;
		const currentNaturalVariance = naturalVariance;
		const timers = new Set<ReturnType<typeof setTimeout>>();
		let idleTimer: ReturnType<typeof setTimeout> | undefined;
		let stopped = false;

		const wait = (ms: number) =>
			new Promise<void>((resolve, reject) => {
				if (stopped) {
					reject(new Stopped());
					return;
				}
				const timer = setTimeout(() => {
					timers.delete(timer);
					if (stopped) reject(new Stopped());
					else resolve();
				}, ms);
				timers.add(timer);
			});

		const keystroke = () => {
			const caret = untrack(() => caretEl);
			if (!caret) return;
			caret.dataset.idle = 'false';
			clearTimeout(idleTimer);
			idleTimer = setTimeout(() => {
				caret.dataset.idle = 'true';
			}, CARET_IDLE_MS);
		};

		const runTransition = async () => {
			try {
				isCompleted = false;
				let current = untrack(() => screen.text);
				// 1) 기존 텍스트 빠르게 백스페이스 삭제
				while (current.length > 0) {
					current = current.slice(0, -1);
					screen = { text: current, selected: 0 };
					keystroke();
					await wait(currentDeleteSpeed);
				}
				await wait(NEXT_SEQUENCE_DELAY);

				// 2) 새 텍스트 타이핑
				for (let i = 1; i <= target.length; i++) {
					screen = { text: target.slice(0, i), selected: 0 };
					keystroke();
					await wait(getTypingDelay(currentTypingSpeed, currentNaturalVariance, randomFn));
				}

				isCompleted = true;
				onComplete?.();
			} catch (error) {
				if (!(error instanceof Stopped)) {
					throw error;
				}
			}
		};

		void runTransition();

		return () => {
			stopped = true;
			for (const timer of timers) {
				clearTimeout(timer);
			}
			clearTimeout(idleTimer);
			const caret = untrack(() => caretEl);
			if (caret) {
				caret.dataset.idle = 'true';
			}
		};
	});
</script>

<svelte:element this={as} class="typewriter-root {className}">
	<span class="sr-only">{srText}</span>
	<span bind:this={containerEl} aria-hidden="true" class="typewriter-track {textClassName}">
		{#each sequences as sequence, index (index)}
			<span class="typewriter-measure">{sequence.text}</span>
		{/each}
		{#if transitionText}
			<span class="typewriter-measure">{transitionText}</span>
		{/if}
		<span class="typewriter-live">
			{kept}<span class="typewriter-caret-anchor"
				><span
					bind:this={caretEl}
					class="typewriter-caret"
					class:is-hidden={hideCaretOnComplete && isCompleted}
					data-idle="true"
				></span></span
			>{#if selected}<span class="typewriter-selected">{selected}</span>{/if}
		</span>
	</span>
</svelte:element>

<style>
	.typewriter-root {
		container-type: inline-size;
		display: flex;
		width: 100%;
		align-items: center;
		justify-content: center;
		font-family: var(--font-mono);
		color: var(--fg);
		letter-spacing: -0.025em;
	}

	.typewriter-track {
		display: inline-grid;
		justify-items: start;
		white-space: pre;
		padding-right: 0.25em;
		font-size: 2.25rem;
		line-height: 1.2;
		animation: typewriter-fade-in 0.5s ease both;
	}

	@container (min-width: 32rem) {
		.typewriter-track {
			font-size: 3rem;
		}
	}

	@container (min-width: 42rem) {
		.typewriter-track {
			font-size: 3.75rem;
		}
	}

	.typewriter-measure {
		visibility: hidden;
		grid-column-start: 1;
		grid-row-start: 1;
	}

	.typewriter-live {
		grid-column-start: 1;
		grid-row-start: 1;
		min-height: 1.2em;
	}

	.typewriter-caret-anchor {
		position: relative;
		display: inline-block;
		width: 0;
	}

	.typewriter-caret {
		position: absolute;
		bottom: -0.1em;
		left: 0.04em;
		height: 1.05em;
		width: 0.08em;
		min-width: 2px;
		background-color: currentColor;
	}

	.typewriter-caret[data-idle='true'] {
		animation: kokonutui-typewriter-caret 1s linear infinite;
	}

	.typewriter-caret.is-hidden {
		animation: none;
		opacity: 0;
		transition: opacity 0.28s ease;
	}

	.typewriter-selected {
		border-radius: 0.08em;
		background-color: color-mix(in srgb, var(--toast-info-wave) 28%, transparent);
	}

	@keyframes typewriter-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes kokonutui-typewriter-caret {
		0%,
		33.333% {
			opacity: 1;
		}
		66.667%,
		100% {
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.typewriter-track {
			animation: none;
		}

		.typewriter-caret[data-idle='true'] {
			animation: none;
		}
	}
</style>
