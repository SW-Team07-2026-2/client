<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { ChevronLeftIcon, LoadingSpinner, RotateCcwIcon } from '#lib/common/design/icon';
	import { formatBookingPrice } from '../../logic/bookingPage.svelte';
	import {
		buildFloorScene,
		computeFitCamera,
		computeSectionFitCamera,
		hitTestSection,
		hitTestSectionSeat,
		type CanvasCamera,
		type WorldFloorScene,
		type WorldPoint,
		type WorldSeat,
		type WorldSectionBox
	} from '../../logic/seatCanvasLayout';
	import type { SeatFloorDto, SeatMapDto, SelectedSeatItem } from '../../logic/types';

	interface Props {
		seatMap: SeatMapDto | null;
		activeFloorId: string;
		selectedSeatIds: ReadonlySet<number>;
		isLoadingSeats: boolean;
		onToggleSeat: (seat: SelectedSeatItem) => void;
	}

	let { seatMap, activeFloorId, selectedSeatIds, isLoadingSeats, onToggleSeat }: Props = $props();

	const MIN_SCALE = 0.12;
	const MAX_SCALE = 6;
	const DRAG_THRESHOLD_PX = 5;
	const CAMERA_ANIM_MS = 340;

	const activeFloor = $derived.by<SeatFloorDto | null>(() => {
		const floors = seatMap?.floors ?? [];
		if (floors.length === 0) return null;
		return floors.find((f) => String(f.id) === activeFloorId) ?? floors[0];
	});

	const scene = $derived<WorldFloorScene | null>(buildFloorScene(activeFloor));

	let hostEl = $state<HTMLElement | null>(null);
	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let viewW = $state(0);
	let viewH = $state(0);

	// 1단계(null: 전체 구역 뷰) <-> 2단계(sectionId: 해당 구역 포커스 · 좌석 뷰)
	let focusedSectionId = $state<number | null>(null);
	const focusedSection = $derived<WorldSectionBox | null>(
		focusedSectionId !== null && scene
			? (scene.sections.find((s) => s.id === focusedSectionId) ?? null)
			: null
	);

	// 구역별 현재 선택된 좌석 수 (전체 구역 뷰 배지 표시용)
	const pickedCountBySection = $derived.by(() => {
		const counts = new Map<number, number>();
		if (!scene || selectedSeatIds.size === 0) return counts;
		for (const sec of scene.sections) {
			let n = 0;
			for (const seat of sec.seats) {
				if (selectedSeatIds.has(seat.id)) n += 1;
			}
			if (n > 0) counts.set(sec.id, n);
		}
		return counts;
	});

	let camera: CanvasCamera = { scale: 1, tx: 0, ty: 0 };
	let hoveredSection = $state<WorldSectionBox | null>(null);
	let hoveredSeat = $state<WorldSeat | null>(null);
	let hoverScreen = $state<{ x: number; y: number } | null>(null);
	let isDragging = $state(false);
	let lastFittedKey = '';
	let reducedMotion = false;

	// 카메라 보간 애니메이션 상태
	let camAnimRaf = 0;
	let camAnimStart = 0;
	let camAnimFrom: CanvasCamera | null = null;
	let camAnimTo: CanvasCamera | null = null;

	// 포인터 / 멀티터치(핀치 줌) 상태 (2단계 구역 포커스 뷰 전용)
	const activePointers = new Map<number, { x: number; y: number }>();
	let primaryDrag: {
		pointerId: number;
		startX: number;
		startY: number;
		startTx: number;
		startTy: number;
		moved: boolean;
	} | null = null;
	let pinchState: {
		dist: number;
		midX: number;
		midY: number;
	} | null = null;
	let suppressClick = false;
	let rafPaintId = 0;

	interface Palette {
		bg: string;
		surface: string;
		surface1: string;
		surface2: string;
		surface3: string;
		white: string;
		white2: string;
		muted: string;
		line: string;
	}

	let palette: Palette = {
		bg: '#0b0b0c',
		surface: '#161618',
		surface1: '#1d1d21',
		surface2: '#222226',
		surface3: '#2e2e33',
		white: '#ffffff',
		white2: '#e4e4e7',
		muted: '#9ca3af',
		line: '#2a2a2e'
	};

	function readPalette() {
		if (!hostEl || typeof getComputedStyle === 'undefined') return;
		const cs = getComputedStyle(hostEl);
		const read = (v: string, fb: string) => cs.getPropertyValue(v).trim() || fb;
		palette = {
			bg: read('--bg', palette.bg),
			surface: read('--surface', palette.surface),
			surface1: read('--surface-1', palette.surface1),
			surface2: read('--surface-2', palette.surface2),
			surface3: read('--surface-3', palette.surface3),
			white: read('--white', palette.white),
			white2: read('--white-2', palette.white2),
			muted: read('--muted', palette.muted),
			line: read('--line', palette.line)
		};
	}

	function stopCameraAnim() {
		if (camAnimRaf) {
			cancelAnimationFrame(camAnimRaf);
			camAnimRaf = 0;
		}
		camAnimFrom = null;
		camAnimTo = null;
	}

	function animateCameraTo(target: CanvasCamera) {
		stopCameraAnim();
		if (reducedMotion || typeof requestAnimationFrame === 'undefined') {
			camera = { ...target };
			schedulePaint();
			return;
		}
		camAnimFrom = { ...camera };
		camAnimTo = { ...target };
		camAnimStart = performance.now();

		const step = (now: number) => {
			if (!camAnimFrom || !camAnimTo) return;
			const rawT = Math.min(1, (now - camAnimStart) / CAMERA_ANIM_MS);
			const ease = 1 - Math.pow(1 - rawT, 3); // cubicOut
			camera = {
				scale: camAnimFrom.scale + (camAnimTo.scale - camAnimFrom.scale) * ease,
				tx: camAnimFrom.tx + (camAnimTo.tx - camAnimFrom.tx) * ease,
				ty: camAnimFrom.ty + (camAnimTo.ty - camAnimFrom.ty) * ease
			};
			paintCanvas();

			if (rawT < 1) {
				camAnimRaf = requestAnimationFrame(step);
			} else {
				camAnimRaf = 0;
				camAnimFrom = null;
				camAnimTo = null;
			}
		};

		camAnimRaf = requestAnimationFrame(step);
	}

	function schedulePaint() {
		if (rafPaintId || typeof requestAnimationFrame === 'undefined') return;
		rafPaintId = requestAnimationFrame(() => {
			rafPaintId = 0;
			paintCanvas();
		});
	}

	/** 둥근 모서리 다각형 경로 생성 */
	function traceRoundedPolygon(
		ctx: CanvasRenderingContext2D,
		points: readonly WorldPoint[],
		radius: number
	) {
		const len = points.length;
		if (len < 3) return;
		ctx.beginPath();
		for (let i = 0; i < len; i++) {
			const prev = points[(i - 1 + len) % len];
			const curr = points[i];
			const next = points[(i + 1) % len];

			const dx1 = prev.x - curr.x;
			const dy1 = prev.y - curr.y;
			const len1 = Math.hypot(dx1, dy1) || 1;
			const dx2 = next.x - curr.x;
			const dy2 = next.y - curr.y;
			const len2 = Math.hypot(dx2, dy2) || 1;

			const r = Math.min(radius, len1 * 0.35, len2 * 0.35);
			const startX = curr.x + (dx1 / len1) * r;
			const startY = curr.y + (dy1 / len1) * r;
			const endX = curr.x + (dx2 / len2) * r;
			const endY = curr.y + (dy2 / len2) * r;

			if (i === 0) ctx.moveTo(startX, startY);
			else ctx.lineTo(startX, startY);
			ctx.quadraticCurveTo(curr.x, curr.y, endX, endY);
		}
		ctx.closePath();
	}

	function paintCanvas() {
		if (!canvasEl || viewW <= 0 || viewH <= 0) return;
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const targetW = Math.max(1, Math.round(viewW * dpr));
		const targetH = Math.max(1, Math.round(viewH * dpr));
		if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
			canvasEl.width = targetW;
			canvasEl.height = targetH;
		}

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, viewW, viewH);

		if (!scene) return;

		ctx.save();
		ctx.translate(camera.tx, camera.ty);
		ctx.scale(camera.scale, camera.scale);

		const r = scene.seatRadius;
		const focused = focusedSection;

		// 1) 무대(STAGE) 표시
		const st = scene.stageRect;
		ctx.globalAlpha = focused ? 0.35 : 1;
		ctx.beginPath();
		ctx.roundRect(st.x, st.y, st.width, st.height, st.height * 0.5);
		ctx.fillStyle = palette.surface2;
		ctx.fill();

		ctx.fillStyle = palette.muted;
		ctx.font = `700 ${Math.max(r * 0.95, 11 / camera.scale)}px system-ui, sans-serif`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('STAGE', st.x + st.width * 0.5, st.y + st.height * 0.52);

		if (!focused) {
			// ── 1단계: 전체 구역(Section) 뷰 — 좌석 미렌더링, 구역 도형 + 라벨 + 잔여석만 고속 렌더링 ──
			const strokePx = 1.35 / camera.scale;
			const polyRadius = Math.max(r * 1.1, 10 / camera.scale);

			for (const sec of scene.sections) {
				const isHovered = hoveredSection?.id === sec.id;
				const isSoldOut = sec.availableCount === 0;
				const pickedCnt = pickedCountBySection.get(sec.id) ?? 0;

				traceRoundedPolygon(ctx, sec.polygon, polyRadius);
				ctx.globalAlpha = isSoldOut ? 0.38 : isHovered ? 0.95 : 0.78;
				ctx.fillStyle = isHovered ? palette.surface2 : palette.surface1;
				ctx.fill();

				ctx.globalAlpha = isHovered || pickedCnt > 0 ? 0.92 : 0.55;
				ctx.lineWidth = (isHovered || pickedCnt > 0 ? 1.8 : 1.1) / camera.scale;
				ctx.strokeStyle = isHovered || pickedCnt > 0 ? palette.white : palette.line;
				ctx.stroke();

				// 구역 중앙 텍스트 (구역명 · 잔여석 · 선택 배지)
				const titleSize = Math.max(12 / camera.scale, Math.min(sec.width * 0.16, sec.height * 0.24, 18 / camera.scale));
				const subSize = Math.max(10 / camera.scale, titleSize * 0.74);

				ctx.globalAlpha = isSoldOut ? 0.55 : 1;
				ctx.fillStyle = palette.white;
				ctx.font = `700 ${titleSize}px system-ui, sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(`${sec.name}구역`, sec.centerX, sec.centerY - subSize * 0.65);

				ctx.globalAlpha = isSoldOut ? 0.5 : 0.82;
				ctx.fillStyle = isSoldOut ? palette.muted : palette.white2;
				ctx.font = `500 ${subSize}px system-ui, sans-serif`;
				const availLabel = isSoldOut ? '매진' : `잔여 ${sec.availableCount}석`;
				ctx.fillText(availLabel, sec.centerX, sec.centerY + subSize * 0.75);

				if (pickedCnt > 0) {
					const badgeText = `${pickedCnt}석 선택`;
					ctx.font = `700 ${subSize * 0.9}px system-ui, sans-serif`;
					const tw = ctx.measureText(badgeText).width;
					const padX = 7 / camera.scale;
					const padY = 3.5 / camera.scale;
					const bw = tw + padX * 2;
					const bh = subSize * 0.9 + padY * 2;
					const by = sec.centerY + subSize * 1.95;

					ctx.globalAlpha = 1;
					ctx.beginPath();
					ctx.roundRect(sec.centerX - bw * 0.5, by - bh * 0.5, bw, bh, bh * 0.5);
					ctx.fillStyle = palette.white;
					ctx.fill();

					ctx.fillStyle = palette.bg;
					ctx.fillText(badgeText, sec.centerX, by + strokePx * 0.2);
				}
			}
		} else {
			// ── 2단계: 선택 구역 포커스(Seat) 뷰 — 주변 구역은 흐린 윤곽만, 선택 구역 좌석만 뷰포트 컬링 렌더링 ──
			const polyRadius = Math.max(r * 1.0, 8 / camera.scale);

			for (const sec of scene.sections) {
				const isTarget = sec.id === focused.id;
				traceRoundedPolygon(ctx, sec.polygon, polyRadius);
				ctx.globalAlpha = isTarget ? 0.5 : 0.14;
				ctx.fillStyle = palette.surface;
				ctx.fill();

				ctx.globalAlpha = isTarget ? 0.65 : 0.22;
				ctx.lineWidth = 1.2 / camera.scale;
				ctx.strokeStyle = isTarget ? palette.line : palette.line;
				ctx.stroke();

				if (!isTarget) {
					ctx.globalAlpha = 0.28;
					ctx.fillStyle = palette.muted;
					ctx.font = `600 ${Math.max(11 / camera.scale, r * 1.1)}px system-ui, sans-serif`;
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText(`${sec.name}구역`, sec.centerX, sec.centerY);
				}
			}

			// 포커스된 구역의 좌석만 렌더링 (+ 뷰포트 컬링 & 비회전 고속 경로)
			const screenR = r * camera.scale;
			const half = r * 0.88;
			const size = half * 2;
			const seatCorner = r * 0.45;
			const useRounded = screenR >= 4.5;
			const showStroke = screenR >= 6;
			const showLabel = screenR >= 10;
			const strokePx = 1.2 / camera.scale;
			const cullMargin = screenR * 2 + 24;

			if (showLabel) {
				ctx.font = `600 ${r * 0.82}px system-ui, sans-serif`;
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
			}

			for (const seat of focused.seats) {
				// 뷰포트 컬링: 화면 밖 좌석 즉시 스킵
				const sx = seat.x * camera.scale + camera.tx;
				const sy = seat.y * camera.scale + camera.ty;
				if (
					sx < -cullMargin ||
					sx > viewW + cullMargin ||
					sy < -cullMargin ||
					sy > viewH + cullMargin
				) {
					continue;
				}

				const isAvail = seat.status === 'AVAILABLE';
				const isPicked = selectedSeatIds.has(seat.id);
				const isHovered = hoveredSeat?.id === seat.id;
				const rotated = seat.angleDeg !== 0;

				if (rotated) {
					ctx.save();
					ctx.translate(seat.x, seat.y);
					ctx.rotate((seat.angleDeg * Math.PI) / 180);
				}

				const ox = rotated ? -half : seat.x - half;
				const oy = rotated ? -half : seat.y - half;

				if (isPicked) {
					ctx.globalAlpha = 1;
					ctx.fillStyle = palette.white;
					if (useRounded) {
						ctx.beginPath();
						ctx.roundRect(ox, oy, size, size, seatCorner);
						ctx.fill();
					} else {
						ctx.fillRect(ox, oy, size, size);
					}
				} else if (isAvail) {
					ctx.globalAlpha = 1;
					ctx.fillStyle = isHovered ? palette.surface3 : palette.surface2;
					if (useRounded) {
						ctx.beginPath();
						ctx.roundRect(ox, oy, size, size, seatCorner);
						ctx.fill();
						if (showStroke) {
							ctx.lineWidth = strokePx;
							ctx.strokeStyle = isHovered ? palette.white : palette.line;
							ctx.stroke();
						}
					} else {
						ctx.fillRect(ox, oy, size, size);
					}
				} else {
					ctx.globalAlpha = 0.25;
					ctx.fillStyle = palette.surface2;
					if (useRounded) {
						ctx.beginPath();
						ctx.roundRect(ox, oy, size, size, seatCorner);
						ctx.fill();
					} else {
						ctx.fillRect(ox, oy, size, size);
					}
				}

				if (showLabel && (isPicked || isAvail)) {
					ctx.globalAlpha = 1;
					ctx.fillStyle = isPicked ? palette.bg : palette.white2;
					ctx.fillText(
						String(seat.number),
						rotated ? 0 : seat.x,
						(rotated ? 0 : seat.y) + r * 0.04
					);
				}

				if (rotated) {
					ctx.restore();
				}
			}
		}

		ctx.restore();
	}

	function focusSection(sec: WorldSectionBox) {
		if (viewW <= 0 || viewH <= 0) return;
		focusedSectionId = sec.id;
		hoveredSection = null;
		hoveredSeat = null;
		hoverScreen = null;
		const target = computeSectionFitCamera(sec, viewW, viewH, 48);
		animateCameraTo(target);
	}

	export function exitSectionFocus() {
		if (!scene || viewW <= 0 || viewH <= 0) {
			focusedSectionId = null;
			return;
		}
		focusedSectionId = null;
		hoveredSeat = null;
		hoveredSection = null;
		hoverScreen = null;
		activePointers.clear();
		primaryDrag = null;
		pinchState = null;
		isDragging = false;
		const target = computeFitCamera(scene, viewW, viewH, 36);
		animateCameraTo(target);
	}

	export function fitToView() {
		if (!scene || viewW <= 0 || viewH <= 0) return;
		const target = focusedSection
			? computeSectionFitCamera(focusedSection, viewW, viewH, 48)
			: computeFitCamera(scene, viewW, viewH, 36);
		animateCameraTo(target);
	}

	function zoomAt(clientX: number, clientY: number, factor: number) {
		if (!canvasEl || !focusedSection) return;
		stopCameraAnim();
		const rect = canvasEl.getBoundingClientRect();
		const sx = clientX - rect.left;
		const sy = clientY - rect.top;
		const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, camera.scale * factor));
		if (nextScale === camera.scale) return;

		const ratio = nextScale / camera.scale;
		camera = {
			scale: nextScale,
			tx: sx - (sx - camera.tx) * ratio,
			ty: sy - (sy - camera.ty) * ratio
		};
		schedulePaint();
	}

	function zoomCenter(factor: number) {
		if (!canvasEl || !focusedSection) return;
		const rect = canvasEl.getBoundingClientRect();
		zoomAt(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, factor);
	}

	function handleWheel(e: WheelEvent) {
		if (!scene || !focusedSection) return;
		e.preventDefault();
		const factor = Math.exp(-e.deltaY * 0.0014);
		zoomAt(e.clientX, e.clientY, factor);
	}

	function getCanvasLocal(clientX: number, clientY: number): { x: number; y: number } {
		if (!canvasEl) return { x: 0, y: 0 };
		const rect = canvasEl.getBoundingClientRect();
		return { x: clientX - rect.left, y: clientY - rect.top };
	}

	function startPinchIfReady() {
		if (activePointers.size !== 2 || !canvasEl || !focusedSection) {
			pinchState = null;
			return;
		}
		stopCameraAnim();
		const pts = Array.from(activePointers.values());
		const dx = pts[1].x - pts[0].x;
		const dy = pts[1].y - pts[0].y;
		pinchState = {
			dist: Math.hypot(dx, dy) || 1,
			midX: (pts[0].x + pts[1].x) * 0.5,
			midY: (pts[0].y + pts[1].y) * 0.5
		};
		primaryDrag = null;
		isDragging = true;
	}

	function handlePointerDown(e: PointerEvent) {
		if (!scene || !canvasEl) return;
		if (e.pointerType === 'mouse' && e.button !== 0) return;

		const local = getCanvasLocal(e.clientX, e.clientY);

		// 1단계(전체 구역 뷰): 탭/클릭으로 구역 포커스 진입
		if (!focusedSection) {
			primaryDrag = {
				pointerId: e.pointerId,
				startX: local.x,
				startY: local.y,
				startTx: camera.tx,
				startTy: camera.ty,
				moved: false
			};
			return;
		}

		// 2단계(구역 포커스 뷰): 팬 드래그 & 2-finger 핀치 줌
		canvasEl.setPointerCapture(e.pointerId);
		activePointers.set(e.pointerId, local);

		if (activePointers.size === 2) {
			startPinchIfReady();
			return;
		}

		if (activePointers.size === 1) {
			primaryDrag = {
				pointerId: e.pointerId,
				startX: local.x,
				startY: local.y,
				startTx: camera.tx,
				startTy: camera.ty,
				moved: false
			};
		}
	}

	function handlePointerMove(e: PointerEvent) {
		if (!scene || !canvasEl) return;
		const local = getCanvasLocal(e.clientX, e.clientY);

		// 1단계(전체 구역 뷰): 구역 호버 감지
		if (!focusedSection) {
			if (primaryDrag && primaryDrag.pointerId === e.pointerId) {
				if (Math.hypot(local.x - primaryDrag.startX, local.y - primaryDrag.startY) >= DRAG_THRESHOLD_PX) {
					primaryDrag.moved = true;
				}
			}
			if (e.pointerType !== 'touch') {
				const hitSec = hitTestSection(scene, camera, local.x, local.y);
				if (hitSec?.id !== hoveredSection?.id) {
					hoveredSection = hitSec;
					schedulePaint();
				}
			}
			return;
		}

		if (activePointers.has(e.pointerId)) {
			activePointers.set(e.pointerId, local);
		}

		// 2-finger 핀치 줌
		if (activePointers.size === 2 && pinchState) {
			const pts = Array.from(activePointers.values());
			const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
			const midX = (pts[0].x + pts[1].x) * 0.5;
			const midY = (pts[0].y + pts[1].y) * 0.5;

			const factor = dist / pinchState.dist;
			const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, camera.scale * factor));
			const ratio = nextScale / camera.scale;
			const dx = midX - pinchState.midX;
			const dy = midY - pinchState.midY;

			camera = {
				scale: nextScale,
				tx: midX - (midX - camera.tx) * ratio + dx,
				ty: midY - (midY - camera.ty) * ratio + dy
			};
			pinchState = { dist, midX, midY };
			suppressClick = true;
			schedulePaint();
			return;
		}

		// 1-pointer 팬 드래그
		if (primaryDrag && primaryDrag.pointerId === e.pointerId) {
			const dx = local.x - primaryDrag.startX;
			const dy = local.y - primaryDrag.startY;
			if (!primaryDrag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
				stopCameraAnim();
				primaryDrag.moved = true;
				isDragging = true;
				hoveredSeat = null;
				hoverScreen = null;
			}
			if (primaryDrag.moved) {
				camera = {
					scale: camera.scale,
					tx: primaryDrag.startTx + dx,
					ty: primaryDrag.startTy + dy
				};
				schedulePaint();
				return;
			}
		}

		// 마우스 호버 좌석 히트 테스트 (포커스된 구역 내 좌석만 검사)
		if (e.pointerType !== 'touch' && !isDragging) {
			const hit = hitTestSectionSeat(focusedSection, scene.seatRadius, camera, local.x, local.y);
			if (hit?.id !== hoveredSeat?.id) {
				hoveredSeat = hit;
				schedulePaint();
			}
			hoverScreen = hit ? local : null;
		}
	}

	function handlePointerUp(e: PointerEvent) {
		activePointers.delete(e.pointerId);
		if (activePointers.size < 2) {
			pinchState = null;
		}

		if (primaryDrag && primaryDrag.pointerId === e.pointerId) {
			const wasMoved = primaryDrag.moved;
			primaryDrag = null;
			isDragging = false;

			if (!wasMoved && !suppressClick && scene) {
				const local = getCanvasLocal(e.clientX, e.clientY);
				if (!focusedSection) {
					const hitSec = hitTestSection(scene, camera, local.x, local.y);
					if (hitSec) {
						focusSection(hitSec);
					}
				} else {
					const hit = hitTestSectionSeat(
						focusedSection,
						scene.seatRadius,
						camera,
						local.x,
						local.y
					);
					if (hit && hit.status === 'AVAILABLE') {
						onToggleSeat({
							id: hit.id,
							floorName: hit.floorName,
							sectionName: hit.sectionName,
							row: hit.row,
							number: hit.number,
							price: hit.price
						});
					}
				}
			}
		} else if (activePointers.size === 0) {
			isDragging = false;
			setTimeout(() => {
				suppressClick = false;
			}, 0);
		}
	}

	function handlePointerLeave() {
		if (!isDragging && (hoveredSeat || hoveredSection)) {
			hoveredSeat = null;
			hoveredSection = null;
			hoverScreen = null;
			schedulePaint();
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key === 'Escape' && focusedSection) {
			e.stopPropagation();
			exitSectionFocus();
		}
	}

	// 층 또는 뷰포트 변경 시 자동 맞춤 (층 변경 시 전체 구역 뷰로 초기화)
	$effect(() => {
		const curScene = scene;
		const w = viewW;
		const h = viewH;
		const floorKey = activeFloor
			? `${seatMap?.concertId ?? ''}:${seatMap?.sessionId ?? ''}:${activeFloor.id}`
			: '';
		if (!curScene || w <= 0 || h <= 0) return;

		untrack(() => {
			if (floorKey !== lastFittedKey) {
				lastFittedKey = floorKey;
				stopCameraAnim();
				focusedSectionId = null;
				hoveredSection = null;
				hoveredSeat = null;
				hoverScreen = null;
				camera = computeFitCamera(curScene, w, h, 36);
			} else if (!focusedSection) {
				stopCameraAnim();
				camera = computeFitCamera(curScene, w, h, 36);
			}
			schedulePaint();
		});
	});

	// 선택 상태 변화 시 캔버스 즉시 재그리기
	$effect(() => {
		void selectedSeatIds;
		untrack(() => schedulePaint());
	});

	onMount(() => {
		readPalette();
		if (typeof window !== 'undefined') {
			reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		}
		if (!hostEl) return;
		const ro = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			const nextW = Math.round(entry.contentRect.width);
			const nextH = Math.round(entry.contentRect.height);
			if (nextW !== viewW || nextH !== viewH) {
				viewW = nextW;
				viewH = nextH;
				schedulePaint();
			}
		});
		ro.observe(hostEl);
		return () => {
			ro.disconnect();
		};
	});

	onDestroy(() => {
		stopCameraAnim();
		if (rafPaintId) cancelAnimationFrame(rafPaintId);
	});
</script>

<svelte:window onkeydown={handleKeyDown} />

<!-- 예매 좌석 2단계 캔버스 (1단계: 전체 구역 뷰 -> 2단계: 선택 구역 포커스 · 좌석 선택 · 팬/줌) -->
<section bind:this={hostEl} class="seat-canvas-stage" aria-label="좌석 배치도">
	{#if isLoadingSeats && !seatMap}
		<div class="canvas-state" role="status" aria-live="polite">
			<LoadingSpinner size={24} />
			<p class="state-text">좌석 배치도를 불러오는 중입니다...</p>
		</div>
	{:else if !scene}
		<div class="canvas-state">
			<p class="state-text">표시할 좌석 정보가 없습니다.</p>
		</div>
	{:else}
		<canvas
			bind:this={canvasEl}
			class="seat-canvas"
			class:is-overview={!focusedSection}
			class:is-grabbing={isDragging}
			class:is-pointer={Boolean(
				(!focusedSection && hoveredSection) ||
					(focusedSection && hoveredSeat && hoveredSeat.status === 'AVAILABLE')
			)}
			onwheel={handleWheel}
			onpointerdown={handlePointerDown}
			onpointermove={handlePointerMove}
			onpointerup={handlePointerUp}
			onpointercancel={handlePointerUp}
			onpointerleave={handlePointerLeave}
			ondblclick={() => {
				if (focusedSection) fitToView();
			}}
		></canvas>

		<!-- 좌석 호버 툴팁 (2단계 구역 포커스 전용) -->
		{#if focusedSection && hoveredSeat && hoverScreen && !isDragging}
			<div
				class="seat-tooltip"
				style:left="{Math.min(viewW - 180, Math.max(12, hoverScreen.x + 14))}px"
				style:top="{Math.max(12, hoverScreen.y - 48)}px"
				role="status"
			>
				<strong class="tooltip-pos">
					{hoveredSeat.sectionName}구역 {hoveredSeat.row}열 {hoveredSeat.number}번
				</strong>
				<span class="tooltip-sub">
					{hoveredSeat.status === 'AVAILABLE'
						? formatBookingPrice(hoveredSeat.price)
						: '예매 불가'}
				</span>
			</div>
		{/if}

		<!-- 좌측 상단: 1단계(잔여 좌석 배지) / 2단계(전체 구역 돌아가기 + 현재 구역 정보) -->
		<div class="canvas-top-bar">
			{#if focusedSection}
				<button
					type="button"
					class="back-overview-btn"
					onclick={exitSectionFocus}
					aria-label="전체 구역으로 돌아가기"
				>
					<ChevronLeftIcon size={15} />
					<span>전체 구역</span>
				</button>
				<div class="canvas-avail-badge is-inline" aria-label="현재 구역 잔여 좌석">
					<strong>{focusedSection.name}구역</strong>
					<span class="badge-sep" aria-hidden="true">·</span>
					잔여 <strong>{focusedSection.availableCount}</strong> / {focusedSection.totalCount}석
				</div>
			{:else if seatMap}
				<div class="canvas-avail-badge is-inline" aria-label="잔여 좌석">
					잔여 <strong>{seatMap.available}</strong> / {seatMap.total}석
				</div>
			{/if}
		</div>

		<!-- 좌측 하단 안내/범례 -->
		{#if focusedSection}
			<div class="canvas-legend" aria-label="좌석 상태 안내">
				<span class="legend-item"><i class="legend-dot is-avail"></i>선택 가능</span>
				<span class="legend-item"><i class="legend-dot is-selected"></i>선택됨</span>
				<span class="legend-item"><i class="legend-dot is-taken"></i>불가</span>
			</div>
		{:else}
			<div class="canvas-legend" aria-label="구역 선택 안내">
				<span>구역을 선택해 좌석을 확인하세요</span>
			</div>
		{/if}

		<!-- 우측 하단 줌/초기화 컨트롤 (2단계 구역 포커스 전용) -->
		{#if focusedSection}
			<div class="canvas-zoom-controls" aria-label="좌석 화면 확대/축소">
				<button type="button" class="zoom-btn" aria-label="확대" onclick={() => zoomCenter(1.25)}>+</button>
				<button type="button" class="zoom-btn" aria-label="축소" onclick={() => zoomCenter(0.8)}>−</button>
				<button type="button" class="zoom-btn is-fit" aria-label="구역 맞춤" onclick={fitToView}>
					<RotateCcwIcon size={14} />
				</button>
			</div>
		{/if}
	{/if}
</section>

<style>
	.seat-canvas-stage {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 0;
		background: var(--bg);
		overflow: hidden;
		user-select: none;
		-webkit-user-select: none;
		touch-action: none;
	}

	.seat-canvas {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
	}

	.seat-canvas.is-overview {
		cursor: default;
	}

	.seat-canvas.is-pointer {
		cursor: pointer;
	}

	.seat-canvas.is-grabbing {
		cursor: grabbing;
	}

	.canvas-state {
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
		padding: 1.5rem;
		box-sizing: border-box;
		text-align: center;
	}

	.state-text {
		margin: 0;
		font-size: 0.88rem;
		color: var(--muted);
	}

	.seat-tooltip {
		position: absolute;
		z-index: 5;
		pointer-events: none;
		padding: 0.45rem 0.7rem;
		border-radius: 10px;
		background: var(--surface);
		border: var(--thin-border);
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		white-space: nowrap;
	}

	.tooltip-pos {
		font-size: 0.78rem;
		font-weight: var(--fw-semibold);
		color: var(--white);
	}

	.tooltip-sub {
		font-size: 0.72rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.canvas-top-bar {
		position: absolute;
		left: 0.9rem;
		top: 0.9rem;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex-wrap: wrap;
	}

	.back-overview-btn {
		height: 30px;
		padding: 0 0.72rem 0 0.5rem;
		border: var(--thin-border);
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 88%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		color: var(--white);
		font: inherit;
		font-size: 0.76rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		cursor: pointer;
		transition: background-color 0.15s ease;
	}

	.back-overview-btn:hover {
		background: var(--surface-2);
	}

	.canvas-avail-badge {
		padding: 0.38rem 0.72rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 84%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		font-size: 0.76rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		pointer-events: none;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.canvas-avail-badge strong {
		color: var(--white);
		font-weight: var(--fw-bold);
	}

	.badge-sep {
		opacity: 0.5;
	}

	.canvas-legend {
		position: absolute;
		left: 0.9rem;
		bottom: 0.9rem;
		z-index: 4;
		padding: 0.4rem 0.7rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--surface) 82%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		font-size: 0.72rem;
		color: var(--muted);
		pointer-events: none;
	}

	.legend-item {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
	}

	.legend-dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		display: inline-block;
	}

	.legend-dot.is-avail {
		background: var(--surface-2);
		border: 1px solid var(--line);
	}

	.legend-dot.is-selected {
		background: var(--white);
	}

	.legend-dot.is-taken {
		background: var(--surface-2);
		opacity: 0.28;
	}

	.canvas-zoom-controls {
		position: absolute;
		right: 0.9rem;
		bottom: 0.9rem;
		z-index: 4;
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.zoom-btn {
		width: 32px;
		height: 32px;
		padding: 0;
		border: none;
		border-radius: 9px;
		background: color-mix(in srgb, var(--surface) 86%, transparent);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		color: var(--white-2);
		font: inherit;
		font-size: 1rem;
		font-weight: var(--fw-semibold);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.15s ease,
			color 0.15s ease;
	}

	.zoom-btn:hover {
		background: var(--surface-2);
		color: var(--white);
	}
</style>
