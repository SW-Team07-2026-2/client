import type { SeatFloorDto, SeatNodeDto, SeatSectionDto } from './types';

export interface WorldPoint {
	x: number;
	y: number;
}

export interface WorldSeat {
	id: number;
	floorName: string;
	sectionId: number;
	sectionName: string;
	row: string | number;
	number: number | string;
	price: number;
	status: SeatNodeDto['status'];
	x: number;
	y: number;
	angleDeg: number;
}

export interface WorldSectionBox {
	id: number;
	name: string;
	shape: string | null;
	angleDeg: number;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	height: number;
	centerX: number;
	centerY: number;
	labelY: number;
	polygon: WorldPoint[];
	seats: WorldSeat[];
	totalCount: number;
	availableCount: number;
}

export interface WorldFloorScene {
	seats: WorldSeat[];
	sections: WorldSectionBox[];
	seatRadius: number;
	bounds: {
		minX: number;
		minY: number;
		maxX: number;
		maxY: number;
		width: number;
		height: number;
	};
	stageRect: {
		x: number;
		y: number;
		width: number;
		height: number;
	};
}

export interface CanvasCamera {
	scale: number;
	tx: number;
	ty: number;
}

function hasValidCoordinates(sections: readonly SeatSectionDto[]): boolean {
	let count = 0;
	let nonZero = 0;
	for (const sec of sections) {
		for (const s of sec.seats) {
			if (
				typeof s.x === 'number' &&
				Number.isFinite(s.x) &&
				typeof s.y === 'number' &&
				Number.isFinite(s.y)
			) {
				count += 1;
				if (s.x !== 0 || s.y !== 0) nonZero += 1;
			}
		}
	}
	return count > 0 && nonZero > 0;
}

function estimateSeatRadius(seats: readonly WorldSeat[]): number {
	if (seats.length < 2) return 14;

	let minDistSq = Infinity;
	const sample = seats.slice(0, 400);
	for (let i = 0; i < sample.length; i++) {
		const a = sample[i];
		for (let j = i + 1; j < sample.length; j++) {
			const b = sample[j];
			if (a.sectionId !== b.sectionId) continue;
			const dx = a.x - b.x;
			const dy = a.y - b.y;
			const d2 = dx * dx + dy * dy;
			if (d2 > 0.01 && d2 < minDistSq) {
				minDistSq = d2;
			}
		}
	}

	if (!Number.isFinite(minDistSq)) return 14;
	const minDist = Math.sqrt(minDistSq);
	return Math.max(5, Math.min(26, minDist * 0.36));
}

/** Andrew's monotone chain convex hull (O(N log N)) */
function computeConvexHull(points: readonly WorldPoint[]): WorldPoint[] {
	if (points.length <= 2) return [...points];
	const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));

	const cross = (o: WorldPoint, a: WorldPoint, b: WorldPoint) =>
		(a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

	const lower: WorldPoint[] = [];
	for (const p of sorted) {
		while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
			lower.pop();
		}
		lower.push(p);
	}

	const upper: WorldPoint[] = [];
	for (let i = sorted.length - 1; i >= 0; i--) {
		const p = sorted[i];
		while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
			upper.pop();
		}
		upper.push(p);
	}

	lower.pop();
	upper.pop();
	return lower.concat(upper);
}

/** 다각형 각 꼭짓점을 중심에서 바깥 방향으로 pad 만큼 확장 */
function buildSectionPolygon(
	seats: readonly WorldSeat[],
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
	pad: number
): WorldPoint[] {
	const rectFallback: WorldPoint[] = [
		{ x: minX, y: minY },
		{ x: maxX, y: minY },
		{ x: maxX, y: maxY },
		{ x: minX, y: maxY }
	];

	if (seats.length < 3) return rectFallback;

	const hull = computeConvexHull(seats);
	if (hull.length < 3) return rectFallback;

	// 볼록 껍질 면적이 너무 작으면(일직선 배치) 직사각형 폴백
	let area2 = 0;
	let cx = 0;
	let cy = 0;
	for (let i = 0; i < hull.length; i++) {
		const a = hull[i];
		const b = hull[(i + 1) % hull.length];
		area2 += a.x * b.y - b.x * a.y;
		cx += a.x;
		cy += a.y;
	}
	if (Math.abs(area2) < pad * pad * 0.5) return rectFallback;

	cx /= hull.length;
	cy /= hull.length;

	return hull.map((p) => {
		const dx = p.x - cx;
		const dy = p.y - cy;
		const len = Math.hypot(dx, dy) || 1;
		return {
			x: p.x + (dx / len) * pad,
			y: p.y + (dy / len) * pad
		};
	});
}

function buildFallbackSeats(floor: SeatFloorDto): WorldSeat[] {
	const seats: WorldSeat[] = [];
	const SEAT_STEP = 34;
	const SECTION_GAP_Y = 64;
	let cursorY = 0;

	for (const sec of floor.sections) {
		const rowMap = new Map<string, SeatNodeDto[]>();
		for (const s of sec.seats) {
			const rk = String(s.row ?? '').trim() || '-';
			const arr = rowMap.get(rk);
			if (arr) arr.push(s);
			else rowMap.set(rk, [s]);
		}

		const sortedRows = Array.from(rowMap.entries()).sort(([a], [b]) =>
			a.localeCompare(b, 'ko', { numeric: true })
		);

		for (let rIdx = 0; rIdx < sortedRows.length; rIdx++) {
			const [, rowSeats] = sortedRows[rIdx];
			const sorted = [...rowSeats].sort((a, b) =>
				String(a.number).localeCompare(String(b.number), 'ko', { numeric: true })
			);
			const rowWidth = (sorted.length - 1) * SEAT_STEP;
			const startX = -rowWidth * 0.5;
			for (let cIdx = 0; cIdx < sorted.length; cIdx++) {
				const s = sorted[cIdx];
				seats.push({
					id: s.id,
					floorName: floor.name,
					sectionId: sec.id,
					sectionName: sec.name,
					row: s.row,
					number: s.number,
					price: s.price,
					status: s.status,
					x: startX + cIdx * SEAT_STEP,
					y: cursorY + rIdx * SEAT_STEP,
					angleDeg: 0
				});
			}
		}

		cursorY += Math.max(1, sortedRows.length) * SEAT_STEP + SECTION_GAP_Y;
	}

	return seats;
}

/**
 * 층(SeatFloorDto) 데이터를 월드 좌표 씬(구역 폴리곤 · 구역별 좌석 · 무대 · 전체 바운드)으로 정규화
 */
export function buildFloorScene(floor: SeatFloorDto | null): WorldFloorScene | null {
	if (!floor || floor.sections.length === 0) return null;

	const useBackendCoords = hasValidCoordinates(floor.sections);
	const seats: WorldSeat[] = [];
	const sectionMetaMap = new Map<number, { shape: string | null; angleDeg: number }>();

	for (const sec of floor.sections) {
		sectionMetaMap.set(sec.id, {
			shape: sec.shape ?? null,
			angleDeg: typeof sec.angle === 'number' && Number.isFinite(sec.angle) ? sec.angle : 0
		});
	}

	if (useBackendCoords) {
		for (const sec of floor.sections) {
			const secAngle = typeof sec.angle === 'number' && Number.isFinite(sec.angle) ? sec.angle : 0;
			for (const s of sec.seats) {
				if (typeof s.x !== 'number' || typeof s.y !== 'number') continue;
				const seatAngle =
					typeof s.angle === 'number' && Number.isFinite(s.angle) ? s.angle : secAngle;
				seats.push({
					id: s.id,
					floorName: floor.name,
					sectionId: sec.id,
					sectionName: sec.name,
					row: s.row,
					number: s.number,
					price: s.price,
					status: s.status,
					x: s.x,
					y: s.y,
					angleDeg: seatAngle
				});
			}
		}
	} else {
		seats.push(...buildFallbackSeats(floor));
	}

	if (seats.length === 0) return null;

	const seatRadius = useBackendCoords ? estimateSeatRadius(seats) : 12;
	const secPad = seatRadius * 1.4;

	const grouped = new Map<number, WorldSeat[]>();
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;

	for (const seat of seats) {
		if (seat.x - seatRadius < minX) minX = seat.x - seatRadius;
		if (seat.y - seatRadius < minY) minY = seat.y - seatRadius;
		if (seat.x + seatRadius > maxX) maxX = seat.x + seatRadius;
		if (seat.y + seatRadius > maxY) maxY = seat.y + seatRadius;

		const list = grouped.get(seat.sectionId);
		if (list) list.push(seat);
		else grouped.set(seat.sectionId, [seat]);
	}

	const sections: WorldSectionBox[] = [];
	for (const [sectionId, secSeats] of grouped.entries()) {
		let sMinX = Infinity;
		let sMinY = Infinity;
		let sMaxX = -Infinity;
		let sMaxY = -Infinity;
		let availableCount = 0;

		for (const s of secSeats) {
			if (s.x - seatRadius < sMinX) sMinX = s.x - seatRadius;
			if (s.y - seatRadius < sMinY) sMinY = s.y - seatRadius;
			if (s.x + seatRadius > sMaxX) sMaxX = s.x + seatRadius;
			if (s.y + seatRadius > sMaxY) sMaxY = s.y + seatRadius;
			if (s.status === 'AVAILABLE') availableCount += 1;
		}

		sMinX -= secPad;
		sMinY -= secPad;
		sMaxX += secPad;
		sMaxY += secPad;

		const meta = sectionMetaMap.get(sectionId);
		const polygon = buildSectionPolygon(secSeats, sMinX, sMinY, sMaxX, sMaxY, secPad * 1.1);

		let polyMinX = sMinX;
		let polyMinY = sMinY;
		let polyMaxX = sMaxX;
		let polyMaxY = sMaxY;
		for (const p of polygon) {
			if (p.x < polyMinX) polyMinX = p.x;
			if (p.y < polyMinY) polyMinY = p.y;
			if (p.x > polyMaxX) polyMaxX = p.x;
			if (p.y > polyMaxY) polyMaxY = p.y;
		}

		sections.push({
			id: sectionId,
			name: secSeats[0].sectionName,
			shape: meta?.shape ?? null,
			angleDeg: meta?.angleDeg ?? 0,
			minX: polyMinX,
			minY: polyMinY,
			maxX: polyMaxX,
			maxY: polyMaxY,
			width: Math.max(1, polyMaxX - polyMinX),
			height: Math.max(1, polyMaxY - polyMinY),
			centerX: (polyMinX + polyMaxX) * 0.5,
			centerY: (polyMinY + polyMaxY) * 0.5,
			labelY: polyMinY - seatRadius * 0.6,
			polygon,
			seats: secSeats,
			totalCount: secSeats.length,
			availableCount
		});
	}

	const rawWidth = Math.max(seatRadius * 6, maxX - minX);
	const stageWidth = Math.min(rawWidth * 0.72, Math.max(seatRadius * 14, rawWidth * 0.55));
	const stageHeight = Math.max(seatRadius * 2.1, Math.min(seatRadius * 3.2, rawWidth * 0.08));
	const stageGap = seatRadius * 3.4;
	const stageRect = {
		x: (minX + maxX) * 0.5 - stageWidth * 0.5,
		y: minY - stageGap - stageHeight,
		width: stageWidth,
		height: stageHeight
	};

	const sceneMinX = Math.min(minX - secPad, stageRect.x);
	const sceneMinY = stageRect.y;
	const sceneMaxX = Math.max(maxX + secPad, stageRect.x + stageRect.width);
	const sceneMaxY = maxY + secPad;

	return {
		seats,
		sections,
		seatRadius,
		bounds: {
			minX: sceneMinX,
			minY: sceneMinY,
			maxX: sceneMaxX,
			maxY: sceneMaxY,
			width: Math.max(1, sceneMaxX - sceneMinX),
			height: Math.max(1, sceneMaxY - sceneMinY)
		},
		stageRect
	};
}

/**
 * 씬 전체(전체 구역 뷰)가 뷰포트 중앙에 여백을 두고 딱 맞도록 카메라 계산
 */
export function computeFitCamera(
	scene: WorldFloorScene,
	viewWidth: number,
	viewHeight: number,
	padding = 36
): CanvasCamera {
	if (viewWidth <= 0 || viewHeight <= 0) {
		return { scale: 1, tx: 0, ty: 0 };
	}
	const availW = Math.max(40, viewWidth - padding * 2);
	const availH = Math.max(40, viewHeight - padding * 2);
	const scale = Math.min(availW / scene.bounds.width, availH / scene.bounds.height);
	const clampedScale = Math.max(0.05, Math.min(4, scale));
	const cx = scene.bounds.minX + scene.bounds.width * 0.5;
	const cy = scene.bounds.minY + scene.bounds.height * 0.5;
	return {
		scale: clampedScale,
		tx: viewWidth * 0.5 - cx * clampedScale,
		ty: viewHeight * 0.5 - cy * clampedScale
	};
}

/**
 * 특정 구역이 뷰포트 중앙에 딱 맞도록 포커스 카메라 계산
 */
export function computeSectionFitCamera(
	section: WorldSectionBox,
	viewWidth: number,
	viewHeight: number,
	padding = 48
): CanvasCamera {
	if (viewWidth <= 0 || viewHeight <= 0) {
		return { scale: 1, tx: 0, ty: 0 };
	}
	const availW = Math.max(40, viewWidth - padding * 2);
	const availH = Math.max(40, viewHeight - padding * 2);
	const scale = Math.min(availW / section.width, availH / section.height);
	const clampedScale = Math.max(0.15, Math.min(5, scale));
	return {
		scale: clampedScale,
		tx: viewWidth * 0.5 - section.centerX * clampedScale,
		ty: viewHeight * 0.5 - section.centerY * clampedScale
	};
}

function pointInPolygon(px: number, py: number, poly: readonly WorldPoint[]): boolean {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const xi = poly[i].x;
		const yi = poly[i].y;
		const xj = poly[j].x;
		const yj = poly[j].y;
		const intersect =
			yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
		if (intersect) inside = !inside;
	}
	return inside;
}

/**
 * 전체 구역 뷰에서 클릭/호버된 구역 히트 테스트
 */
export function hitTestSection(
	scene: WorldFloorScene,
	camera: CanvasCamera,
	screenX: number,
	screenY: number
): WorldSectionBox | null {
	const wx = (screenX - camera.tx) / camera.scale;
	const wy = (screenY - camera.ty) / camera.scale;

	for (let i = scene.sections.length - 1; i >= 0; i--) {
		const sec = scene.sections[i];
		if (wx < sec.minX || wx > sec.maxX || wy < sec.minY || wy > sec.maxY) continue;
		if (pointInPolygon(wx, wy, sec.polygon)) {
			return sec;
		}
	}
	return null;
}

/**
 * 포커스된 구역 내 좌석만 대상으로 한 고속 히트 테스트
 */
export function hitTestSectionSeat(
	section: WorldSectionBox,
	seatRadius: number,
	camera: CanvasCamera,
	screenX: number,
	screenY: number
): WorldSeat | null {
	const wx = (screenX - camera.tx) / camera.scale;
	const wy = (screenY - camera.ty) / camera.scale;
	const hitR = seatRadius * 1.25;
	const hitR2 = hitR * hitR;

	let best: WorldSeat | null = null;
	let bestDist2 = hitR2;

	for (const seat of section.seats) {
		const dx = wx - seat.x;
		const dy = wy - seat.y;
		const d2 = dx * dx + dy * dy;
		if (d2 <= bestDist2) {
			bestDist2 = d2;
			best = seat;
		}
	}

	return best;
}
