import {
    computeFitCamera,
    computeSectionFitCamera,
    computeSectionZoomLimits,
    hitTestSection,
    hitTestSectionSeat,
    normalizeAngle,
    screenToWorld,
    worldToScreen,
    type CanvasCamera,
    type SectionZoomLimits,
    type WorldFloorScene,
    type WorldPoint,
    type WorldSeat,
    type WorldSectionBox
} from './seatCanvasLayout';
import type { SelectedSeatItem } from './types';

export type SeatCanvasMode = 'overview' | 'section';

export interface SeatCanvasUiState {
    mode: SeatCanvasMode;
    /** 현재 화면 중심 기준 무대 방향 (도, 0° = 위쪽) */
    stageDirectionDeg: number;
    focusedSection: {
        id: number;
        name: string;
        availableCount: number;
        totalCount: number;
    } | null;
    hoveredSeat: {
        id: number;
        sectionName: string;
        row: string | number;
        number: number | string;
        price: number;
        status: string;
        screenX: number;
        screenY: number;
    } | null;
}

interface CameraTransition {
    fromScale: number;
    toScale: number;
    fromRot: number;
    toRot: number;
    anchorWorld: WorldPoint;
    fromAnchorScreen: WorldPoint;
    toAnchorScreen: WorldPoint;
    toCamera: CanvasCamera;
    startTime: number;
    duration: number;
    targetMode: SeatCanvasMode;
    section: WorldSectionBox;
}

interface ThemeColors {
    bg: string;
    surface: string;
    surface2: string;
    white: string;
    white2: string;
    muted: string;
}

interface SeatCanvasEngineCallbacks {
    onToggleSeat: (seat: SelectedSeatItem) => void;
    onStateChange: (state: SeatCanvasUiState) => void;
}

interface VisibleSeatBuckets {
    available: WorldSeat[];
    unavailable: WorldSeat[];
    selected: WorldSeat[];
}

interface SectionRenderCache {
    polygonPath: Path2D | null;
    availablePath: Path2D | null;
    unavailablePath: Path2D | null;
    hasBakedRotatedPaths: boolean;
}

const CAN_USE_PATH2D = typeof Path2D !== 'undefined';
const CAN_ADD_PATH_MATRIX =
    CAN_USE_PATH2D &&
    typeof DOMMatrix !== 'undefined' &&
    typeof Path2D.prototype.addPath === 'function';

const DRAG_THRESHOLD_PX = 6;
const TRANSITION_MS = 340;

const SEAT_COLOR_UNAVAILABLE = '#52525b';
const SEAT_COLOR_AVAILABLE = '#ffffff';
const SEAT_COLOR_SELECTED = '#4ade80';
const SEAT_COLOR_SELECTED_RING = 'rgba(74, 222, 128, 0.45)';
const SEAT_TEXT_DARK = '#0b0b0c';
const SEAT_TEXT_UNAVAILABLE = 'rgba(255, 255, 255, 0.34)';

function easeCubicOut(t: number): number {
    const inv = 1 - t;
    return 1 - inv * inv * inv;
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

export class SeatCanvasEngine {
    private canvas: HTMLCanvasElement | null = null;
    private ctx: CanvasRenderingContext2D | null = null;
    private ro: ResizeObserver | null = null;

    private viewW = 0;
    private viewH = 0;
    private dpr = 1;
    private canvasLeft = 0;
    private canvasTop = 0;

    private scene: WorldFloorScene | null = null;
    private selectedSeatIds: ReadonlySet<number> = new Set();
    private sectionCacheMap = new Map<number, SectionRenderCache>();
    private cachedZoomKey = '';
    private cachedZoomLimits: SectionZoomLimits | null = null;

    // 프레임당 배열 할당 제거용 재사용 버킷
    private readonly visAvailable: WorldSeat[] = [];
    private readonly visUnavailable: WorldSeat[] = [];
    private readonly visSelected: WorldSeat[] = [];
    private readonly labelLenBuckets = new Map<number, WorldSeat[]>();

    // 포인터 호버 히트테스트 RAF 코얼레싱
    private hoverRafId: number | null = null;
    private pendingHoverX = 0;
    private pendingHoverY = 0;

    private mode: SeatCanvasMode = 'overview';
    private focusedSection: WorldSectionBox | null = null;
    private hoveredSectionId: number | null = null;
    private hoveredSeat: WorldSeat | null = null;
    private hoverScreenX = 0;
    private hoverScreenY = 0;
    private lastEmittedStageDeg = 0;

    private camera: CanvasCamera = { scale: 1, tx: 0, ty: 0, rotation: 0 };
    private transition: CameraTransition | null = null;

    private rafId: number | null = null;
    private dirty = false;

    // Pointer / Gesture 상태
    private pointers = new Map<number, { x: number; y: number }>();
    private dragStartX = 0;
    private dragStartY = 0;
    private dragStartCam: CanvasCamera = { scale: 1, tx: 0, ty: 0, rotation: 0 };
    private hasDragged = false;
    private pinchStartDist = 0;
    private pinchStartMidX = 0;
    private pinchStartMidY = 0;
    private pinchStartCam: CanvasCamera = { scale: 1, tx: 0, ty: 0, rotation: 0 };

    private theme: ThemeColors = {
        bg: '#0b0b0c',
        surface: '#161618',
        surface2: '#242428',
        white: '#ffffff',
        white2: '#d4d4d8',
        muted: '#8b8b93'
    };

    private callbacks: SeatCanvasEngineCallbacks;

    constructor(callbacks: SeatCanvasEngineCallbacks) {
        this.callbacks = callbacks;
    }

    mount(canvas: HTMLCanvasElement): void {
        this.destroy();
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.readThemeTokens(canvas);
        this.resizeToContainer();

        this.ro = new ResizeObserver(() => {
            this.resizeToContainer();
        });
        this.ro.observe(canvas);

        canvas.addEventListener('pointerdown', this.handlePointerDown);
        canvas.addEventListener('pointermove', this.handlePointerMove);
        canvas.addEventListener('pointerup', this.handlePointerUp);
        canvas.addEventListener('pointercancel', this.handlePointerUp);
        canvas.addEventListener('pointerleave', this.handlePointerLeave);
        canvas.addEventListener('wheel', this.handleWheel, { passive: false });

        this.requestDraw();
    }

    destroy(): void {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        if (this.hoverRafId !== null) {
            cancelAnimationFrame(this.hoverRafId);
            this.hoverRafId = null;
        }
        this.ro?.disconnect();
        this.ro = null;

        if (this.canvas) {
            this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
            this.canvas.removeEventListener('pointermove', this.handlePointerMove);
            this.canvas.removeEventListener('pointerup', this.handlePointerUp);
            this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
            this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
            this.canvas.removeEventListener('wheel', this.handleWheel);
        }
        this.canvas = null;
        this.ctx = null;
        this.pointers.clear();
        this.sectionCacheMap.clear();
        this.cachedZoomKey = '';
        this.cachedZoomLimits = null;
        this.transition = null;
    }

    clearImmediate(): void {
        this.transition = null;
        this.scene = null;
        this.mode = 'overview';
        this.focusedSection = null;
        this.hoveredSectionId = null;
        this.hoveredSeat = null;
        this.pointers.clear();

        if (this.ctx && this.viewW > 0 && this.viewH > 0) {
            this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            this.ctx.fillStyle = this.theme.bg;
            this.ctx.fillRect(0, 0, this.viewW, this.viewH);
        }
        this.emitState();
    }

    setFloorScene(scene: WorldFloorScene | null, options: { preserveView: boolean }): void {
        const prevFocusedId = options.preserveView ? (this.focusedSection?.id ?? null) : null;
        this.scene = scene;
        this.hoveredSectionId = null;
        this.hoveredSeat = null;
        this.sectionCacheMap.clear();
        this.cachedZoomKey = '';
        this.cachedZoomLimits = null;

        if (!scene) {
            this.clearImmediate();
            return;
        }

        if (CAN_USE_PATH2D) {
            this.buildSectionPathCaches(scene);
        }

        if (prevFocusedId !== null) {
            const matched = scene.sections.find((s) => s.id === prevFocusedId) ?? null;
            if (matched) {
                this.focusedSection = matched;
                this.mode = 'section';
                this.clampCameraToSection(matched);
                this.emitState();
                this.requestDraw();
                return;
            }
        }

        this.transition = null;
        this.mode = 'overview';
        this.focusedSection = null;
        if (this.viewW > 0 && this.viewH > 0) {
            this.camera = computeFitCamera(scene, this.viewW, this.viewH);
        }
        this.emitState();
        this.requestDraw();
    }

    setSelectedSeatIds(ids: ReadonlySet<number>): void {
        this.selectedSeatIds = ids;
        this.requestDraw();
    }

    returnToOverview(): void {
        if (!this.scene || !this.focusedSection || this.mode === 'overview') return;
        const targetCam = computeFitCamera(this.scene, this.viewW, this.viewH);
        this.hoveredSeat = null;
        this.pointers.clear();

        this.startTransition(targetCam, 'overview', this.focusedSection);
        this.mode = 'overview';
        this.emitState();
        this.requestDraw();
    }

    private enterSection(section: WorldSectionBox): void {
        if (!this.scene) return;
        const targetCam = computeSectionFitCamera(section, this.viewW, this.viewH);
        this.focusedSection = section;
        this.hoveredSectionId = null;
        this.hoveredSeat = null;
        this.mode = 'section';

        this.startTransition(targetCam, 'section', section);
        this.emitState();
        this.requestDraw();
    }

    private startTransition(
        toCamera: CanvasCamera,
        targetMode: SeatCanvasMode,
        section: WorldSectionBox
    ): void {
        // 섹션 진입 시 목표 섹션 중심을, 복귀 시 현재 보고 있는 중심을 회전·줌 피벗으로 고정
        const anchorWorld =
            targetMode === 'section'
                ? screenToWorld(toCamera, this.viewW * 0.5, this.viewH * 0.5)
                : screenToWorld(this.camera, this.viewW * 0.5, this.viewH * 0.5);

        const fromAnchorScreen = worldToScreen(this.camera, anchorWorld.x, anchorWorld.y);
        const toAnchorScreen = worldToScreen(toCamera, anchorWorld.x, anchorWorld.y);
        const rotDelta = normalizeAngle(toCamera.rotation - this.camera.rotation);

        this.transition = {
            fromScale: Math.max(1e-4, this.camera.scale),
            toScale: Math.max(1e-4, toCamera.scale),
            fromRot: this.camera.rotation,
            toRot: this.camera.rotation + rotDelta,
            anchorWorld,
            fromAnchorScreen,
            toAnchorScreen,
            toCamera,
            startTime: performance.now(),
            duration: TRANSITION_MS,
            targetMode,
            section
        };
    }
    private readThemeTokens(el: HTMLElement): void {
        const style = getComputedStyle(el);
        const pick = (varName: string, fallback: string) =>
            style.getPropertyValue(varName).trim() || fallback;
        this.theme = {
            bg: pick('--bg', this.theme.bg),
            surface: pick('--surface', this.theme.surface),
            surface2: pick('--surface-2', this.theme.surface2),
            white: pick('--white', this.theme.white),
            white2: pick('--white-2', this.theme.white2),
            muted: pick('--muted', this.theme.muted)
        };
    }

    private buildRoundedPolygonPath2D(poly: readonly WorldPoint[], radius: number): Path2D | null {
        if (!CAN_USE_PATH2D || poly.length < 3) return null;
        const p = new Path2D();
        const len = poly.length;
        for (let i = 0; i < len; i++) {
            const prev = poly[(i - 1 + len) % len];
            const curr = poly[i];
            const next = poly[(i + 1) % len];

            const v1x = prev.x - curr.x;
            const v1y = prev.y - curr.y;
            const d1 = Math.hypot(v1x, v1y) || 1;

            const v2x = next.x - curr.x;
            const v2y = next.y - curr.y;
            const d2 = Math.hypot(v2x, v2y) || 1;

            const cut = Math.min(radius, d1 * 0.2, d2 * 0.2);
            const ax = curr.x + (v1x / d1) * cut;
            const ay = curr.y + (v1y / d1) * cut;
            const bx = curr.x + (v2x / d2) * cut;
            const by = curr.y + (v2y / d2) * cut;

            if (i === 0) p.moveTo(ax, ay);
            else p.lineTo(ax, ay);

            p.quadraticCurveTo(curr.x, curr.y, bx, by);
        }
        p.closePath();
        return p;
    }

    private buildSectionPathCaches(scene: WorldFloorScene): void {
        const seatW = scene.seatWidth;
        const seatH = scene.seatHeight;
        const halfW = seatW * 0.5;
        const halfH = seatH * 0.5;
        const seatCornerR = Math.min(seatW, seatH) * 0.26;

        let unitSeatPath: Path2D | null = null;
        if (CAN_ADD_PATH_MATRIX) {
            unitSeatPath = new Path2D();
            unitSeatPath.roundRect(-halfW, -halfH, seatW, seatH, seatCornerR);
        }

        for (const sec of scene.sections) {
            const cornerR = Math.max(
                scene.seatRadius * 1.1,
                Math.min(Math.min(sec.width, sec.height) * 0.065, scene.seatRadius * 4.2)
            );
            const polygonPath = this.buildRoundedPolygonPath2D(sec.polygon, cornerR);

            let availablePath: Path2D | null = null;
            let unavailablePath: Path2D | null = null;
            let hasBakedRotatedPaths = false;

            if (sec.hasUniformSeatAngle) {
                const av = new Path2D();
                const un = new Path2D();
                let hasAv = false;
                let hasUn = false;
                for (let i = 0; i < sec.seats.length; i++) {
                    const s = sec.seats[i];
                    if (s.status === 'AVAILABLE') {
                        av.roundRect(s.localX - halfW, s.localY - halfH, seatW, seatH, seatCornerR);
                        hasAv = true;
                    } else {
                        un.roundRect(s.localX - halfW, s.localY - halfH, seatW, seatH, seatCornerR);
                        hasUn = true;
                    }
                }
                availablePath = hasAv ? av : null;
                unavailablePath = hasUn ? un : null;
            } else if (unitSeatPath && CAN_ADD_PATH_MATRIX) {
                const av = new Path2D();
                const un = new Path2D();
                const mat = new DOMMatrix();
                let hasAv = false;
                let hasUn = false;
                for (let i = 0; i < sec.seats.length; i++) {
                    const s = sec.seats[i];
                    const cos = Math.cos(s.renderAngleRad);
                    const sin = Math.sin(s.renderAngleRad);
                    mat.a = cos;
                    mat.b = sin;
                    mat.c = -sin;
                    mat.d = cos;
                    mat.e = s.x;
                    mat.f = s.y;
                    if (s.status === 'AVAILABLE') {
                        av.addPath(unitSeatPath, mat);
                        hasAv = true;
                    } else {
                        un.addPath(unitSeatPath, mat);
                        hasUn = true;
                    }
                }
                availablePath = hasAv ? av : null;
                unavailablePath = hasUn ? un : null;
                hasBakedRotatedPaths = true;
            }

            this.sectionCacheMap.set(sec.id, {
                polygonPath,
                availablePath,
                unavailablePath,
                hasBakedRotatedPaths
            });
        }
    }

    private getZoomLimits(section: WorldSectionBox, seatWidth: number): SectionZoomLimits {
        const key = `${section.id}:${this.viewW}x${this.viewH}`;
        if (this.cachedZoomLimits && this.cachedZoomKey === key) {
            return this.cachedZoomLimits;
        }
        const limits = computeSectionZoomLimits(section, seatWidth, this.viewW, this.viewH);
        this.cachedZoomKey = key;
        this.cachedZoomLimits = limits;
        return limits;
    }

    private syncCanvasRect(): void {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        this.canvasLeft = rect.left;
        this.canvasTop = rect.top;
    }

    private resizeToContainer(): void {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        this.canvasLeft = rect.left;
        this.canvasTop = rect.top;
        const nextW = Math.max(1, Math.round(rect.width));
        const nextH = Math.max(1, Math.round(rect.height));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2.5);

        if (nextW === this.viewW && nextH === this.viewH && nextDpr === this.dpr) return;

        this.viewW = nextW;
        this.viewH = nextH;
        this.dpr = nextDpr;
        this.cachedZoomKey = '';
        this.cachedZoomLimits = null;

        this.canvas.width = Math.round(nextW * nextDpr);
        this.canvas.height = Math.round(nextH * nextDpr);

        if (this.scene) {
            if (this.mode === 'section' && this.focusedSection) {
                this.camera = computeSectionFitCamera(this.focusedSection, this.viewW, this.viewH);
            } else {
                this.camera = computeFitCamera(this.scene, this.viewW, this.viewH);
            }
        }
        this.emitState();
        this.requestDraw();
    }

    private requestDraw(): void {
        this.dirty = true;
        if (this.rafId !== null) return;
        this.rafId = requestAnimationFrame(this.frame);
    }

    private computeStageDirectionDeg(): number {
        if (!this.scene || this.viewW <= 0 || this.viewH <= 0) return 0;
        const { x, y, width, height } = this.scene.stageRect;
        const stageScreen = worldToScreen(this.camera, x + width * 0.5, y + height * 0.5);
        const dx = stageScreen.x - this.viewW * 0.5;
        const dy = stageScreen.y - this.viewH * 0.5;
        if (Math.hypot(dx, dy) < 1) {
            return (this.camera.rotation * 180) / Math.PI;
        }
        return (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    }

    private syncStageDirectionIfNeeded(): void {
        if (this.mode !== 'section') return;
        const deg = this.computeStageDirectionDeg();
        if (Math.abs(deg - this.lastEmittedStageDeg) >= 0.4) {
            this.emitState();
        }
    }

    private frame = (now: number): void => {
        this.rafId = null;

        let transitionProgress = 1;
        let activeTransition = this.transition;

        if (activeTransition) {
            const rawT = Math.min(1, (now - activeTransition.startTime) / activeTransition.duration);
            const eased = easeCubicOut(rawT);
            transitionProgress = eased;

            // 지수(로그) 보간으로 체감 줌 속도를 일정하게 유지
            const curScale =
                activeTransition.fromScale *
                Math.pow(activeTransition.toScale / activeTransition.fromScale, eased);
            const curRot = lerp(activeTransition.fromRot, activeTransition.toRot, eased);

            // 피벗(섹션 중심)이 화면상에서 일직선으로 중앙(또는 원위치)까지 이동
            const sx = lerp(activeTransition.fromAnchorScreen.x, activeTransition.toAnchorScreen.x, eased);
            const sy = lerp(activeTransition.fromAnchorScreen.y, activeTransition.toAnchorScreen.y, eased);

            const cosR = Math.cos(curRot);
            const sinR = Math.sin(curRot);
            const ax = activeTransition.anchorWorld.x;
            const ay = activeTransition.anchorWorld.y;
            const rax = cosR * ax - sinR * ay;
            const ray = sinR * ax + cosR * ay;

            this.camera = {
                scale: curScale,
                rotation: curRot,
                tx: sx - rax * curScale,
                ty: sy - ray * curScale
            };

            if (rawT >= 1) {
                this.camera = { ...activeTransition.toCamera };
                if (activeTransition.targetMode === 'overview') {
                    this.focusedSection = null;
                    this.emitState();
                }
                this.transition = null;
                activeTransition = null;
            }
            this.syncStageDirectionIfNeeded();
        }

        if (this.dirty || activeTransition) {
            this.dirty = false;
            this.render(activeTransition, transitionProgress);
        }

        if (this.transition) {
            this.rafId = requestAnimationFrame(this.frame);
        }
    };

    private render(activeTransition: CameraTransition | null, progress: number): void {
        const ctx = this.ctx;
        if (!ctx || this.viewW <= 0 || this.viewH <= 0) return;

        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.fillStyle = this.theme.bg;
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        if (!this.scene) return;

        let overviewAlpha = 1;
        let seatAlpha = 0;
        let renderSection: WorldSectionBox | null = null;

        if (activeTransition) {
            renderSection = activeTransition.section;
            if (activeTransition.targetMode === 'section') {
                overviewAlpha = 1 - progress * 0.9;
                seatAlpha = progress;
            } else {
                overviewAlpha = 0.1 + progress * 0.9;
                seatAlpha = 1 - progress;
            }
        } else if (this.mode === 'section' && this.focusedSection) {
            overviewAlpha = 0.1;
            seatAlpha = 1;
            renderSection = this.focusedSection;
        }

        // 1. 월드 공간 도형 렌더링 (무대, 섹션 폴리곤, 회전된 좌석 사각형)
        ctx.save();
        ctx.translate(this.camera.tx, this.camera.ty);
        ctx.scale(this.camera.scale, this.camera.scale);
        ctx.rotate(this.camera.rotation);

        this.drawStage(ctx, this.scene, Math.max(0.28, overviewAlpha));
        this.drawSectionsOverview(ctx, this.scene, overviewAlpha, renderSection?.id ?? null);

        let visibleBuckets: VisibleSeatBuckets | null = null;
        if (renderSection && seatAlpha > 0.01) {
            visibleBuckets = this.drawSectionSeatShapes(ctx, this.scene, renderSection, seatAlpha);
        }

        ctx.restore();

        // 2. 화면 좌표계 텍스트 렌더링 (좌석 각도 · 카메라 회전과 무관하게 항상 수평 유지)
        if (renderSection && visibleBuckets && seatAlpha > 0.01) {
            this.drawSectionSeatLabelsScreenSpace(
                ctx,
                this.scene,
                renderSection,
                visibleBuckets,
                seatAlpha
            );
        }
    }

    /** 무대: 배경색 없이 border만 표시 + 텍스트 수평 유지 */
    private drawStage(ctx: CanvasRenderingContext2D, scene: WorldFloorScene, alpha: number): void {
        const { x, y, width, height } = scene.stageRect;
        const r = Math.min(height * 0.32, 14 / this.camera.scale);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.roundRect(x, y, width, height, r);
        ctx.lineWidth = 1.4 / this.camera.scale;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.stroke();

        const fontSize = Math.max(
            10 / this.camera.scale,
            Math.min(height * 0.42, 18 / this.camera.scale)
        );
        ctx.translate(x + width * 0.5, y + height * 0.5);
        ctx.rotate(-this.camera.rotation);
        ctx.fillStyle = this.theme.muted;
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('STAGE', 0, 0);
        ctx.restore();
    }

    private drawRoundedPolygonPath(
        ctx: CanvasRenderingContext2D,
        poly: readonly WorldPoint[],
        radius: number
    ): void {
        const len = poly.length;
        if (len < 3) return;

        ctx.beginPath();
        for (let i = 0; i < len; i++) {
            const prev = poly[(i - 1 + len) % len];
            const curr = poly[i];
            const next = poly[(i + 1) % len];

            const v1x = prev.x - curr.x;
            const v1y = prev.y - curr.y;
            const d1 = Math.hypot(v1x, v1y) || 1;

            const v2x = next.x - curr.x;
            const v2y = next.y - curr.y;
            const d2 = Math.hypot(v2x, v2y) || 1;

            const cut = Math.min(radius, d1 * 0.2, d2 * 0.2);
            const ax = curr.x + (v1x / d1) * cut;
            const ay = curr.y + (v1y / d1) * cut;
            const bx = curr.x + (v2x / d2) * cut;
            const by = curr.y + (v2y / d2) * cut;

            if (i === 0) ctx.moveTo(ax, ay);
            else ctx.lineTo(ax, ay);

            ctx.quadraticCurveTo(curr.x, curr.y, bx, by);
        }
        ctx.closePath();
    }

    private drawSectionsOverview(
        ctx: CanvasRenderingContext2D,
        scene: WorldFloorScene,
        overviewAlpha: number,
        focusedId: number | null
    ): void {
        const invScale = 1 / this.camera.scale;

        for (const sec of scene.sections) {
            const isFocused = sec.id === focusedId;
            const isHovered = this.mode === 'overview' && sec.id === this.hoveredSectionId;
            const isSoldOut = sec.availableCount === 0;

            const cached = this.sectionCacheMap.get(sec.id);
            ctx.save();
            ctx.globalAlpha =
                isFocused && this.mode === 'section' ? Math.max(0.56, overviewAlpha) : overviewAlpha;

            if (isSoldOut) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
            } else if (isHovered) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
            } else {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.095)';
            }

            if (cached?.polygonPath) {
                ctx.fill(cached.polygonPath);
            } else {
                const cornerR = Math.max(
                    scene.seatRadius * 1.1,
                    Math.min(Math.min(sec.width, sec.height) * 0.065, scene.seatRadius * 4.2)
                );
                this.drawRoundedPolygonPath(ctx, sec.polygon, cornerR);
                ctx.fill();
            }

            if (overviewAlpha > 0.2) {
                const boxScreenW = sec.width * this.camera.scale;
                const titlePx = Math.max(9.5, Math.min(13.5, boxScreenW * 0.13));
                const subPx = Math.max(8, titlePx - 2.2);

                ctx.save();
                ctx.translate(sec.centerX, sec.centerY);
                ctx.rotate(-this.camera.rotation);
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
                ctx.shadowBlur = 4;

                ctx.fillStyle = isSoldOut ? this.theme.muted : this.theme.white;
                ctx.font = `700 ${titlePx * invScale}px system-ui, -apple-system, sans-serif`;
                ctx.fillText(sec.name, 0, -subPx * 0.62 * invScale);

                ctx.fillStyle = isSoldOut ? 'rgba(139, 139, 147, 0.75)' : this.theme.white2;
                ctx.font = `500 ${subPx * invScale}px system-ui, -apple-system, sans-serif`;
                const subText = isSoldOut ? '매진' : `${sec.availableCount}석`;
                ctx.fillText(subText, 0, titlePx * 0.64 * invScale);

                ctx.restore();
            }

            ctx.restore();
        }
    }

    private getWorldViewportBounds(pad: number): {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
    } {
        const c0 = screenToWorld(this.camera, 0, 0);
        const c1 = screenToWorld(this.camera, this.viewW, 0);
        const c2 = screenToWorld(this.camera, this.viewW, this.viewH);
        const c3 = screenToWorld(this.camera, 0, this.viewH);

        return {
            minX: Math.min(c0.x, c1.x, c2.x, c3.x) - pad,
            maxX: Math.max(c0.x, c1.x, c2.x, c3.x) + pad,
            minY: Math.min(c0.y, c1.y, c2.y, c3.y) - pad,
            maxY: Math.max(c0.y, c1.y, c2.y, c3.y) + pad
        };
    }

    private drawSectionSeatShapes(
        ctx: CanvasRenderingContext2D,
        scene: WorldFloorScene,
        section: WorldSectionBox,
        alpha: number
    ): VisibleSeatBuckets {
        const { scale } = this.camera;
        const seatW = scene.seatWidth;
        const seatH = scene.seatHeight;
        const halfW = seatW * 0.5;
        const halfH = seatH * 0.5;
        const cornerR = Math.min(seatW, seatH) * 0.26;
        const screenSeatMin = Math.min(seatW, seatH) * scale;
        const needsSeatLabels = screenSeatMin >= 20;

        const available = this.visAvailable;
        const unavailable = this.visUnavailable;
        const selected = this.visSelected;
        available.length = 0;
        unavailable.length = 0;
        selected.length = 0;

        const cached = this.sectionCacheMap.get(section.id);
        const canUseBakedBase = Boolean(
            cached &&
                (section.hasUniformSeatAngle || cached.hasBakedRotatedPaths) &&
                (alpha >= 0.99 || this.selectedSeatIds.size === 0)
        );

        if (canUseBakedBase && !needsSeatLabels) {
            // 라벨을 그리지 않는 배율에서는 O(selected)로 선택 좌석만 추출하고 사전 베이킹 Path2D로 1회 드로잉
            if (this.selectedSeatIds.size > 0) {
                for (const id of this.selectedSeatIds) {
                    const seat = section.seatById.get(id);
                    if (seat && seat.status === 'AVAILABLE') {
                        selected.push(seat);
                    }
                }
            }
        } else {
            const vb = this.getWorldViewportBounds(Math.max(seatW, seatH) * 2.5);
            const grid = section.spatialGrid;
            if (section.seats.length > 360) {
                const c0 = Math.max(0, Math.floor((vb.minX - grid.minX) / grid.cellSize));
                const c1 = Math.min(grid.cols - 1, Math.floor((vb.maxX - grid.minX) / grid.cellSize));
                const r0 = Math.max(0, Math.floor((vb.minY - grid.minY) / grid.cellSize));
                const r1 = Math.min(grid.rows - 1, Math.floor((vb.maxY - grid.minY) / grid.cellSize));
                for (let r = r0; r <= r1; r++) {
                    const rowOffset = r * grid.cols;
                    for (let c = c0; c <= c1; c++) {
                        const bucket = grid.cells.get(rowOffset + c);
                        if (!bucket) continue;
                        for (let i = 0; i < bucket.length; i++) {
                            const seat = bucket[i];
                            if (
                                seat.x < vb.minX ||
                                seat.x > vb.maxX ||
                                seat.y < vb.minY ||
                                seat.y > vb.maxY
                            ) {
                                continue;
                            }
                            if (seat.status !== 'AVAILABLE') {
                                unavailable.push(seat);
                            } else if (this.selectedSeatIds.has(seat.id)) {
                                selected.push(seat);
                            } else {
                                available.push(seat);
                            }
                        }
                    }
                }
            } else {
                for (let i = 0; i < section.seats.length; i++) {
                    const seat = section.seats[i];
                    if (seat.x < vb.minX || seat.x > vb.maxX || seat.y < vb.minY || seat.y > vb.maxY) {
                        continue;
                    }
                    if (seat.status !== 'AVAILABLE') {
                        unavailable.push(seat);
                    } else if (this.selectedSeatIds.has(seat.id)) {
                        selected.push(seat);
                    } else {
                        available.push(seat);
                    }
                }
            }
        }

        ctx.save();
        ctx.globalAlpha = alpha;

        if (section.hasUniformSeatAngle) {
            ctx.save();
            ctx.rotate(section.alignAngleRad);

            if (canUseBakedBase && cached) {
                if (cached.unavailablePath) {
                    ctx.fillStyle = SEAT_COLOR_UNAVAILABLE;
                    ctx.fill(cached.unavailablePath);
                }
                if (cached.availablePath) {
                    ctx.fillStyle = SEAT_COLOR_AVAILABLE;
                    ctx.fill(cached.availablePath);
                }
            } else {
                // 선택 불가: 회색
                if (unavailable.length > 0) {
                    ctx.fillStyle = SEAT_COLOR_UNAVAILABLE;
                    ctx.beginPath();
                    for (const s of unavailable) {
                        ctx.roundRect(s.localX - halfW, s.localY - halfH, seatW, seatH, cornerR);
                    }
                    ctx.fill();
                }

                // 선택 가능: 흰색
                if (available.length > 0) {
                    ctx.fillStyle = SEAT_COLOR_AVAILABLE;
                    ctx.beginPath();
                    for (const s of available) {
                        ctx.roundRect(s.localX - halfW, s.localY - halfH, seatW, seatH, cornerR);
                    }
                    ctx.fill();
                }
            }

            // 선택한 좌석: 밝은 초록색
            if (selected.length > 0) {
                const selW = seatW * 1.1;
                const selH = seatH * 1.1;
                const selR = cornerR * 1.1;

                ctx.fillStyle = SEAT_COLOR_SELECTED;
                ctx.beginPath();
                for (const s of selected) {
                    ctx.roundRect(s.localX - selW * 0.5, s.localY - selH * 0.5, selW, selH, selR);
                }
                ctx.fill();

                const padRing = 2.4 / scale;
                const rW = selW + padRing * 2;
                const rH = selH + padRing * 2;
                ctx.strokeStyle = SEAT_COLOR_SELECTED_RING;
                ctx.lineWidth = 2 / scale;
                ctx.beginPath();
                for (const s of selected) {
                    ctx.roundRect(s.localX - rW * 0.5, s.localY - rH * 0.5, rW, rH, selR + padRing * 0.5);
                }
                ctx.stroke();
            }

            // 호버 강조
            if (this.hoveredSeat && this.hoveredSeat.status === 'AVAILABLE') {
                const hPad = 2 / scale;
                const hW = seatW + hPad * 2;
                const hH = seatH + hPad * 2;
                ctx.strokeStyle = SEAT_COLOR_SELECTED;
                ctx.lineWidth = 1.8 / scale;
                ctx.beginPath();
                ctx.roundRect(
                    this.hoveredSeat.localX - hW * 0.5,
                    this.hoveredSeat.localY - hH * 0.5,
                    hW,
                    hH,
                    cornerR + hPad * 0.5
                );
                ctx.stroke();
            }

            ctx.restore();
        } else {
            if (canUseBakedBase && cached?.hasBakedRotatedPaths) {
                if (cached.unavailablePath) {
                    ctx.fillStyle = SEAT_COLOR_UNAVAILABLE;
                    ctx.fill(cached.unavailablePath);
                }
                if (cached.availablePath) {
                    ctx.fillStyle = SEAT_COLOR_AVAILABLE;
                    ctx.fill(cached.availablePath);
                }
            } else {
                this.drawRotatedSeatBatch(ctx, unavailable, SEAT_COLOR_UNAVAILABLE, seatW, seatH, cornerR);
                this.drawRotatedSeatBatch(ctx, available, SEAT_COLOR_AVAILABLE, seatW, seatH, cornerR);
            }

            if (selected.length > 0) {
                const selW = seatW * 1.1;
                const selH = seatH * 1.1;
                const selR = cornerR * 1.1;
                const padRing = 2.4 / scale;
                for (const s of selected) {
                    ctx.save();
                    ctx.translate(s.x, s.y);
                    ctx.rotate(s.renderAngleRad);
                    ctx.fillStyle = SEAT_COLOR_SELECTED;
                    ctx.beginPath();
                    ctx.roundRect(-selW * 0.5, -selH * 0.5, selW, selH, selR);
                    ctx.fill();

                    ctx.strokeStyle = SEAT_COLOR_SELECTED_RING;
                    ctx.lineWidth = 2 / scale;
                    ctx.beginPath();
                    ctx.roundRect(
                        -(selW * 0.5 + padRing),
                        -(selH * 0.5 + padRing),
                        selW + padRing * 2,
                        selH + padRing * 2,
                        selR + padRing * 0.5
                    );
                    ctx.stroke();
                    ctx.restore();
                }
            }

            if (this.hoveredSeat && this.hoveredSeat.status === 'AVAILABLE') {
                const hPad = 2 / scale;
                ctx.save();
                ctx.translate(this.hoveredSeat.x, this.hoveredSeat.y);
                ctx.rotate(this.hoveredSeat.renderAngleRad);
                ctx.strokeStyle = SEAT_COLOR_SELECTED;
                ctx.lineWidth = 1.8 / scale;
                ctx.beginPath();
                ctx.roundRect(
                    -(halfW + hPad),
                    -(halfH + hPad),
                    seatW + hPad * 2,
                    seatH + hPad * 2,
                    cornerR + hPad * 0.5
                );
                ctx.stroke();
                ctx.restore();
            }
        }

        ctx.restore();
        return { available, unavailable, selected };
    }

    private drawRotatedSeatBatch(
        ctx: CanvasRenderingContext2D,
        seats: readonly WorldSeat[],
        fillStyle: string,
        seatW: number,
        seatH: number,
        cornerR: number
    ): void {
        if (seats.length === 0) return;
        const halfW = seatW * 0.5;
        const halfH = seatH * 0.5;
        ctx.fillStyle = fillStyle;
        for (const s of seats) {
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(s.renderAngleRad);
            ctx.beginPath();
            ctx.roundRect(-halfW, -halfH, seatW, seatH, cornerR);
            ctx.fill();
            ctx.restore();
        }
    }

    /**
     * 화면 좌표계에서 직접 텍스트를 그려 좌석/카메라 각도와 무관하게 항상 수평 유지
     */
    private drawSectionSeatLabelsScreenSpace(
        ctx: CanvasRenderingContext2D,
        scene: WorldFloorScene,
        section: WorldSectionBox,
        buckets: VisibleSeatBuckets,
        alpha: number
    ): void {
        const { scale, tx, ty, rotation } = this.camera;
        const screenSeatMin = Math.min(scene.seatWidth, scene.seatHeight) * scale;
        if (screenSeatMin < 11) return;

        const cosR = Math.cos(rotation) * scale;
        const sinR = Math.sin(rotation) * scale;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 1. 행 번호 가이드 (항상 수평)
        if (section.rowAnchors.length > 0) {
            const rowFontPx = Math.max(9, Math.min(12, screenSeatMin * 0.48));
            ctx.fillStyle = this.theme.muted;
            ctx.font = `600 ${rowFontPx}px system-ui, -apple-system, sans-serif`;

            const maxX = this.viewW + 30;
            const maxY = this.viewH + 30;
            for (let i = 0; i < section.rowAnchors.length; i++) {
                const anchor = section.rowAnchors[i];
                const sx = cosR * anchor.x - sinR * anchor.y + tx;
                const sy = sinR * anchor.x + cosR * anchor.y + ty;
                if (sx < -30 || sx > maxX || sy < -30 || sy > maxY) {
                    continue;
                }
                ctx.fillText(String(anchor.row), sx, sy);
            }
        }

        // 2. 좌석 번호 '열-번' (항상 수평 · 라벨 길이별 버킷팅으로 ctx.font 전환 최소화)
        if (screenSeatMin >= 20) {
            const maxByH = screenSeatMin * 0.44;
            const widthNum = screenSeatMin * 0.88;
            const lenMap = this.labelLenBuckets;

            const drawSeatList = (list: readonly WorldSeat[], color: string) => {
                if (list.length === 0) return;
                ctx.fillStyle = color;

                for (const bucket of lenMap.values()) bucket.length = 0;
                for (let i = 0; i < list.length; i++) {
                    const s = list[i];
                    let bucket = lenMap.get(s.labelLen);
                    if (!bucket) {
                        bucket = [];
                        lenMap.set(s.labelLen, bucket);
                    }
                    bucket.push(s);
                }

                for (const [len, group] of lenMap.entries()) {
                    if (group.length === 0) continue;
                    const maxByW = widthNum / Math.max(2.2, len * 0.62);
                    const fontPx = Math.min(maxByH, maxByW, 11);
                    if (fontPx < 5.5) continue;
                    ctx.font = `700 ${fontPx}px system-ui, -apple-system, sans-serif`;
                    for (let i = 0; i < group.length; i++) {
                        const s = group[i];
                        const sx = cosR * s.x - sinR * s.y + tx;
                        const sy = sinR * s.x + cosR * s.y + ty + 0.5;
                        ctx.fillText(s.label, sx, sy);
                    }
                }
            };

            drawSeatList(buckets.unavailable, SEAT_TEXT_UNAVAILABLE);
            drawSeatList(buckets.available, SEAT_TEXT_DARK);
            drawSeatList(buckets.selected, SEAT_TEXT_DARK);
        }

        ctx.restore();
    }

    private zoomAt(screenX: number, screenY: number, nextScale: number): void {
        if (!this.scene || !this.focusedSection) return;
        const { minScale, maxScale } = this.getZoomLimits(
            this.focusedSection,
            this.scene.seatWidth
        );
        const clamped = Math.max(minScale, Math.min(maxScale, nextScale));
        const ratio = clamped / this.camera.scale;

        this.camera.tx = screenX - (screenX - this.camera.tx) * ratio;
        this.camera.ty = screenY - (screenY - this.camera.ty) * ratio;
        this.camera.scale = clamped;
        this.clampCameraToSection(this.focusedSection);
        this.syncStageDirectionIfNeeded();
    }

    private clampCameraToSection(section: WorldSectionBox): void {
        if (this.viewW <= 0 || this.viewH <= 0) return;
        const { scale } = this.camera;
        const rb = section.rotBounds;
        const marginX = this.viewW * 0.35;
        const marginY = this.viewH * 0.35;

        const minTx = marginX - rb.maxX * scale;
        const maxTx = this.viewW - marginX - rb.minX * scale;
        this.camera.tx =
            minTx <= maxTx ? Math.max(minTx, Math.min(maxTx, this.camera.tx)) : (minTx + maxTx) * 0.5;

        const minTy = marginY - rb.maxY * scale;
        const maxTy = this.viewH - marginY - rb.minY * scale;
        this.camera.ty =
            minTy <= maxTy ? Math.max(minTy, Math.min(maxTy, this.camera.ty)) : (minTy + maxTy) * 0.5;
    }

    private getLocalPoint(e: PointerEvent | WheelEvent): { x: number; y: number } {
        return {
            x: e.clientX - this.canvasLeft,
            y: e.clientY - this.canvasTop
        };
    }

    private getTwoPointers(): [{ x: number; y: number }, { x: number; y: number }] | null {
        let a: { x: number; y: number } | undefined;
        let b: { x: number; y: number } | undefined;
        for (const v of this.pointers.values()) {
            if (!a) a = v;
            else {
                b = v;
                break;
            }
        }
        return a && b ? [a, b] : null;
    }

    private handlePointerDown = (e: PointerEvent): void => {
        if (!this.canvas || !this.scene) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        if (this.hoverRafId !== null) {
            cancelAnimationFrame(this.hoverRafId);
            this.hoverRafId = null;
        }
        this.syncCanvasRect();
        this.canvas.setPointerCapture(e.pointerId);
        const pt = this.getLocalPoint(e);
        this.pointers.set(e.pointerId, pt);

        if (this.mode === 'section') {
            this.transition = null;
        }

        if (this.pointers.size === 1) {
            this.dragStartX = pt.x;
            this.dragStartY = pt.y;
            this.dragStartCam = { ...this.camera };
            this.hasDragged = false;
        } else if (this.pointers.size === 2 && this.mode === 'section') {
            this.hasDragged = true;
            const pair = this.getTwoPointers();
            if (pair) {
                const [a, b] = pair;
                this.pinchStartDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                this.pinchStartMidX = (a.x + b.x) * 0.5;
                this.pinchStartMidY = (a.y + b.y) * 0.5;
                this.pinchStartCam = { ...this.camera };
            }
        }
    };

    private handlePointerMove = (e: PointerEvent): void => {
        if (!this.scene) return;
        const pt = this.getLocalPoint(e);

        if (this.pointers.has(e.pointerId)) {
            this.pointers.set(e.pointerId, pt);

            if (this.pointers.size === 1) {
                const dx = pt.x - this.dragStartX;
                const dy = pt.y - this.dragStartY;
                if (!this.hasDragged && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
                    this.hasDragged = true;
                    this.clearHover();
                }
                if (this.hasDragged && this.mode === 'section' && this.focusedSection) {
                    this.camera.tx = this.dragStartCam.tx + dx;
                    this.camera.ty = this.dragStartCam.ty + dy;
                    this.clampCameraToSection(this.focusedSection);
                    this.syncStageDirectionIfNeeded();
                    this.requestDraw();
                }
            } else if (this.pointers.size === 2 && this.mode === 'section' && this.focusedSection) {
                const pair = this.getTwoPointers();
                if (!pair) return;
                const [a, b] = pair;
                const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                const midX = (a.x + b.x) * 0.5;
                const midY = (a.y + b.y) * 0.5;

                const { minScale, maxScale } = this.getZoomLimits(
                    this.focusedSection,
                    this.scene.seatWidth
                );
                const nextScale = Math.max(
                    minScale,
                    Math.min(maxScale, this.pinchStartCam.scale * (dist / this.pinchStartDist))
                );
                const ratio = nextScale / this.pinchStartCam.scale;

                this.camera.scale = nextScale;
                this.camera.tx = midX - (this.pinchStartMidX - this.pinchStartCam.tx) * ratio;
                this.camera.ty = midY - (this.pinchStartMidY - this.pinchStartCam.ty) * ratio;
                this.clampCameraToSection(this.focusedSection);
                this.syncStageDirectionIfNeeded();
                this.requestDraw();
            }
            return;
        }

        if (e.pointerType === 'mouse' && !this.transition) {
            this.pendingHoverX = pt.x;
            this.pendingHoverY = pt.y;
            if (this.hoverRafId === null) {
                this.hoverRafId = requestAnimationFrame(() => {
                    this.hoverRafId = null;
                    if (!this.transition && this.pointers.size === 0) {
                        this.updateHover(this.pendingHoverX, this.pendingHoverY);
                    }
                });
            }
        }
    };

    private handlePointerUp = (e: PointerEvent): void => {
        if (!this.canvas) return;
        if (this.canvas.hasPointerCapture(e.pointerId)) {
            this.canvas.releasePointerCapture(e.pointerId);
        }

        const pt = this.getLocalPoint(e);
        const wasTracked = this.pointers.delete(e.pointerId);
        if (!wasTracked) return;

        if (this.pointers.size === 1) {
            const remaining = this.pointers.values().next().value;
            if (remaining) {
                this.dragStartX = remaining.x;
                this.dragStartY = remaining.y;
                this.dragStartCam = { ...this.camera };
            }
            return;
        }

        if (this.pointers.size === 0 && !this.hasDragged && e.type === 'pointerup') {
            this.handleTap(pt.x, pt.y, e.pointerType !== 'mouse');
        }
    };

    private handlePointerLeave = (): void => {
        if (this.hoverRafId !== null) {
            cancelAnimationFrame(this.hoverRafId);
            this.hoverRafId = null;
        }
        if (this.pointers.size === 0) {
            this.clearHover();
        }
    };

    private handleWheel = (e: WheelEvent): void => {
        if (this.mode !== 'section' || !this.focusedSection || !this.scene) return;
        e.preventDefault();
        this.transition = null;
        this.syncCanvasRect();
        const pt = this.getLocalPoint(e);
        const factor = Math.exp(-e.deltaY * 0.0016);
        this.zoomAt(pt.x, pt.y, this.camera.scale * factor);
        this.requestDraw();
    };

    private handleTap(screenX: number, screenY: number, isTouch: boolean): void {
        if (!this.scene) return;

        if (this.mode === 'overview') {
            const sec = hitTestSection(this.scene, this.camera, screenX, screenY);
            if (sec) {
                this.enterSection(sec);
            }
            return;
        }

        if (this.mode === 'section' && this.focusedSection) {
            const seat = hitTestSectionSeat(
                this.focusedSection,
                this.scene.seatWidth,
                this.camera,
                screenX,
                screenY,
                isTouch
            );
            if (!seat || seat.status !== 'AVAILABLE') return;

            this.callbacks.onToggleSeat({
                id: seat.id,
                floorName: seat.floorName,
                sectionName: seat.sectionName,
                row: seat.row,
                number: seat.number,
                price: seat.price
            });
        }
    }

    private updateHover(screenX: number, screenY: number): void {
        if (!this.scene || !this.canvas) return;

        if (this.mode === 'overview') {
            const sec = hitTestSection(this.scene, this.camera, screenX, screenY);
            const nextId = sec?.id ?? null;
            this.canvas.style.cursor = sec ? 'pointer' : 'default';
            if (nextId !== this.hoveredSectionId) {
                this.hoveredSectionId = nextId;
                this.requestDraw();
            }
            return;
        }

        if (this.mode === 'section' && this.focusedSection) {
            const seat = hitTestSectionSeat(
                this.focusedSection,
                this.scene.seatWidth,
                this.camera,
                screenX,
                screenY,
                false
            );
            this.canvas.style.cursor = seat?.status === 'AVAILABLE' ? 'pointer' : 'grab';

            const changed = seat?.id !== this.hoveredSeat?.id;
            this.hoveredSeat = seat;
            this.hoverScreenX = screenX;
            this.hoverScreenY = screenY;

            if (changed || seat) {
                this.emitState();
                if (changed) this.requestDraw();
            }
        }
    }

    private clearHover(): void {
        let dirty = false;
        if (this.hoveredSectionId !== null) {
            this.hoveredSectionId = null;
            dirty = true;
        }
        if (this.hoveredSeat !== null) {
            this.hoveredSeat = null;
            dirty = true;
            this.emitState();
        }
        if (this.canvas) {
            this.canvas.style.cursor = this.mode === 'section' ? 'grab' : 'default';
        }
        if (dirty) this.requestDraw();
    }

    private emitState(): void {
        const stageDeg = this.computeStageDirectionDeg();
        this.lastEmittedStageDeg = stageDeg;

        this.callbacks.onStateChange({
            mode: this.mode,
            stageDirectionDeg: stageDeg,
            focusedSection: this.focusedSection
                ? {
                    id: this.focusedSection.id,
                    name: this.focusedSection.name,
                    availableCount: this.focusedSection.availableCount,
                    totalCount: this.focusedSection.totalCount
                }
                : null,
            hoveredSeat: this.hoveredSeat
                ? {
                    id: this.hoveredSeat.id,
                    sectionName: this.hoveredSeat.sectionName,
                    row: this.hoveredSeat.row,
                    number: this.hoveredSeat.number,
                    price: this.hoveredSeat.price,
                    status: this.hoveredSeat.status,
                    screenX: this.hoverScreenX,
                    screenY: this.hoverScreenY
                }
                : null
        });
    }
}