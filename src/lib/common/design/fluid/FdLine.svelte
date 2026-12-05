<script lang="ts">
	import { untrack } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';
	import { FluidSetting, computeFluidWave } from '#lib/common/type/fluid';
	import { prefersReducedMotion } from '#lib/common/type/spring';
	import {
		isDocumentHidden,
		observeFluidVisibility,
		subscribeDocumentVisibility
	} from './fluidCoordinator';

	export type FdLineDirection = 'up' | 'down' | 'left' | 'right';

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** 유체/물결/색상/테두리 설정 (FluidSetting 인스턴스 또는 부분 설정 객체) */
		setting?: FluidSetting | Partial<FluidSetting>;
		/** 물결 활성 여부 (true: 부드럽게 일렁임, false: 평평한 선으로 복귀 후 rAF 정지) */
		active?: boolean;
		/** 선 기준 물결이 솟아오르는 한쪽 방향 */
		direction?: FdLineDirection;
		/** 기본 선 두께 (px) */
		thickness?: number;
		/** 앞쪽(본체) 물결의 기본 높이 (px). 미지정 시 FluidSetting의 waveAmp · layerGap 기반으로 자동 계산 */
		baseHeight?: number;
		/** 표시 비율 (0 ~ 1, 기본값 1). 캔버스 재할당 없이 양끝 수렴 형태를 유지하며 길이를 조절 */
		progress?: number;
		/** true면 기준선 양 끝단을 반원형으로 둥글게 처리 (예: 라운드 프로그레스 트랙과 매칭) */
		rounded?: boolean;
		/** true면 active=true 상태로 마운트되어도 intensity=0부터 부드럽게 솟아오름 */
		animateOnMount?: boolean;
		/** active=false 전환 후 감쇠가 완전히 끝나 rAF가 정지할 때 호출 */
		onIdle?: () => void;
		/** 외부 래퍼 클래스 */
		class?: string;
		/** 외부 래퍼 인라인 스타일 */
		style?: string;
	}

	let {
		setting,
		active = true,
		direction = 'up',
		thickness = 1,
		baseHeight,
		progress = 1,
		rounded = false,
		animateOnMount = false,
		onIdle,
		class: klass = '',
		style,
		...rest
	}: Props = $props();

	const cfg = $derived(FluidSetting.from(setting));
	const isVertical = $derived(direction === 'left' || direction === 'right');

	const resolvedBaseHeight = $derived(
		baseHeight !== undefined ? Math.max(0, baseHeight) : Math.max(4, cfg.waveAmp * 2.2)
	);

	// 캔버스 여유 높이(또는 폭): 모든 물결 겹과 진폭·테두리가 잘리지 않도록 확보
	const canvasReach = $derived.by(() => {
		const L = cfg.layerCount;
		const maxLayerAmp = cfg.waveAmp * (1 + Math.max(0, L) * 0.35);
		const peak = resolvedBaseHeight + L * Math.max(cfg.layerGap, 3) + maxLayerAmp * 1.45;
		return Math.max(16, Math.ceil(peak + Math.max(0, cfg.borderWidth) + 6));
	});

	let wrap: HTMLDivElement;
	let canvas: HTMLCanvasElement;

	let syncControl: (() => void) | undefined;
	let relayout: (() => void) | undefined;
	let redraw: (() => void) | undefined;

	$effect(() => {
		if (typeof window === 'undefined') return;
		return untrack(() => initEngine());
	});

	$effect(() => {
		void progress;
		redraw?.();
	});

	$effect(() => {
		void active;
		void cfg.layers;
		void cfg.layerGap;
		void cfg.waveAmp;
		void cfg.waveLength;
		void cfg.spin;
		void cfg.color;
		void cfg.waveColor;
		void cfg.hoverColor;
		void cfg.borderWidth;
		void cfg.borderColor;
		void cfg.staticFrontWave;
		syncControl?.();
	});

	$effect(() => {
		void direction;
		void thickness;
		void resolvedBaseHeight;
		void canvasReach;
		relayout?.();
	});

	function initEngine(): () => void {
		const ctx = canvas.getContext('2d');
		if (!ctx) return () => {};

		const reducedMotion = prefersReducedMotion();
		const TAU = Math.PI * 2;
		const BACK_ALPHAS = [0.68, 0.36];

		let dpr = Math.min(window.devicePixelRatio || 1, 2);
		let span = 0; // 선의 길이 (가로면 width, 세로면 height)
		let reach = 0; // 물결이 뻗어나가는 수직/수평 캔버스 영역

		// 프레임당 { x, y } 객체 할당 제거를 위한 재사용 TypedArray 및 엔벨로프 테이블
		const MAX_PTS = 128;
		const ptsX = new Float32Array(MAX_PTS);
		const ptsY = new Float32Array(MAX_PTS);
		const envTable = new Float32Array(MAX_PTS);
		let envTableSegments = -1;

		let intensity = animateOnMount && !reducedMotion ? 0 : active ? 1 : 0;
		let targetIntensity = active ? 1 : 0;
		let rafId = 0;
		let lastTs = 0;
		let clock = 0;
		let visibleInViewport = true;
		let docHidden = isDocumentHidden();

		/**
		 * 겹(layer)별 개별 랜덤 상태
		 * - 시작 위상 · 회전 속도 변조 · 진폭 변조 · 파장 변조의 주기/위상을 마운트마다 무작위로 정해
		 *   겹 사이의 속도 비율이 고정 규칙으로 보이지 않도록 함
		 */
		interface LayerMotion {
			phase: number;
			speedF1: number;
			speedP1: number;
			speedF2: number;
			speedP2: number;
			ampF: number;
			ampP: number;
			lenF: number;
			lenP: number;
		}
		const layerMotions = new Map<number, LayerMotion>();
		const rand = (min: number, max: number) => min + Math.random() * (max - min);

		function getLayerMotion(idx: number): LayerMotion {
			let m = layerMotions.get(idx);
			if (!m) {
				m = {
					phase: Math.random() * TAU,
					speedF1: rand(0.12, 0.4),
					speedP1: Math.random() * TAU,
					speedF2: rand(0.45, 1.05),
					speedP2: Math.random() * TAU,
					ampF: rand(0.18, 0.5),
					ampP: Math.random() * TAU,
					lenF: rand(0.1, 0.32),
					lenP: Math.random() * TAU
				};
				layerMotions.set(idx, m);
			}
			return m;
		}

		/** 겹별 기본 속도 배율(뒤쪽이 빠름)에 시간에 따라 천천히 변하는 랜덤 변조를 곱함 */
		function layerSpeedMul(idx: number, m: LayerMotion): number {
			const base = 1 + idx * 0.14;
			const jitter =
				1 + 0.28 * Math.sin(clock * m.speedF1 + m.speedP1) + 0.14 * Math.sin(clock * m.speedF2 + m.speedP2);
			return base * Math.max(0.35, jitter);
		}

		let fillColor = '#ffffff';
		let waveColor = '#ffffff';
		let strokeColor = '#ffffff';

		function readColors() {
			const cs = getComputedStyle(wrap);
			fillColor = cs.getPropertyValue('--fd-l-color').trim() || '#ffffff';
			waveColor = cs.getPropertyValue('--fd-l-wave').trim() || fillColor;
			strokeColor = cs.getPropertyValue('--fd-l-border').trim() || fillColor;
		}

		function layout() {
			// getBoundingClientRect()는 상위 3D transform(rotateX 등)의 투영 크기를 반환해
			// 회전 중 캔버스 폭이 어긋날 수 있으므로 변환 전 실제 CSS 레이아웃 크기(clientWidth/Height)를 사용
			span = isVertical ? wrap.clientHeight : wrap.clientWidth;
			reach = canvasReach + Math.max(1, thickness);
			dpr = Math.min(window.devicePixelRatio || 1, 2);

			const cw = Math.max(1, Math.round(isVertical ? reach : span));
			const ch = Math.max(1, Math.round(isVertical ? span : reach));
			const targetW = Math.max(1, Math.round(cw * dpr));
			const targetH = Math.max(1, Math.round(ch * dpr));

			if (canvas.width !== targetW || canvas.height !== targetH) {
				canvas.width = targetW;
				canvas.height = targetH;
				canvas.style.width = `${cw}px`;
				canvas.style.height = `${ch}px`;
			}

			readColors();
		}

		function ensureEnvTable(segments: number) {
			if (envTableSegments === segments) return;
			envTableSegments = segments;
			for (let i = 0; i <= segments; i++) {
				const t = i / segments;
				envTable[i] = Math.pow(Math.sin(Math.PI * t), 0.85);
			}
		}

		function drawWaveLayer(
			layerIdx: number,
			totalLayers: number,
			effIntensity: number,
			curSpan: number,
			curReach: number
		) {
			if (!ctx || curSpan < 2) return;

			const isFront = layerIdx === 0;
			const motion = getLayerMotion(layerIdx);
			const baseRise = resolvedBaseHeight + layerIdx * Math.max(cfg.layerGap, 2.5);
			const ampScale = isFront && cfg.staticFrontWave ? 0 : 1 + layerIdx * 0.35;
			const ampJitter = 1 + 0.14 * Math.sin(clock * motion.ampF + motion.ampP);
			const amp = cfg.waveAmp * ampScale * ampJitter;
			const lenJitter = 1 + 0.09 * Math.sin(clock * motion.lenF + motion.lenP);
			const waveLen = Math.max(24, cfg.waveLength * lenJitter);
			const k = TAU / waveLen;
			const seed = 1.37 + layerIdx * 2.13;
			const layerPhase = motion.phase + layerIdx * 1.65;

			const segments = Math.max(24, Math.min(120, Math.round(curSpan / 6)));
			ensureEnvTable(segments);

			const dir = direction;
			const baseThickness = Math.max(0, thickness);
			const useRoundCaps = rounded && dir === 'up' && baseThickness > 0 && curSpan > baseThickness;
			const capR = useRoundCaps ? baseThickness * 0.5 : 0;
			const waveSpan = useRoundCaps ? curSpan - baseThickness : curSpan;

			for (let i = 0; i <= segments; i++) {
				const t = i / segments;
				const along = capR + t * waveSpan;

				// 양 끝단에서 0으로 부드럽게 수렴하는 벨(사인) 엔벨로프 (캐시 조회)
				const env = envTable[i];
				const w = amp > 0 ? computeFluidWave(along, layerIdx * 19, t * TAU, k, layerPhase, seed) : 0;
				const rise = Math.max(0, (baseRise + w * amp) * env * effIntensity);
				const offset = baseThickness + rise;

				if (dir === 'up') {
					ptsX[i] = along;
					ptsY[i] = curReach - offset;
				} else if (dir === 'down') {
					ptsX[i] = along;
					ptsY[i] = offset;
				} else if (dir === 'left') {
					ptsX[i] = curReach - offset;
					ptsY[i] = along;
				} else {
					ptsX[i] = offset;
					ptsY[i] = along;
				}
			}

			ctx.beginPath();

			// 직선 기준선 시작점 (rounded일 때는 좌측 반원 캡)
			if (useRoundCaps) {
				ctx.arc(capR, curReach - capR, capR, Math.PI * 0.5, Math.PI * 1.5);
			} else if (dir === 'up') {
				ctx.moveTo(0, curReach);
				ctx.lineTo(ptsX[0], ptsY[0]);
			} else if (dir === 'down') {
				ctx.moveTo(0, 0);
				ctx.lineTo(ptsX[0], ptsY[0]);
			} else if (dir === 'left') {
				ctx.moveTo(curReach, 0);
				ctx.lineTo(ptsX[0], ptsY[0]);
			} else {
				ctx.moveTo(0, 0);
				ctx.lineTo(ptsX[0], ptsY[0]);
			}

			// 부드러운 2차 베지어 곡선으로 물결 윤곽 연결
			for (let i = 1; i < segments; i++) {
				const midX = (ptsX[i] + ptsX[i + 1]) * 0.5;
				const midY = (ptsY[i] + ptsY[i + 1]) * 0.5;
				ctx.quadraticCurveTo(ptsX[i], ptsY[i], midX, midY);
			}
			ctx.lineTo(ptsX[segments], ptsY[segments]);

			// 직선 기준선 끝점으로 닫기 (rounded일 때는 우측 반원 캡)
			if (useRoundCaps) {
				ctx.arc(curSpan - capR, curReach - capR, capR, -Math.PI * 0.5, Math.PI * 0.5);
			} else if (dir === 'up') {
				ctx.lineTo(curSpan, curReach);
			} else if (dir === 'down') {
				ctx.lineTo(curSpan, 0);
			} else if (dir === 'left') {
				ctx.lineTo(curReach, curSpan);
			} else {
				ctx.lineTo(0, curSpan);
			}
			ctx.closePath();

			ctx.save();
			if (isFront) {
				ctx.globalAlpha = 1;
				ctx.fillStyle = fillColor;
				ctx.fill();
				if (cfg.borderWidth > 0) {
					ctx.lineWidth = cfg.borderWidth;
					ctx.strokeStyle = strokeColor;
					ctx.stroke();
				}
			} else {
				const backIdx = Math.min(BACK_ALPHAS.length - 1, Math.max(0, layerIdx - 1));
				// totalLayers가 1일 때는 0.58, 2일 때는 안쪽 0.68 · 바깥쪽 0.36
				ctx.globalAlpha = totalLayers === 1 ? 0.58 : BACK_ALPHAS[backIdx];
				ctx.fillStyle = waveColor;
				ctx.fill();
			}
			ctx.restore();
		}

		function render() {
			if (!ctx) return;
			const cw = canvas.width / dpr;
			const ch = canvas.height / dpr;

			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, cw, ch);

			const clampedProgress = Math.max(0, Math.min(1, progress));
			const curSpan = span * clampedProgress;
			if (curSpan < 2) return;

			const curReach = isVertical ? cw : ch;
			const eff = reducedMotion ? (active ? 1 : 0) : intensity;

			// 물결이 완전히 꺼졌으면 기준선만 깔끔하게 1px 렌더링
			if (eff <= 0.002) {
				if (thickness > 0) {
					ctx.save();
					ctx.fillStyle = fillColor;
					if (direction === 'up') {
						ctx.fillRect(0, curReach - thickness, curSpan, thickness);
					} else if (direction === 'down') {
						ctx.fillRect(0, 0, curSpan, thickness);
					} else if (direction === 'left') {
						ctx.fillRect(curReach - thickness, 0, thickness, curSpan);
					} else {
						ctx.fillRect(0, 0, thickness, curSpan);
					}
					ctx.restore();
				}
				return;
			}

			const L = cfg.layerCount;
			for (let layerIdx = L; layerIdx >= 0; layerIdx--) {
				drawWaveLayer(layerIdx, L, eff, curSpan, curReach);
			}
		}

		function stopLoop() {
			if (rafId) {
				cancelAnimationFrame(rafId);
				rafId = 0;
			}
			lastTs = 0;
		}

		function tick(now: number) {
			rafId = 0;
			if (!visibleInViewport || docHidden) {
				lastTs = 0;
				return;
			}
			const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 1 / 60;
			lastTs = now;

			const lerpRate = targetIntensity > intensity ? 7.5 : 8.5;
			intensity += (targetIntensity - intensity) * Math.min(1, dt * lerpRate);
			if (Math.abs(targetIntensity - intensity) < 0.003) {
				intensity = targetIntensity;
			}

			if (!reducedMotion && intensity > 0.002) {
				clock += dt;
				const spinStep = dt * cfg.spin * 1.15;
				for (const [idx, m] of layerMotions) {
					m.phase += spinStep * layerSpeedMul(idx, m);
					if (Math.abs(m.phase) > TAU * 1000) m.phase %= TAU;
				}
			}

			render();

			// active=true 이거나, active=false로 감쇠 중일 때만 rAF 유지
			if (!reducedMotion && visibleInViewport && !docHidden && (targetIntensity > 0 || intensity > 0.002)) {
				rafId = requestAnimationFrame(tick);
			} else {
				lastTs = 0;
				if (targetIntensity === 0 && intensity <= 0.002) {
					onIdle?.();
				}
			}
		}

		function ensureRunning() {
			targetIntensity = active ? 1 : 0;
			if (reducedMotion) {
				intensity = targetIntensity;
				render();
				if (targetIntensity === 0) onIdle?.();
				return;
			}
			if (!visibleInViewport || docHidden) {
				stopLoop();
				return;
			}
			if (!rafId && (targetIntensity > 0 || intensity > 0.002)) {
				lastTs = 0;
				rafId = requestAnimationFrame(tick);
			} else if (!rafId) {
				render();
				if (targetIntensity === 0 && intensity <= 0.002) {
					onIdle?.();
				}
			}
		}

		relayout = () => {
			layout();
			render();
		};
		redraw = () => {
			if (!rafId && visibleInViewport && !docHidden) render();
		};
		syncControl = () => {
			readColors();
			ensureRunning();
		};

		const stopVisibility = observeFluidVisibility(wrap, (visible) => {
			visibleInViewport = visible;
			if (!visible) {
				stopLoop();
			} else if (!docHidden) {
				if (span === 0) layout();
				ensureRunning();
			}
		});

		const stopDocVisibility = subscribeDocumentVisibility((hidden) => {
			docHidden = hidden;
			if (hidden) {
				stopLoop();
			} else if (visibleInViewport) {
				ensureRunning();
			}
		});

		layout();
		ensureRunning();

		const ro = new ResizeObserver(() => {
			layout();
			render();
		});
		ro.observe(wrap);

		return () => {
			stopLoop();
			stopVisibility();
			stopDocVisibility();
			ro.disconnect();
			relayout = undefined;
			redraw = undefined;
			syncControl = undefined;
		};
	}

	const resolvedWaveColor = $derived(cfg.waveColor ?? cfg.hoverColor ?? cfg.color);
	const resolvedBorderColor = $derived(cfg.borderColor ?? cfg.color);
</script>

<!-- FdLine: 선 기준 한쪽 방향으로 양끝이 수렴하는 다중 유체 물결 (FluidSetting 호환 · active 토글) -->
<div
	bind:this={wrap}
	class="fd-line is-{direction} {klass}"
	class:is-vertical={isVertical}
	style:--fd-l-color={cfg.color}
	style:--fd-l-wave={resolvedWaveColor}
	style:--fd-l-border={resolvedBorderColor}
	style:--fd-l-thickness="{thickness}px"
	{style}
	aria-hidden="true"
	{...rest}
>
	<canvas bind:this={canvas} class="fd-line-canvas is-{direction}"></canvas>
</div>

<style>
	.fd-line {
		position: relative;
		width: 100%;
		height: var(--fd-l-thickness, 1px);
		pointer-events: none;
		overflow: visible;
	}

	.fd-line.is-vertical {
		width: var(--fd-l-thickness, 1px);
		height: 100%;
	}

	.fd-line-canvas {
		position: absolute;
		display: block;
		pointer-events: none;
	}

	.fd-line-canvas.is-up {
		left: 0;
		bottom: 0;
	}

	.fd-line-canvas.is-down {
		left: 0;
		top: 0;
	}

	.fd-line-canvas.is-left {
		top: 0;
		right: 0;
	}

	.fd-line-canvas.is-right {
		top: 0;
		left: 0;
	}
</style>
