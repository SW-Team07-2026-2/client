/**
 * 초기 렌더링 이후 유휴 시간(requestIdleCallback / setTimeout)을 활용해
 * 미마운트 Keep-Alive 섹션을 한 번에 하나씩 순차 체이닝 프리마운트하는 경량 스케줄러
 */
export class IdlePremountScheduler {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private idleId = 0;
	private cancelled = false;

	schedule<K extends string>(
		keys: readonly K[],
		isMounted: (key: K) => boolean,
		mount: (key: K) => void,
		initialDelayMs = 200,
		staggerMs = 180,
		isBusy?: () => boolean
	): void {
		if (typeof window === 'undefined') return;
		this.cancelAll();
		this.cancelled = false;

		const queue = keys.filter((key) => !isMounted(key));
		if (queue.length === 0) return;

		let cursor = 0;

		const scheduleNext = (delayMs: number) => {
			if (this.cancelled || cursor >= queue.length) return;
			this.timer = setTimeout(() => {
				this.timer = undefined;
				if (this.cancelled) return;
				if (isBusy?.()) {
					scheduleNext(staggerMs);
					return;
				}
				const runOne = () => {
					this.idleId = 0;
					if (this.cancelled) return;
					if (isBusy?.()) {
						scheduleNext(staggerMs);
						return;
					}
					while (cursor < queue.length && isMounted(queue[cursor])) {
						cursor += 1;
					}
					if (cursor >= queue.length) return;
					const key = queue[cursor++];
					mount(key);
					if (cursor < queue.length) {
						scheduleNext(staggerMs);
					}
				};
				if (typeof window.requestIdleCallback === 'function') {
					this.idleId = window.requestIdleCallback(runOne, { timeout: 650 });
				} else {
					runOne();
				}
			}, delayMs);
		};

		scheduleNext(initialDelayMs);
	}

	cancelAll(): void {
		this.cancelled = true;
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
			this.timer = undefined;
		}
		if (
			this.idleId &&
			typeof window !== 'undefined' &&
			typeof window.cancelIdleCallback === 'function'
		) {
			window.cancelIdleCallback(this.idleId);
		}
		this.idleId = 0;
	}
}
