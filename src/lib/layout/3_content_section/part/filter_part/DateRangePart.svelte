<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { prefersReducedMotion } from '#lib/common/type/spring';
	import FilterPartCard from './FilterPartCard.svelte';

	interface Props {
		/** 선택된 날짜 범위 ['YYYY-MM-DD', 'YYYY-MM-DD'] (null이면 전체 기간) */
		value?: [string, string] | null;
		title?: string;
		/** true면 rAF 루프 일시 정지 (닫힌 드로어 유휴 CPU 절약) */
		paused?: boolean;
		onchange?: (value: [string, string] | null) => void;
		class?: string;
	}

	let {
		value = $bindable<[string, string] | null>(null),
		title = '공연 기간',
		paused = false,
		onchange,
		class: klass = ''
	}: Props = $props();

	let titleEl = $state<HTMLSpanElement | null>(null);
	let viewEl = $state<HTMLDivElement | null>(null);
	let sumEl = $state<HTMLSpanElement | null>(null);
	let chipEl = $state<HTMLSpanElement | null>(null);
	let nightsEl = $state<HTMLSpanElement | null>(null);
	let srEl = $state<HTMLParagraphElement | null>(null);
	let prevDisabled = $state(false);
	let nextDisabled = $state(false);

	interface Spring1D {
		x: number;
		v: number;
		t: number;
		k: number;
		c: number;
	}

	interface FadeVal {
		from: number;
		to: number;
		t0: number;
	}

	interface MonthDef {
		year: number;
		month: number; // 0-indexed
		name: string;
		short: string;
		offset: number; // Monday = 0 .. Sunday = 6
		len: number;
		first: number; // day index from BASE
		rows: number;
	}

	interface MonthCell {
		e: HTMLDivElement;
		d: number;
		col: number;
		row: number;
	}

	interface LiveMonth {
		M: MonthDef;
		el: HTMLDivElement;
		rows: number;
		bl: HTMLDivElement;
		dl: HTMLDivElement;
		bandEls: HTMLSpanElement[][];
		dotEls: HTMLSpanElement[];
		cells: MonthCell[];
		X: Spring1D;
		A: Spring1D;
	}

	interface BandLayer {
		a: number;
		b: number;
		f: FadeVal;
		live: boolean;
	}

	interface DotLayer {
		d: number;
		f: FadeVal;
		role: 'a' | 'b' | null;
	}

	interface Roller {
		set: (text: string, dir?: number) => void;
		put: (text: string) => void;
		frame: (dt: number) => void;
		render: () => void;
	}

	const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
	const FADE = 0.19;
	const PREVIEW = 0.5;
	const CAP = 18;
	const CH = 38;
	const R = 17;

	const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
	const f2 = (n: number) => n.toFixed(2);
	const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3);
	const easeInCubic = (u: number) => u * u * u;

	// 현재 월 기준 -6개월 ~ +18개월 (총 25개월)
	const now = new Date();
	const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const baseDate = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 6, 1));
	const BASE = baseDate.getTime();
	const TODAY = Math.round((todayUtc - BASE) / 864e5);

	const MONTHS: MonthDef[] = Array.from({ length: 25 }, (_, idx) => {
		const d0 = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 6 + idx, 1));
		const year = d0.getUTCFullYear();
		const month = d0.getUTCMonth();
		const len = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
		const offset = (d0.getUTCDay() + 6) % 7; // 월요일 시작 (0..6)
		const first = Math.round((d0.getTime() - BASE) / 864e5);
		const rows = Math.ceil((offset + len) / 7);
		return {
			year,
			month,
			name: `${year}년 ${month + 1}월`,
			short: `${month + 1}월`,
			offset,
			len,
			first,
			rows
		};
	});

	const INITIAL_MONTH_INDEX = 6; // 현재 월

	function dayToIso(d: number): string {
		const dt = new Date(BASE + d * 864e5);
		const y = dt.getUTCFullYear();
		const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
		const day = String(dt.getUTCDate()).padStart(2, '0');
		return `${y}-${m}-${day}`;
	}

	function isoToDay(iso: string): number | null {
		const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
		if (!m) return null;
		const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
		const d = Math.round((utc - BASE) / 864e5);
		const minD = MONTHS[0].first;
		const maxD = MONTHS[MONTHS.length - 1].first + MONTHS[MONTHS.length - 1].len - 1;
		if (d < minD || d > maxD) return null;
		return d;
	}

	function monthOf(d: number): number {
		return MONTHS.findIndex((M) => d >= M.first && d < M.first + M.len);
	}

	function labelOf(d: number): string {
		const idx = monthOf(d);
		if (idx < 0) return dayToIso(d);
		const M = MONTHS[idx];
		return `${M.short} ${d - M.first + 1}일`;
	}

	// 엔진 인스턴스 메서드 핸들 (마운트 후 초기화)
	let goMonthFn: ((delta: number) => void) | null = null;
	let clearRangeFn: ((emit?: boolean) => void) | null = null;
	let syncExternalValueFn: ((val: [string, string] | null) => void) | null = null;
	let wakeLoopFn: (() => void) | null = null;

	function handleReset() {
		clearRangeFn?.(true);
	}

	function handlePrev() {
		goMonthFn?.(-1);
	}

	function handleNext() {
		goMonthFn?.(1);
	}

	$effect(() => {
		const nextVal = value;
		syncExternalValueFn?.(nextVal);
	});

	$effect(() => {
		if (!paused) {
			wakeLoopFn?.();
		}
	});

	onMount(() => {
		if (!viewEl || !titleEl || !sumEl || !chipEl || !nightsEl) return;

		const view = viewEl;
		const chip = chipEl;
		const sr = srEl;
		const reduce = prefersReducedMotion();

		const mkSpring = (x: number, k: number, c: number): Spring1D => ({
			x,
			v: 0,
			t: x,
			k,
			c: reduce ? 2 * Math.sqrt(k) : c
		});

		const stepSpring = (s: Spring1D, dt: number) => {
			const a = -s.k * (s.x - s.t) - s.c * s.v;
			s.v += a * dt;
			s.x += s.v * dt;
		};

		const isSpringSettled = (s: Spring1D) =>
			Math.abs(s.x - s.t) < 0.05 && Math.abs(s.v) < 0.05;

		let clock = 0;
		const mkFade = (v = 0): FadeVal => ({ from: v, to: v, t0: -1e3 });
		const fadeVal = (f: FadeVal) => {
			const u = reduce ? 1 : clamp((clock - f.t0) / FADE, 0, 1);
			return f.from + (f.to - f.from) * (f.to >= f.from ? easeOutCubic(u) : easeInCubic(u));
		};
		const fadeTo = (f: FadeVal, to: number) => {
			if (f.to === to) return;
			f.from = fadeVal(f);
			f.to = to;
			f.t0 = clock;
			wake();
		};
		const snapFade = (f: FadeVal, v: number) => {
			f.from = f.to = v;
			f.t0 = -1e3;
			wake();
		};
		const fadeDone = (f: FadeVal) => reduce || clock - f.t0 >= FADE;

		function createRoller(el: HTMLElement): Roller {
			el.textContent = '';
			const a = el.appendChild(document.createElement('span'));
			const b = el.appendChild(document.createElement('span'));
			const P = mkSpring(0, 420, 32);
			let cur = a;
			let old = b;
			let dir = 1;
			return {
				set(t: string, d = 1) {
					if (cur.textContent === t) return;
					if (P.x > 0.02 && cur.textContent) {
						cur.textContent = t;
						return;
					}
					dir = d;
					old.textContent = t;
					[cur, old] = [old, cur];
					P.x = 1;
					P.v = 0;
					P.t = 0;
					wake();
				},
				put(t: string) {
					cur.textContent = t;
					old.textContent = '';
					P.x = P.t = P.v = 0;
					renderRoller();
				},
				frame(dt: number) {
					stepSpring(P, dt);
				},
				render() {
					renderRoller();
				}
			};
			function renderRoller() {
				const p = clamp(P.x, 0, 1);
				cur.style.transform = `translateY(${f2(p * 100 * dir)}%)`;
				cur.style.opacity = (1 - p).toFixed(3);
				cur.style.filter = p > 0.02 ? `blur(${f2(p * 2)}px)` : 'none';
				cur.style.visibility = 'visible';
				old.style.transform = `translateY(${f2((p - 1) * 100 * dir)}%)`;
				old.style.opacity = p.toFixed(3);
				old.style.filter = 1 - p > 0.02 ? `blur(${f2((1 - p) * 2)}px)` : 'none';
				old.style.visibility = p < 0.002 ? 'hidden' : 'visible';
			}
		}

		const titleRoller = createRoller(titleEl);
		const sumRoller = createRoller(sumEl);
		const nightsRoller = createRoller(nightsEl);

		let a: number | null = null;
		let b: number | null = null;
		let hover: number | null = null;
		let mode: 'idle' | 'end' | 'done' = 'idle';
		let drag = false;
		let mi = INITIAL_MONTH_INDEX;
		let active: LiveMonth;

		const bands: BandLayer[] = [];
		const dots: DotLayer[] = [];
		const live: LiveMonth[] = [];
		const H = mkSpring(MONTHS[INITIAL_MONTH_INDEX].rows * CH, 260, 24);
		const CHIP = mkFade(0);
		const cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

		function currentBand() {
			return bands.find((x) => x.live);
		}
		function killBand() {
			const x = currentBand();
			if (x) {
				x.live = false;
				fadeTo(x.f, 0);
			}
		}
		function setPreview(e: number | null) {
			let x = currentBand();
			if (e === null || a === null || e <= a) {
				if (x && x.f.to !== 1) {
					x.live = false;
					snapFade(x.f, 0);
				}
				return;
			}
			if (!x) {
				x = { a, b: e, f: mkFade(0), live: true };
				bands.push(x);
			}
			x.a = a;
			x.b = e;
			snapFade(x.f, PREVIEW);
		}
		function commitBand() {
			if (a === null || b === null) return;
			let x = currentBand();
			if (!x) {
				x = { a, b, f: mkFade(0), live: true };
				bands.push(x);
			}
			x.a = a;
			x.b = b;
			fadeTo(x.f, 1);
		}
		function setDot(role: 'a' | 'b', d: number | null) {
			const m = dots.find((x) => x.role === role);
			if (m && m.d === d) {
				fadeTo(m.f, 1);
				return;
			}
			if (m) {
				m.role = null;
				fadeTo(m.f, 0);
			}
			if (d === null) return;
			let n = dots.find((x) => x.role === null && x.d === d);
			if (!n) {
				n = { d, f: mkFade(0), role };
				dots.push(n);
			}
			n.role = role;
			fadeTo(n.f, 1);
		}

		function paint() {
			const x = currentBand();
			const on = Boolean(x && x.f.to === 1);
			for (const o of live) {
				for (const c of o.cells) {
					c.e.classList.toggle('in', on && !!x && c.d >= x.a && c.d <= x.b);
				}
			}
		}

		function updateTexts() {
			if (a === null) {
				sumRoller.set('기간을 선택하세요');
			} else if (b === null) {
				sumRoller.set(`${labelOf(a)} · 종료일 선택`);
			} else {
				const sameMonth = monthOf(a) === monthOf(b);
				const endText = sameMonth
					? `${b - MONTHS[monthOf(b)].first + 1}일`
					: labelOf(b);
				sumRoller.set(`${labelOf(a)} – ${endText}`);
			}

			if (a !== null && b !== null) {
				const spanDays = b - a + 1;
				const txt = spanDays === 1 ? '당일' : `${spanDays}일간`;
				if (fadeVal(CHIP) < 0.02) nightsRoller.put(txt);
				else nightsRoller.set(txt);
				fadeTo(CHIP, 1);
			} else {
				fadeTo(CHIP, 0);
			}
			paint();
		}

		function emitChange(next: [string, string] | null) {
			const prev = value;
			const unchanged =
				(prev === null && next === null) ||
				(prev !== null && next !== null && prev[0] === next[0] && prev[1] === next[1]);
			if (!unchanged) {
				value = next;
				onchange?.(next);
			}
		}

		function buildMonth(idx: number): LiveMonth {
			const M = MONTHS[idx];
			const el = view.appendChild(document.createElement('div'));
			el.className = 'dr-month';
			const bl = el.appendChild(document.createElement('div'));
			bl.className = 'dr-layer';
			const cells: MonthCell[] = Array.from({ length: M.len }, (_, k) => {
				const e = el.appendChild(document.createElement('div'));
				e.className = 'dr-day';
				e.textContent = String(k + 1);
				const d = M.first + k;
				e.setAttribute('role', 'gridcell');
				e.setAttribute('aria-label', labelOf(d));
				e.dataset.date = dayToIso(d);
				if (d < TODAY) e.classList.add('is-past');
				if (d === TODAY) e.classList.add('is-today');
				return {
					e,
					d,
					col: (M.offset + k) % 7,
					row: Math.floor((M.offset + k) / 7)
				};
			});
			const dl = el.appendChild(document.createElement('div'));
			dl.className = 'dr-layer';
			return {
				M,
				el,
				rows: M.rows,
				bl,
				dl,
				bandEls: [],
				dotEls: [],
				cells,
				X: mkSpring(0, 420, 41),
				A: mkSpring(1, 420, 41)
			};
		}

		let cachedViewWidth = view.clientWidth;
		let lastRenderedHeight = Number.NaN;
		const cellWidth = () => Math.max(1, (cachedViewWidth || view.clientWidth) / 7);
		const placeMonth = (o: LiveMonth) => {
			const w = cellWidth();
			for (const c of o.cells) {
				c.e.style.width = `${f2(w)}px`;
				c.e.style.transform = `translate(${f2(c.col * w)}px, ${c.row * CH}px)`;
			}
		};
		const trackCenter = (o: LiveMonth, d: number, w = cellWidth()) =>
			(o.M.offset + d - o.M.first) * w + w * 0.5;

		function go(nextIdx: number, dir: number) {
			if (nextIdx < 0 || nextIdx >= MONTHS.length || nextIdx === mi) return;
			const old = active;
			const W = Math.max(240, cachedViewWidth || view.clientWidth);
			old.X.t = -dir * W;
			old.A.t = 0;

			const timer = setTimeout(() => {
				cleanupTimers.delete(timer);
				old.el.remove();
				const idxInLive = live.indexOf(old);
				if (idxInLive >= 0) live.splice(idxInLive, 1);
			}, 700);
			cleanupTimers.add(timer);

			mi = nextIdx;
			active = buildMonth(mi);
			live.push(active);
			placeMonth(active);
			paint();

			active.X.x = old.X.x + dir * W;
			active.X.t = 0;
			active.X.v = old.X.v;
			active.A.x = 0.4;
			active.A.t = 1;
			active.A.v = 0;

			H.t = MONTHS[mi].rows * CH;
			titleRoller.set(MONTHS[mi].name, dir);
			prevDisabled = mi === 0;
			nextDisabled = mi === MONTHS.length - 1;
			wake();
		}

		function dayAt(e: PointerEvent): number | null {
			const r = view.getBoundingClientRect();
			const w = cellWidth();
			const col = Math.floor((e.clientX - r.left - active.X.x) / w);
			const row = Math.floor((e.clientY - r.top) / CH);
			const cell = active.cells.find((c) => c.col === col && c.row === row);
			return cell ? cell.d : null;
		}

		function clearRange(emit = true) {
			killBand();
			setDot('a', null);
			setDot('b', null);
			a = null;
			b = null;
			hover = null;
			mode = 'idle';
			drag = false;
			updateTexts();
			if (sr) sr.textContent = '공연 기간 선택이 해제되었습니다.';
			if (emit) emitChange(null);
		}

		function commitRange(endDay: number, emit = true) {
			if (a === null) return;
			b = endDay;
			hover = null;
			mode = 'done';
			drag = false;
			commitBand();
			setDot('b', b);
			updateTexts();
			if (sr) sr.textContent = `${labelOf(a)}부터 ${labelOf(b)}까지 선택됨`;
			if (emit) emitChange([dayToIso(a), dayToIso(b)]);
		}

		function handleDown(d: number | null) {
			if (d === null) return;
			if (mode !== 'idle' && d === a) {
				clearRange(true);
				return;
			}
			if (mode === 'end' && a !== null && d > a) {
				commitRange(d, true);
				return;
			}
			killBand();
			setDot('b', null);
			a = d;
			b = null;
			hover = null;
			mode = 'end';
			drag = true;
			setDot('a', a);
			updateTexts();
			if (sr) sr.textContent = `시작일 ${labelOf(a)}`;
		}

		function handleMove(d: number | null) {
			if (mode !== 'end' || d === hover) return;
			hover = d;
			setPreview(d);
		}

		function handleUp() {
			if (!drag) return;
			drag = false;
			if (mode === 'end' && a !== null && hover !== null && hover > a) {
				commitRange(hover, true);
			}
		}

		const onPointerDown = (e: PointerEvent) => {
			if (e.button !== 0 && e.pointerType === 'mouse') return;
			try {
				view.setPointerCapture(e.pointerId);
			} catch {
				// ignore
			}
			handleDown(dayAt(e));
		};
		const onPointerMove = (e: PointerEvent) => {
			if (!drag && !(e.pointerType === 'mouse' && mode === 'end')) return;
			handleMove(dayAt(e));
		};
		const onPointerLeave = (e: PointerEvent) => {
			if (!drag && e.pointerType === 'mouse' && mode === 'end') handleMove(null);
		};
		const onPointerUp = () => handleUp();

		view.addEventListener('pointerdown', onPointerDown);
		view.addEventListener('pointermove', onPointerMove);
		view.addEventListener('pointerleave', onPointerLeave);
		view.addEventListener('pointerup', onPointerUp);
		view.addEventListener('pointercancel', onPointerUp);

		let rafId = 0;
		let lastTs = performance.now();

		function renderAll() {
			if (Number.isNaN(lastRenderedHeight) || Math.abs(H.x - lastRenderedHeight) > 0.05) {
				view.style.height = `${f2(H.x)}px`;
				lastRenderedHeight = H.x;
			}
			const cp = fadeVal(CHIP);
			chip.style.opacity = cp.toFixed(3);
			chip.style.transform = `scale(${f2(0.9 + 0.1 * cp)})`;
			titleRoller.render();
			sumRoller.render();
			nightsRoller.render();

			const w = cellWidth();
			const rowLen = 7 * w;

			for (const o of live) {
				o.el.style.transform = `translateX(${f2(o.X.x)}px)`;
				o.el.style.opacity = clamp(o.A.x, 0, 1).toFixed(3);
				const m0 = o.M.offset * w;
				const m1 = (o.M.offset + o.M.len) * w;

				bands.forEach((x, i) => {
					const els =
						o.bandEls[i] ||
						(o.bandEls[i] = Array.from({ length: o.rows }, () => {
							const e = o.bl.appendChild(document.createElement('span'));
							e.className = 'dr-band';
							return e;
						}));
					const al = fadeVal(x.f);
					const sy = 0.9 + 0.1 * clamp(al / PREVIEW, 0, 1);
					const lo0 = trackCenter(o, x.a, w) - CAP;
					const hi0 = trackCenter(o, x.b, w) + CAP;
					const lo = Math.max(lo0, m0);
					const hi = Math.min(hi0, m1);

					els.forEach((e, r) => {
						const r0 = r * rowLen;
						const l = Math.max(lo, r0 + 2);
						const rr = Math.min(hi, r0 + rowLen - 2);
						if (al < 0.002 || rr - l < 1) {
							e.style.opacity = '0';
							return;
						}
						e.style.opacity = al.toFixed(3);
						e.style.width = `${f2(rr - l)}px`;
						e.style.transform = `translate(${f2(l - r0)}px, ${r * CH + 2}px) scaleY(${sy.toFixed(4)})`;
						const capL = l === lo0 ? CAP : 8;
						const capR = rr === hi0 ? CAP : 8;
						e.style.borderRadius = `${capL}px ${capR}px ${capR}px ${capL}px`;
					});
				});

				for (let i = bands.length; i < o.bandEls.length; i++) {
					for (const e of o.bandEls[i]) e.style.opacity = '0';
				}

				dots.forEach((x, i) => {
					const e =
						o.dotEls[i] || (o.dotEls[i] = o.dl.appendChild(document.createElement('span')));
					e.className = x.d === TODAY ? 'dr-dot is-today' : 'dr-dot';
					const p = fadeVal(x.f);
					const k = x.d - o.M.first;
					if (p < 0.002 || k < 0 || k >= o.M.len) {
						e.style.visibility = 'hidden';
						return;
					}
					const n = String(k + 1);
					if (e.textContent !== n) e.textContent = n;
					const x0 = trackCenter(o, x.d, w);
					const row = Math.floor(x0 / rowLen);
					e.style.visibility = 'visible';
					e.style.transform = `translate(${f2(x0 - row * rowLen)}px, ${row * CH + CH / 2}px)`;
					e.style.clipPath = `circle(${f2(R * p)}px at 50% 50%)`;
				});

				for (let i = dots.length; i < o.dotEls.length; i++) {
					o.dotEls[i].style.visibility = 'hidden';
				}
			}
		}

		function isAllSettled(): boolean {
			if (!isSpringSettled(H)) return false;
			if (!fadeDone(CHIP)) return false;
			for (const o of live) {
				if (!isSpringSettled(o.X) || !isSpringSettled(o.A)) return false;
			}
			for (const bnd of bands) {
				if (!fadeDone(bnd.f)) return false;
			}
			for (const dt of dots) {
				if (!fadeDone(dt.f)) return false;
			}
			return true;
		}

		let idleFrames = 0;
		function tickFrame(ts: number) {
			rafId = 0;
			if (paused) return;

			const dt = Math.min((ts - lastTs) / 1000, 1 / 30);
			lastTs = ts;

			const sub = 4;
			for (let k = 0; k < sub; k++) {
				const sdt = dt / sub;
				clock += sdt;
				stepSpring(H, sdt);
				titleRoller.frame(sdt);
				sumRoller.frame(sdt);
				nightsRoller.frame(sdt);
				for (const o of live) {
					stepSpring(o.X, sdt);
					stepSpring(o.A, sdt);
				}
			}

			for (let i = bands.length - 1; i >= 0; i--) {
				if (!bands[i].live && fadeDone(bands[i].f) && fadeVal(bands[i].f) < 0.001) {
					bands.splice(i, 1);
				}
			}
			for (let i = dots.length - 1; i >= 0; i--) {
				if (dots[i].role === null && fadeDone(dots[i].f)) {
					dots.splice(i, 1);
				}
			}

			renderAll();

			if (isAllSettled()) {
				idleFrames += 1;
				if (idleFrames > 18) return; // 완전 정지 시 CPU 휴면
			} else {
				idleFrames = 0;
			}
			rafId = requestAnimationFrame(tickFrame);
		}

		function wake() {
			idleFrames = 0;
			if (paused || rafId) return;
			lastTs = performance.now();
			rafId = requestAnimationFrame(tickFrame);
		}

		// 초기 월 빌드 & 외부 value 복원
		const applyExternalValue = (nextVal: [string, string] | null) => {
			if (!nextVal) {
				if (a !== null || b !== null) {
					clearRange(false);
				}
				return;
			}
			const nextA = isoToDay(nextVal[0]);
			const nextB = isoToDay(nextVal[1]);
			if (nextA === null || nextB === null) return;
			const lo = Math.min(nextA, nextB);
			const hi = Math.max(nextA, nextB);
			if (a === lo && b === hi && mode === 'done') return;

			a = lo;
			b = hi;
			hover = null;
			mode = 'done';
			drag = false;
			setDot('a', lo);
			setDot('b', hi);
			commitBand();
			updateTexts();

			const targetMonth = monthOf(lo);
			if (targetMonth >= 0 && targetMonth !== mi) {
				go(targetMonth, targetMonth > mi ? 1 : -1);
			}
			if (paused) {
				clock += FADE + 0.01;
			}
			renderAll();
			wake();
		};

		active = buildMonth(mi);
		live.push(active);
		placeMonth(active);
		H.x = H.t = MONTHS[mi].rows * CH;
		titleRoller.put(MONTHS[mi].name);
		sumRoller.put('기간을 선택하세요');
		prevDisabled = mi === 0;
		nextDisabled = mi === MONTHS.length - 1;

		if (value) {
			applyExternalValue(value);
		}
		renderAll();
		wake();

		const ro =
			typeof ResizeObserver !== 'undefined'
				? new ResizeObserver(() => {
						const nextW = view.clientWidth;
						if (nextW > 0) cachedViewWidth = nextW;
						for (const o of live) placeMonth(o);
						renderAll();
					})
				: null;
		ro?.observe(view);

		goMonthFn = (delta: number) => go(mi + delta, delta);
		clearRangeFn = clearRange;
		syncExternalValueFn = applyExternalValue;
		wakeLoopFn = wake;

		return () => {
			if (rafId) cancelAnimationFrame(rafId);
			for (const t of cleanupTimers) clearTimeout(t);
			cleanupTimers.clear();
			ro?.disconnect();
			view.removeEventListener('pointerdown', onPointerDown);
			view.removeEventListener('pointermove', onPointerMove);
			view.removeEventListener('pointerleave', onPointerLeave);
			view.removeEventListener('pointerup', onPointerUp);
			view.removeEventListener('pointercancel', onPointerUp);
			goMonthFn = null;
			clearRangeFn = null;
			syncExternalValueFn = null;
			wakeLoopFn = null;
		};
	});

	onDestroy(() => {
		goMonthFn = null;
		clearRangeFn = null;
		syncExternalValueFn = null;
		wakeLoopFn = null;
	});
</script>

<FilterPartCard
	{title}
	activeCount={value ? 1 : 0}
	onReset={handleReset}
	class="date-range-part {klass}"
>
	<div class="dr-cal" data-ai-target="filter-date-range" data-no-page-swipe>
		<div class="dr-head">
			<span class="dr-title dr-roll" bind:this={titleEl}></span>
			<div class="dr-nav">
				<button
					type="button"
					class="dr-arrow"
					disabled={prevDisabled}
					aria-label="이전 달"
					onclick={handlePrev}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6" /></svg>
				</button>
				<button
					type="button"
					class="dr-arrow"
					disabled={nextDisabled}
					aria-label="다음 달"
					onclick={handleNext}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6l6 6-6 6" /></svg>
				</button>
			</div>
		</div>

		<div class="dr-week" aria-hidden="true">
			{#each WEEKDAYS as wd (wd)}
				<span>{wd}</span>
			{/each}
		</div>

		<div
			class="dr-view"
			bind:this={viewEl}
			role="grid"
			aria-label="공연 시작일과 종료일 선택"
		></div>

		<div class="dr-foot">
			<span class="dr-sum dr-roll" bind:this={sumEl}></span>
			<span class="dr-chip" bind:this={chipEl}>
				<span class="dr-roll" bind:this={nightsEl}></span>
			</span>
		</div>
	</div>
	<p class="sr-only" bind:this={srEl} role="status"></p>
</FilterPartCard>

<style>
	.dr-cal {
		width: 100%;
		padding: 0.2rem 0.1rem 0;
		user-select: none;
		-webkit-user-select: none;
	}

	.dr-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 2px 0 4px;
		height: 30px;
	}

	.dr-title {
		font-size: 0.88rem;
		font-weight: var(--fw-bold);
		letter-spacing: -0.01em;
		color: var(--white);
	}

	.dr-nav {
		display: flex;
		gap: 6px;
	}

	.dr-arrow {
		width: 28px;
		height: 28px;
		border: 0;
		border-radius: 50%;
		background: var(--surface-1);
		color: var(--white);
		display: grid;
		place-items: center;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			opacity 0.2s ease;
		-webkit-tap-highlight-color: transparent;
	}

	.dr-arrow:hover:not(:disabled) {
		background: var(--surface-2);
	}

	.dr-arrow:disabled {
		opacity: 0.3;
		cursor: default;
	}

	.dr-arrow svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.dr-week {
		display: grid;
		grid-template-columns: repeat(7, 1fr);
		margin-top: 8px;
		height: 20px;
		font-size: 0.72rem;
		font-weight: var(--fw-medium);
		color: var(--muted);
		text-align: center;
	}

	.dr-view {
		position: relative;
		margin-top: 4px;
		overflow: hidden;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}

	.dr-cal :global(.dr-month) {
		position: absolute;
		left: 0;
		top: 0;
		width: 100%;
		will-change: transform, opacity;
	}

	.dr-cal :global(.dr-layer) {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.dr-cal :global(.dr-band) {
		position: absolute;
		left: 0;
		top: 0;
		height: 34px;
		background: color-mix(in srgb, var(--white) 11%, transparent);
		opacity: 0;
		will-change: transform, width, opacity;
	}

	.dr-cal :global(.dr-dot) {
		position: absolute;
		left: 0;
		top: 0;
		width: 34px;
		height: 34px;
		margin: -17px 0 0 -17px;
		border-radius: 50%;
		background: var(--white);
		color: var(--bg);
		display: grid;
		place-items: center;
		font-size: 0.8rem;
		font-weight: var(--fw-semibold);
		font-variant-numeric: tabular-nums;
		visibility: hidden;
		will-change: transform, clip-path;
	}

	.dr-cal :global(.dr-dot.is-today::after) {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 2px;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		border-radius: 50%;
		background: var(--bg);
	}

	.dr-cal :global(.dr-day) {
		position: absolute;
		left: 0;
		top: 0;
		height: 38px;
		display: grid;
		place-items: center;
		cursor: pointer;
		font-size: 0.8rem;
		font-weight: var(--fw-medium);
		color: var(--fg);
		font-variant-numeric: tabular-nums;
		transition: color 0.19s cubic-bezier(0.55, 0.055, 0.675, 0.19);
	}

	.dr-cal :global(.dr-day.in) {
		color: var(--white);
		transition-timing-function: cubic-bezier(0.215, 0.61, 0.355, 1);
	}

	.dr-cal :global(.dr-day.is-past) {
		color: var(--muted);
		opacity: 0.55;
	}

	.dr-cal :global(.dr-day.is-today::after) {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 3px;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		border-radius: 50%;
		background: var(--muted);
	}

	.dr-foot {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 8px;
		padding: 0 2px 0 4px;
		height: 28px;
	}

	.dr-sum {
		font-size: 0.78rem;
		font-weight: var(--fw-medium);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.dr-chip {
		height: 24px;
		padding: 0 10px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--white-2);
		display: grid;
		place-items: center;
		font-size: 0.72rem;
		font-weight: var(--fw-bold);
		opacity: 0;
		will-change: transform, opacity;
	}

	.dr-roll {
		display: inline-grid;
		overflow: hidden;
	}

	.dr-roll :global(span) {
		grid-area: 1 / 1;
		white-space: nowrap;
		will-change: transform, opacity, filter;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
