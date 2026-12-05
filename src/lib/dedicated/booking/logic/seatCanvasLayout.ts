import type { RawSectionShape, SeatFloorDto, SeatNodeDto, SeatSectionDto } from './types';

export const WORLD_SIZE = 2000;

const KO_NUM_COLLATOR = new Intl.Collator('ko', { numeric: true });

export interface SpatialSeatGrid {
	minX: number;
	minY: number;
	cellSize: number;
	cols: number;
	rows: number;
	cells: Map<number, WorldSeat[]>;
}

export interface WorldPoint {
	x: number;
	y: number;
}

export interface WorldRowAnchor {
	row: string | number;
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
	/** 사전 계산된 화면 표시 라벨 ('열-번') 및 길이 */
	label: string;
	labelLen: number;
	price: number;
	status: SeatNodeDto['status'];
	x: number;
	y: number;
	/** 섹션 alignAngleRad 기준 회전 보정된 로컬 좌표 (단일 패스 배치 드로잉용) */
	localX: number;
	localY: number;
	/** 월드 공간에서의 사각형 회전 각도 (radians) */
	renderAngleRad: number;
}

export interface WorldSectionBox {
	id: number;
	name: string;
	angleDeg: number;
	/** 좌석 열의 실제 월드 축 각도 (좌석 사각형 정렬용, radians) */
	alignAngleRad: number;
	/** 좌석 열이 수평이고 무대가 위쪽을 향하도록 하는 카메라 회전각 (radians) */
	viewRotationRad: number;
	/** 섹션 내 모든 좌석이 동일한 각도인지 여부 (true면 단일 패스 배치 드로잉) */
	hasUniformSeatAngle: boolean;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	width: number;
	height: number;
	centerX: number;
	centerY: number;
	/** viewRotationRad 회전된 상태에서의 바운드 (피팅 및 패닝 클램핑용) */
	rotBounds: {
		minX: number;
		minY: number;
		maxX: number;
		maxY: number;
		width: number;
		height: number;
		centerX: number;
		centerY: number;
	};
	polygon: WorldPoint[];
	seats: WorldSeat[];
	seatById: Map<number, WorldSeat>;
	spatialGrid: SpatialSeatGrid;
	rowAnchors: WorldRowAnchor[];
	totalCount: number;
	availableCount: number;
}

export interface WorldFloorScene {
	floorId: number;
	floorName: string;
	seats: WorldSeat[];
	sections: WorldSectionBox[];
	seatRadius: number;
	seatWidth: number;
	seatHeight: number;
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
	rotation: number;
}

export interface SectionZoomLimits {
	fitScale: number;
	minScale: number;
	maxScale: number;
}

export function normalizeAngle(rad: number): number {
	let a = rad % (Math.PI * 2);
	if (a > Math.PI) a -= Math.PI * 2;
	if (a < -Math.PI) a += Math.PI * 2;
	return a;
}

/** 방향성 없는 직선(축) 각도를 [-π/2, π/2)로 정규화 */
function normalizeAxis(rad: number): number {
	let a = rad % Math.PI;
	if (a >= Math.PI * 0.5) a -= Math.PI;
	if (a < -Math.PI * 0.5) a += Math.PI;
	return a;
}

/** 두 직선(축) 사이의 최소 사잇각 [0, π/2] */
function axisAngleDiff(a: number, b: number): number {
	return Math.abs(normalizeAxis(a - b));
}

export function worldToScreen(camera: CanvasCamera, wx: number, wy: number): WorldPoint {
	const c = Math.cos(camera.rotation);
	const s = Math.sin(camera.rotation);
	const rx = c * wx - s * wy;
	const ry = s * wx + c * wy;
	return {
		x: camera.scale * rx + camera.tx,
		y: camera.scale * ry + camera.ty
	};
}

export function screenToWorld(camera: CanvasCamera, sx: number, sy: number): WorldPoint {
	const ux = (sx - camera.tx) / camera.scale;
	const uy = (sy - camera.ty) / camera.scale;
	const c = Math.cos(camera.rotation);
	const s = Math.sin(camera.rotation);
	return {
		x: c * ux + s * uy,
		y: -s * ux + c * uy
	};
}

function parseShapePolygon(shape: SeatSectionDto['shape'], coordScale: number): WorldPoint[] | null {
	if (!Array.isArray(shape) || shape.length < 3) return null;
	const pts: WorldPoint[] = [];
	for (const pair of shape as RawSectionShape) {
		if (!Array.isArray(pair) || pair.length < 2) continue;
		const x = Number(pair[0]);
		const y = Number(pair[1]);
		if (Number.isFinite(x) && Number.isFinite(y)) {
			pts.push({ x: x * coordScale, y: y * coordScale });
		}
	}
	return pts.length >= 3 ? pts : null;
}

function detectCoordinateScale(sections: readonly SeatSectionDto[]): {
	hasCoords: boolean;
	coordScale: number;
} {
	let count = 0;
	let nonZero = 0;
	let maxAbs = 0;

	for (const sec of sections) {
		if (Array.isArray(sec.shape)) {
			for (const p of sec.shape as RawSectionShape) {
				if (Array.isArray(p) && p.length >= 2) {
					const ax = Math.abs(Number(p[0]));
					const ay = Math.abs(Number(p[1]));
					if (Number.isFinite(ax) && ax > maxAbs) maxAbs = ax;
					if (Number.isFinite(ay) && ay > maxAbs) maxAbs = ay;
				}
			}
		}
		for (const s of sec.seats) {
			if (
				typeof s.x === 'number' &&
				Number.isFinite(s.x) &&
				typeof s.y === 'number' &&
				Number.isFinite(s.y)
			) {
				count += 1;
				if (s.x !== 0 || s.y !== 0) nonZero += 1;
				const ax = Math.abs(s.x);
				const ay = Math.abs(s.y);
				if (ax > maxAbs) maxAbs = ax;
				if (ay > maxAbs) maxAbs = ay;
			}
		}
	}

	const hasCoords = count > 0 && nonZero > 0;
	const isNormalized = hasCoords && maxAbs > 0 && maxAbs <= 1.5;
	return {
		hasCoords,
		coordScale: isNormalized ? WORLD_SIZE : 1
	};
}

function estimateSeatRadius(seats: readonly { sectionId: number; x: number; y: number }[]): number {
	if (seats.length < 2) return 10;

	let minDistSq = Infinity;
	const limit = Math.min(seats.length, 320);

	for (let i = 0; i < limit; i++) {
		const a = seats[i];
		for (let j = i + 1; j < limit; j++) {
			const b = seats[j];
			if (a.sectionId !== b.sectionId) continue;
			const dx = a.x - b.x;
			const dy = a.y - b.y;
			const d2 = dx * dx + dy * dy;
			if (d2 > 1e-4 && d2 < minDistSq) {
				minDistSq = d2;
			}
		}
	}

	if (!Number.isFinite(minDistSq)) return 10;
	const minDist = Math.sqrt(minDistSq);
	return Math.max(1.8, Math.min(26, minDist * 0.38));
}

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

function buildFallbackPolygon(
	seats: readonly WorldPoint[],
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

interface RawWorldSeat {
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

function buildFallbackSeats(floor: SeatFloorDto): RawWorldSeat[] {
	const seats: RawWorldSeat[] = [];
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
			KO_NUM_COLLATOR.compare(a, b)
		);

		for (let rIdx = 0; rIdx < sortedRows.length; rIdx++) {
			const [, rowSeats] = sortedRows[rIdx];
			const sorted = [...rowSeats].sort((a, b) =>
				KO_NUM_COLLATOR.compare(String(a.number), String(b.number))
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
 * 섹션 폴리곤 변 중 무대 방향(toStage)에 가장 수직인 변의 축 각도 추정 (폴백용)
 */
function estimatePolygonRowAxis(
	polygon: readonly WorldPoint[],
	toStageX: number,
	toStageY: number
): number | null {
	if (polygon.length < 3) return null;
	let bestAxis: number | null = null;
	let bestScore = -Infinity;

	for (let i = 0; i < polygon.length; i++) {
		const a = polygon[i];
		const b = polygon[(i + 1) % polygon.length];
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const len = Math.hypot(dx, dy);
		if (len < 1e-3) continue;

		const ux = dx / len;
		const uy = dy / len;
		// 무대 방향과 수직일수록 |ux*toStageX + uy*toStageY|가 0에 가까움
		const perpFactor = 1 - Math.abs(ux * toStageX + uy * toStageY);
		const score = perpFactor * Math.sqrt(len);
		if (score > bestScore) {
			bestScore = score;
			bestAxis = normalizeAxis(Math.atan2(uy, ux));
		}
	}

	return bestAxis;
}

/**
 * 무대 방향 · 좌석 열 배치 · 섹션/좌석 angle을 종합해
 * 1) 좌석 열 축(alignAngleRad), 2) 무대가 위쪽을 향하고 열이 수평이 되는 카메라 회전각(viewRotationRad),
 * 3) 백엔드 angle 부호(degSign)를 계산
 */
function resolveSectionOrientation(
	secSeats: readonly RawWorldSeat[],
	polygon: readonly WorldPoint[],
	secAngleDeg: number,
	secCenterX: number,
	secCenterY: number,
	stageCenterX: number,
	stageCenterY: number
): { alignAngleRad: number; viewRotationRad: number; degSign: 1 | -1 } {
	const rows = new Map<string, RawWorldSeat[]>();
	for (const s of secSeats) {
		const rk = String(s.row ?? '').trim();
		const list = rows.get(rk);
		if (list) list.push(s);
		else rows.set(rk, [s]);
	}

	// 1. 같은 열 내 좌석들로 열 축(mod π) 계산 (2배각 평균으로 좌우 반전 상쇄 방지)
	let sumCos2 = 0;
	let sumSin2 = 0;
	let rowAxisWeight = 0;

	const rowCentroids: Array<{ key: string; x: number; y: number }> = [];

	for (const [rk, list] of rows.entries()) {
		let cx = 0;
		let cy = 0;
		for (const s of list) {
			cx += s.x;
			cy += s.y;
		}
		rowCentroids.push({ key: rk, x: cx / list.length, y: cy / list.length });

		if (list.length < 2) continue;
		const sorted = [...list].sort((a, b) =>
			KO_NUM_COLLATOR.compare(String(a.number), String(b.number))
		);
		const first = sorted[0];
		const last = sorted[sorted.length - 1];
		const dx = last.x - first.x;
		const dy = last.y - first.y;
		const len = Math.hypot(dx, dy);
		if (len > 1e-3) {
			const theta = Math.atan2(dy, dx);
			const w = list.length - 1;
			sumCos2 += Math.cos(theta * 2) * w;
			sumSin2 += Math.sin(theta * 2) * w;
			rowAxisWeight += w;
		}
	}

	// 2. 열 진행 방향 (뒷열 → 앞열 = 보통 무대 방향)
	let frontDirX = 0;
	let frontDirY = 0;
	let hasFrontDir = false;

	if (rowCentroids.length >= 2) {
		rowCentroids.sort((a, b) => KO_NUM_COLLATOR.compare(a.key, b.key));
		const front = rowCentroids[0];
		const back = rowCentroids[rowCentroids.length - 1];
		const dx = front.x - back.x;
		const dy = front.y - back.y;
		const len = Math.hypot(dx, dy);
		if (len > 1e-3) {
			frontDirX = dx / len;
			frontDirY = dy / len;
			hasFrontDir = true;
		}
	}

	// 3. 섹션 중심 → 무대 중심 단위 벡터
	const rawStageDx = stageCenterX - secCenterX;
	const rawStageDy = stageCenterY - secCenterY;
	const rawStageLen = Math.hypot(rawStageDx, rawStageDy);
	const toStageX = rawStageLen > 1e-3 ? rawStageDx / rawStageLen : 0;
	const toStageY = rawStageLen > 1e-3 ? rawStageDy / rawStageLen : -1;

	// 4. 최종 열 축 결정 (실제 좌석 열 → 열 진행 수직축 → 섹션/좌석 angle → 폴리곤 변)
	let alignAngleRad: number;
	if (rowAxisWeight > 0 && Math.hypot(sumCos2, sumSin2) > 1e-3) {
		alignAngleRad = normalizeAxis(0.5 * Math.atan2(sumSin2, sumCos2));
	} else if (hasFrontDir) {
		alignAngleRad = normalizeAxis(Math.atan2(frontDirY, frontDirX) + Math.PI * 0.5);
	} else if (Math.abs(secAngleDeg) > 0.01) {
		alignAngleRad = normalizeAxis((secAngleDeg * Math.PI) / 180);
	} else {
		const polyAxis = estimatePolygonRowAxis(polygon, toStageX, toStageY);
		alignAngleRad = polyAxis ?? 0;
	}

	// 5. 백엔드 angleDeg 부호 판별 (CW vs CCW)
	let degSign: 1 | -1 = 1;
	const sampleAngleDeg =
		Math.abs(secAngleDeg) > 0.5
			? secAngleDeg
			: (secSeats.find((s) => Math.abs(s.angleDeg) > 0.5)?.angleDeg ?? 0);

	if (Math.abs(sampleAngleDeg) > 0.5) {
		const rawRad = (sampleAngleDeg * Math.PI) / 180;
		const diffPos = axisAngleDiff(alignAngleRad, rawRad);
		const diffNeg = axisAngleDiff(alignAngleRad, -rawRad);
		if (diffNeg + 0.05 < diffPos) {
			degSign = -1;
		}
	}

	// 6. 열이 수평이 되는 두 후보 중 무대가 화면 위쪽 (0, -1)을 향하는 회전각 선택
	const candA = normalizeAngle(-alignAngleRad);
	const candB = normalizeAngle(candA + Math.PI);

	const scoreCandidate = (rot: number): number => {
		const sinR = Math.sin(rot);
		const cosR = Math.cos(rot);
		// 회전된 무대 방향의 위쪽(-Y) 성분 (1.0이면 정북/상단)
		const stageUp = -(sinR * toStageX + cosR * toStageY);
		// 회전된 앞열(1열) 방향의 위쪽(-Y) 성분 (무대가 열과 거의 나란할 때 타이브레이커)
		const frontUp = hasFrontDir ? -(sinR * frontDirX + cosR * frontDirY) : 0;
		return stageUp * 1.0 + frontUp * 0.25 - Math.abs(rot) * 0.01;
	};

	const viewRotationRad = scoreCandidate(candA) >= scoreCandidate(candB) ? candA : candB;

	return { alignAngleRad, viewRotationRad, degSign };
}

/**
 * 최종 회전 화면(viewRotationRad) 기준 각 수평 열의 가장 왼쪽 바깥에 열 번호 앵커 배치
 */
function buildRowAnchors(
	seats: readonly WorldSeat[],
	viewRotationRad: number,
	offsetDist: number
): WorldRowAnchor[] {
	const cosV = Math.cos(viewRotationRad);
	const sinV = Math.sin(viewRotationRad);

	const map = new Map<string, { seat: WorldSeat; vx: number }>();
	for (const s of seats) {
		const key = String(s.row ?? '').trim();
		if (!key) continue;
		const vx = cosV * s.x - sinV * s.y;
		const prev = map.get(key);
		if (!prev || vx < prev.vx) {
			map.set(key, { seat: s, vx });
		}
	}

	// 화면 왼쪽(-1, 0)의 월드 방향 벡터 = (-cosV, +sinV)
	const leftWorldX = -cosV * offsetDist;
	const leftWorldY = sinV * offsetDist;

	const anchors: WorldRowAnchor[] = [];
	for (const { seat } of map.values()) {
		anchors.push({
			row: seat.row,
			x: seat.x + leftWorldX,
			y: seat.y + leftWorldY
		});
	}
	return anchors;
}

function buildSpatialSeatGrid(
	seats: readonly WorldSeat[],
	minX: number,
	minY: number,
	maxX: number,
	maxY: number,
	cellSize: number
): SpatialSeatGrid {
	const safeCell = Math.max(8, cellSize);
	const cols = Math.max(1, Math.ceil((maxX - minX) / safeCell) + 1);
	const rows = Math.max(1, Math.ceil((maxY - minY) / safeCell) + 1);
	const cells = new Map<number, WorldSeat[]>();

	for (const seat of seats) {
		const c = Math.max(0, Math.min(cols - 1, Math.floor((seat.x - minX) / safeCell)));
		const r = Math.max(0, Math.min(rows - 1, Math.floor((seat.y - minY) / safeCell)));
		const key = r * cols + c;
		const bucket = cells.get(key);
		if (bucket) bucket.push(seat);
		else cells.set(key, [seat]);
	}

	return { minX, minY, cellSize: safeCell, cols, rows, cells };
}

interface SectionDraft {
	sectionId: number;
	name: string;
	angleDeg: number;
	rawSeats: RawWorldSeat[];
	polygon: WorldPoint[];
	polyMinX: number;
	polyMinY: number;
	polyMaxX: number;
	polyMaxY: number;
	centerX: number;
	centerY: number;
	availableCount: number;
}

export function buildFloorScene(floor: SeatFloorDto | null): WorldFloorScene | null {
	if (!floor || floor.sections.length === 0) return null;

	const { hasCoords, coordScale } = detectCoordinateScale(floor.sections);
	const rawSeats: RawWorldSeat[] = [];
	const sectionDtoMap = new Map<number, SeatSectionDto>();

	for (const sec of floor.sections) {
		sectionDtoMap.set(sec.id, sec);
	}

	if (hasCoords) {
		for (const sec of floor.sections) {
			const secAngle = typeof sec.angle === 'number' && Number.isFinite(sec.angle) ? sec.angle : 0;
			for (const s of sec.seats) {
				if (typeof s.x !== 'number' || typeof s.y !== 'number') continue;
				const seatAngle =
					typeof s.angle === 'number' && Number.isFinite(s.angle) ? s.angle : secAngle;
				rawSeats.push({
					id: s.id,
					floorName: floor.name,
					sectionId: sec.id,
					sectionName: sec.name,
					row: s.row,
					number: s.number,
					price: s.price,
					status: s.status,
					x: s.x * coordScale,
					y: s.y * coordScale,
					angleDeg: seatAngle
				});
			}
		}
	} else {
		rawSeats.push(...buildFallbackSeats(floor));
	}

	if (rawSeats.length === 0) return null;

	const seatRadius = hasCoords ? estimateSeatRadius(rawSeats) : 12;
	const seatWidth = seatRadius * 2.15;
	const seatHeight = seatRadius * 2.02;
	const secPad = seatRadius * 1.6;

	const grouped = new Map<number, RawWorldSeat[]>();
	for (const seat of rawSeats) {
		const list = grouped.get(seat.sectionId);
		if (list) list.push(seat);
		else grouped.set(seat.sectionId, [seat]);
	}

	// 1차 패스: 각 섹션 폴리곤 · 전체 바운드 계산 후 무대 위치 확정
	const drafts: SectionDraft[] = [];
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;

	for (const [sectionId, secRawSeats] of grouped.entries()) {
		const secDto = sectionDtoMap.get(sectionId);
		const secAngleDeg =
			typeof secDto?.angle === 'number' && Number.isFinite(secDto.angle) ? secDto.angle : 0;

		let sMinX = Infinity;
		let sMinY = Infinity;
		let sMaxX = -Infinity;
		let sMaxY = -Infinity;
		let availableCount = 0;

		for (const s of secRawSeats) {
			if (s.x - seatRadius < sMinX) sMinX = s.x - seatRadius;
			if (s.y - seatRadius < sMinY) sMinY = s.y - seatRadius;
			if (s.x + seatRadius > sMaxX) sMaxX = s.x + seatRadius;
			if (s.y + seatRadius > sMaxY) sMaxY = s.y + seatRadius;
			if (s.status === 'AVAILABLE') availableCount += 1;
		}

		const apiPolygon = hasCoords ? parseShapePolygon(secDto?.shape, coordScale) : null;
		const polygon =
			apiPolygon ??
			buildFallbackPolygon(
				secRawSeats,
				sMinX - secPad,
				sMinY - secPad,
				sMaxX + secPad,
				sMaxY + secPad,
				secPad * 1.1
			);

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

		if (polyMinX < minX) minX = polyMinX;
		if (polyMinY < minY) minY = polyMinY;
		if (polyMaxX > maxX) maxX = polyMaxX;
		if (polyMaxY > maxY) maxY = polyMaxY;

		drafts.push({
			sectionId,
			name: secDto?.name || secRawSeats[0].sectionName,
			angleDeg: secAngleDeg,
			rawSeats: secRawSeats,
			polygon,
			polyMinX,
			polyMinY,
			polyMaxX,
			polyMaxY,
			centerX: (polyMinX + polyMaxX) * 0.5,
			centerY: (polyMinY + polyMaxY) * 0.5,
			availableCount
		});
	}

	const rawWidth = Math.max(seatRadius * 12, maxX - minX);
	const rawHeight = Math.max(seatRadius * 12, maxY - minY);
	const stageWidth = Math.min(rawWidth * 0.65, Math.max(seatRadius * 16, rawWidth * 0.45));
	const stageHeight = Math.max(seatRadius * 3.5, Math.min(rawHeight * 0.085, rawWidth * 0.075));
	const stageGap = Math.max(seatRadius * 4.5, rawHeight * 0.055);
	const stageRect = {
		x: (minX + maxX) * 0.5 - stageWidth * 0.5,
		y: minY - stageGap - stageHeight,
		width: stageWidth,
		height: stageHeight
	};
	const stageCenterX = stageRect.x + stageRect.width * 0.5;
	const stageCenterY = stageRect.y + stageRect.height * 0.5;

	// 2차 패스: 확정된 무대 방향 + 좌석 열 기울기 + 섹션 기울기 종합해 회전각 · 바운드 계산
	const allSeats: WorldSeat[] = [];
	const sections: WorldSectionBox[] = [];
	const seatMargin = Math.max(seatWidth, seatHeight);

	for (const draft of drafts) {
		const { alignAngleRad, viewRotationRad, degSign } = resolveSectionOrientation(
			draft.rawSeats,
			draft.polygon,
			draft.angleDeg,
			draft.centerX,
			draft.centerY,
			stageCenterX,
			stageCenterY
		);

		const cosA = Math.cos(alignAngleRad);
		const sinA = Math.sin(alignAngleRad);
		const cosV = Math.cos(viewRotationRad);
		const sinV = Math.sin(viewRotationRad);

		const secSeats: WorldSeat[] = [];
		const seatById = new Map<number, WorldSeat>();
		let hasUniformSeatAngle = true;

		for (const s of draft.rawSeats) {
			const seatRadFromDto = normalizeAngle((s.angleDeg * degSign * Math.PI) / 180);
			const renderAngleRad = Math.abs(s.angleDeg) > 0.01 ? seatRadFromDto : alignAngleRad;

			if (axisAngleDiff(renderAngleRad, alignAngleRad) > 0.02) {
				hasUniformSeatAngle = false;
			}

			const localX = s.x * cosA + s.y * sinA;
			const localY = -s.x * sinA + s.y * cosA;
			const label = `${s.row}-${s.number}`;

			const ws: WorldSeat = {
				id: s.id,
				floorName: s.floorName,
				sectionId: s.sectionId,
				sectionName: s.sectionName,
				row: s.row,
				number: s.number,
				label,
				labelLen: label.length,
				price: s.price,
				status: s.status,
				x: s.x,
				y: s.y,
				localX,
				localY,
				renderAngleRad
			};
			secSeats.push(ws);
			seatById.set(ws.id, ws);
			allSeats.push(ws);
		}

		let rMinX = Infinity;
		let rMinY = Infinity;
		let rMaxX = -Infinity;
		let rMaxY = -Infinity;

		for (const p of draft.polygon) {
			const vx = cosV * p.x - sinV * p.y;
			const vy = sinV * p.x + cosV * p.y;
			if (vx < rMinX) rMinX = vx;
			if (vy < rMinY) rMinY = vy;
			if (vx > rMaxX) rMaxX = vx;
			if (vy > rMaxY) rMaxY = vy;
		}
		for (const s of secSeats) {
			const vx = cosV * s.x - sinV * s.y;
			const vy = sinV * s.x + cosV * s.y;
			if (vx - seatMargin < rMinX) rMinX = vx - seatMargin;
			if (vy - seatMargin < rMinY) rMinY = vy - seatMargin;
			if (vx + seatMargin > rMaxX) rMaxX = vx + seatMargin;
			if (vy + seatMargin > rMaxY) rMaxY = vy + seatMargin;
		}

		sections.push({
			id: draft.sectionId,
			name: draft.name,
			angleDeg: draft.angleDeg,
			alignAngleRad,
			viewRotationRad,
			hasUniformSeatAngle,
			minX: draft.polyMinX,
			minY: draft.polyMinY,
			maxX: draft.polyMaxX,
			maxY: draft.polyMaxY,
			width: Math.max(1, draft.polyMaxX - draft.polyMinX),
			height: Math.max(1, draft.polyMaxY - draft.polyMinY),
			centerX: draft.centerX,
			centerY: draft.centerY,
			rotBounds: {
				minX: rMinX,
				minY: rMinY,
				maxX: rMaxX,
				maxY: rMaxY,
				width: Math.max(1, rMaxX - rMinX),
				height: Math.max(1, rMaxY - rMinY),
				centerX: (rMinX + rMaxX) * 0.5,
				centerY: (rMinY + rMaxY) * 0.5
			},
			polygon: draft.polygon,
			seats: secSeats,
			seatById,
			spatialGrid: buildSpatialSeatGrid(
				secSeats,
				draft.polyMinX - seatMargin,
				draft.polyMinY - seatMargin,
				draft.polyMaxX + seatMargin,
				draft.polyMaxY + seatMargin,
				Math.max(seatWidth * 2.5, 16)
			),
			rowAnchors: buildRowAnchors(secSeats, viewRotationRad, seatWidth * 1.05),
			totalCount: secSeats.length,
			availableCount: draft.availableCount
		});
	}

	const sceneMinX = Math.min(minX, stageRect.x);
	const sceneMinY = stageRect.y;
	const sceneMaxX = Math.max(maxX, stageRect.x + stageRect.width);
	const sceneMaxY = maxY;

	return {
		floorId: floor.id,
		floorName: floor.name,
		seats: allSeats,
		sections,
		seatRadius,
		seatWidth,
		seatHeight,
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

export function computeFitCamera(
	scene: WorldFloorScene,
	viewWidth: number,
	viewHeight: number,
	padding = 36
): CanvasCamera {
	if (viewWidth <= 0 || viewHeight <= 0) {
		return { scale: 1, tx: 0, ty: 0, rotation: 0 };
	}
	const availW = Math.max(40, viewWidth - padding * 2);
	const availH = Math.max(40, viewHeight - padding * 2);
	const scale = Math.min(availW / scene.bounds.width, availH / scene.bounds.height);
	const clampedScale = Math.max(0.05, Math.min(24, scale));
	const cx = scene.bounds.minX + scene.bounds.width * 0.5;
	const cy = scene.bounds.minY + scene.bounds.height * 0.5;
	return {
		scale: clampedScale,
		tx: viewWidth * 0.5 - cx * clampedScale,
		ty: viewHeight * 0.5 - cy * clampedScale,
		rotation: 0
	};
}

/**
 * 섹션을 좌석 열이 수평이고 무대가 위쪽을 향하도록 회전시켜 뷰포트 중앙에 피팅
 */
export function computeSectionFitCamera(
	section: WorldSectionBox,
	viewWidth: number,
	viewHeight: number,
	padding = 56
): CanvasCamera {
	if (viewWidth <= 0 || viewHeight <= 0) {
		return { scale: 1, tx: 0, ty: 0, rotation: 0 };
	}
	const availW = Math.max(40, viewWidth - padding * 2);
	const availH = Math.max(40, viewHeight - padding * 2);
	const rb = section.rotBounds;
	const scale = Math.min(availW / rb.width, availH / rb.height);
	const clampedScale = Math.max(0.1, Math.min(30, scale));

	return {
		scale: clampedScale,
		tx: viewWidth * 0.5 - rb.centerX * clampedScale,
		ty: viewHeight * 0.5 - rb.centerY * clampedScale,
		rotation: section.viewRotationRad
	};
}

export function computeSectionZoomLimits(
	section: WorldSectionBox,
	seatWidth: number,
	viewWidth: number,
	viewHeight: number
): SectionZoomLimits {
	const fitScale = computeSectionFitCamera(section, viewWidth, viewHeight).scale;
	const minScale = Math.max(0.1, fitScale * 0.8);
	const maxScale = Math.max(fitScale * 5, 48 / Math.max(2, seatWidth));
	return { fitScale, minScale, maxScale };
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

export function hitTestSection(
	scene: WorldFloorScene,
	camera: CanvasCamera,
	screenX: number,
	screenY: number
): WorldSectionBox | null {
	const { x: wx, y: wy } = screenToWorld(camera, screenX, screenY);

	for (let i = scene.sections.length - 1; i >= 0; i--) {
		const sec = scene.sections[i];
		if (wx < sec.minX || wx > sec.maxX || wy < sec.minY || wy > sec.maxY) continue;
		if (pointInPolygon(wx, wy, sec.polygon)) {
			return sec;
		}
	}
	return null;
}

export function hitTestSectionSeat(
	section: WorldSectionBox,
	seatWidth: number,
	camera: CanvasCamera,
	screenX: number,
	screenY: number,
	isTouch = false
): WorldSeat | null {
	const { x: wx, y: wy } = screenToWorld(camera, screenX, screenY);
	const baseR = seatWidth * 0.62;
	const minTouchWorldR = isTouch ? Math.min(seatWidth * 1.15, 18 / camera.scale) : baseR;
	const hitR = Math.max(baseR, minTouchWorldR);
	const hitR2 = hitR * hitR;

	let best: WorldSeat | null = null;
	let bestDist2 = hitR2;

	const grid = section.spatialGrid;
	const c0 = Math.max(0, Math.floor((wx - hitR - grid.minX) / grid.cellSize));
	const c1 = Math.min(grid.cols - 1, Math.floor((wx + hitR - grid.minX) / grid.cellSize));
	const r0 = Math.max(0, Math.floor((wy - hitR - grid.minY) / grid.cellSize));
	const r1 = Math.min(grid.rows - 1, Math.floor((wy + hitR - grid.minY) / grid.cellSize));

	for (let r = r0; r <= r1; r++) {
		const rowOffset = r * grid.cols;
		for (let c = c0; c <= c1; c++) {
			const bucket = grid.cells.get(rowOffset + c);
			if (!bucket) continue;
			for (let i = 0; i < bucket.length; i++) {
				const seat = bucket[i];
				const dx = wx - seat.x;
				const dy = wy - seat.y;
				const d2 = dx * dx + dy * dy;
				if (d2 <= bestDist2) {
					bestDist2 = d2;
					best = seat;
				}
			}
		}
	}

	return best;
}