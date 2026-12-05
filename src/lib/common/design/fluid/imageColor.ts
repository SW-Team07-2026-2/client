const colorCache = new Map<string, string>();
const rawRgbCache = new Map<string, [number, number, number]>();
const corsBlockedUrls = new Set<string>();
const inFlightColorLoads = new Map<string, Promise<string | null>>();
const decodedImageLru = new Map<string, HTMLImageElement>();

const MAX_CACHE_SIZE = 1024;
const MAX_DECODED_IMAGE_CACHE = 128;

// 모듈 단위 재사용 오프스크린 캔버스 (호출당 DOM 캔버스·컨텍스트 신규 생성 차단)
let scratch24Ctx: CanvasRenderingContext2D | null = null;
let scratch32Ctx: CanvasRenderingContext2D | null = null;

function getScratchContext(size: 24 | 32): CanvasRenderingContext2D | null {
	if (typeof document === 'undefined') return null;
	if (size === 24) {
		if (!scratch24Ctx) {
			const c = document.createElement('canvas');
			c.width = 24;
			c.height = 24;
			scratch24Ctx = c.getContext('2d', { willReadFrequently: true });
		}
		return scratch24Ctx;
	}
	if (!scratch32Ctx) {
		const c = document.createElement('canvas');
		c.width = 32;
		c.height = 32;
		scratch32Ctx = c.getContext('2d', { willReadFrequently: true });
	}
	return scratch32Ctx;
}

function setLru<K, V>(map: Map<K, V>, key: K, value: V, limit: number): void {
	if (map.has(key)) {
		map.delete(key);
	} else if (map.size >= limit) {
		const oldest = map.keys().next().value;
		if (oldest !== undefined) map.delete(oldest);
	}
	map.set(key, value);
}

function getLru<K, V>(map: Map<K, V>, key: K): V | undefined {
	const value = map.get(key);
	if (value !== undefined) {
		map.delete(key);
		map.set(key, value);
	}
	return value;
}

/* ── 유휴 색상 추출 FIFO 큐 (20장 동시 timeout 폭발 방지 · 슬라이스당 최대 2건 처리) ── */
const idleExtractQueue: Array<() => void> = [];
let idleQueueScheduled = false;

function drainIdleExtractQueue(deadline?: { timeRemaining: () => number; didTimeout: boolean }) {
	idleQueueScheduled = false;
	let processed = 0;
	while (idleExtractQueue.length > 0 && processed < 2) {
		if (deadline && !deadline.didTimeout && processed > 0 && deadline.timeRemaining() < 4) {
			break;
		}
		const task = idleExtractQueue.shift();
		try {
			task?.();
		} catch {
			// 개별 추출 오류 무시
		}
		processed += 1;
	}
	if (idleExtractQueue.length > 0) {
		scheduleIdleDrain();
	}
}

function scheduleIdleDrain() {
	if (idleQueueScheduled || typeof window === 'undefined') return;
	idleQueueScheduled = true;
	const win = window as Window & {
		requestIdleCallback?: (
			cb: (deadline: { timeRemaining: () => number; didTimeout: boolean }) => void,
			opts?: { timeout: number }
		) => number;
	};
	if (typeof win.requestIdleCallback === 'function') {
		win.requestIdleCallback(drainIdleExtractQueue, { timeout: 600 });
	} else {
		setTimeout(() => drainIdleExtractQueue(), 40);
	}
}

export function enqueueIdleColorExtract(task: () => void): void {
	idleExtractQueue.push(task);
	scheduleIdleDrain();
}

function isInlineUrl(url: string): boolean {
	return url.startsWith('data:') || url.startsWith('blob:');
}

/** 해당 이미지 URL에 crossorigin="anonymous" 속성을 붙여도 되는지 URL 단위로 판별 */
export function resolveImageCrossOrigin(url: string): 'anonymous' | undefined {
	const trimmed = url.trim();
	if (!trimmed || isInlineUrl(trimmed)) return undefined;
	if (corsBlockedUrls.has(trimmed)) return undefined;
	return 'anonymous';
}

/** CORS 로드가 실패한 개별 URL만 기록 (같은 CDN origin의 다른 정상 이미지까지 막지 않음) */
export function markImageCorsBlocked(url: string): void {
	const trimmed = url.trim();
	if (!trimmed) return;
	if (corsBlockedUrls.size >= MAX_CACHE_SIZE) {
		const oldest = corsBlockedUrls.values().next().value;
		if (oldest !== undefined) corsBlockedUrls.delete(oldest);
	}
	corsBlockedUrls.add(trimmed);
}

/** 디코딩 완료된 Image 인스턴스를 RAM LRU에 유지해 탭 전환·상세 진입 시 0ms 페인트 보장 */
export function retainDecodedImage(url: string, img: HTMLImageElement): void {
	const trimmed = url.trim();
	if (!trimmed || isInlineUrl(trimmed)) return;
	setLru(decodedImageLru, trimmed, img, MAX_DECODED_IMAGE_CACHE);
}

export function hasRetainedDecodedImage(url: string): boolean {
	const trimmed = url.trim();
	if (!trimmed) return false;
	return decodedImageLru.has(trimmed);
}

export interface ImageAverageColorOptions {
	/** 추출 색상에 섞을 흰색 비율 (0 ~ 1, 예: 0.45 = 흰색 45% 혼합) */
	whiteMix?: number;
	/** 채도 증폭 배율 (1 = 원본, 예: 1.45 = 채도 45% 강조) */
	saturationBoost?: number;
}

function buildCacheKey(url: string, opts?: ImageAverageColorOptions): string {
	const whiteMix = opts?.whiteMix ?? 0;
	const satBoost = opts?.saturationBoost ?? 1;
	return whiteMix === 0 && satBoost === 1 ? url : `${url}|w:${whiteMix}|s:${satBoost}`;
}

export function boostSaturationAndMixWhite(
	r: number,
	g: number,
	b: number,
	whiteMix = 0,
	saturationBoost = 1
): [number, number, number] {
	let rn = r / 255;
	let gn = g / 255;
	let bn = b / 255;

	if (saturationBoost !== 1) {
		const max = Math.max(rn, gn, bn);
		const min = Math.min(rn, gn, bn);
		const d = max - min;
		const l = (max + min) / 2;

		if (d > 0.0001) {
			const s = d / (1 - Math.abs(2 * l - 1));
			// 무채색에 가까운 흑백 커버는 억지로 색을 만들지 않고 유채색일 때만 채도 증폭
			if (s > 0.04) {
				let h = 0;
				if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
				else if (max === gn) h = ((bn - rn) / d + 2) / 6;
				else h = ((rn - gn) / d + 4) / 6;

				const ns = Math.min(1, s * saturationBoost);
				const c = (1 - Math.abs(2 * l - 1)) * ns;
				const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
				const m = l - c / 2;

				const sector = Math.floor(h * 6) % 6;
				if (sector === 0) [rn, gn, bn] = [c + m, x + m, m];
				else if (sector === 1) [rn, gn, bn] = [x + m, c + m, m];
				else if (sector === 2) [rn, gn, bn] = [m, c + m, x + m];
				else if (sector === 3) [rn, gn, bn] = [m, x + m, c + m];
				else if (sector === 4) [rn, gn, bn] = [x + m, m, c + m];
				else [rn, gn, bn] = [c + m, m, x + m];
			}
		}
	}

	const mix = Math.max(0, Math.min(1, whiteMix));
	const outR = Math.round((rn * (1 - mix) + mix) * 255);
	const outG = Math.round((gn * (1 - mix) + mix) * 255);
	const outB = Math.round((bn * (1 - mix) + mix) * 255);
	return [outR, outG, outB];
}

function formatFromRawRgb(
	raw: [number, number, number],
	options?: ImageAverageColorOptions
): string {
	const [r, g, b] = boostSaturationAndMixWhite(
		raw[0],
		raw[1],
		raw[2],
		options?.whiteMix ?? 0,
		options?.saturationBoost ?? 1
	);
	return `rgb(${r}, ${g}, ${b})`;
}

/**
 * 로드 완료된 <img>에서 원본 평균 RGB를 추출하고 URL별 raw 캐시에 저장합니다.
 * 동일 이미지에 대해 물결색·글로우색 등 서로 다른 옵션으로 요청해도 GPU readback은 단 1회만 수행합니다.
 */
export function extractRawImageAverageRgb(
	img: HTMLImageElement,
	cacheKey?: string,
	fit: 'cover' | 'contain' | 'fill' = 'fill'
): [number, number, number] | null {
	if (typeof document === 'undefined' || !img.complete || img.naturalWidth === 0) {
		return null;
	}

	const rawUrl = cacheKey?.trim() || img.currentSrc || img.src;
	const fitKey = fit === 'cover' ? `cover:${rawUrl}` : rawUrl;
	const cached = getLru(rawRgbCache, fitKey) ?? (fit !== 'cover' ? getLru(rawRgbCache, `cover:${rawUrl}`) : undefined);
	if (cached) return cached;

	try {
		const size: 24 | 32 = fit === 'cover' ? 32 : 24;
		const ctx = getScratchContext(size);
		if (!ctx) return null;

		ctx.clearRect(0, 0, size, size);
		if (fit === 'cover') {
			const iw = img.naturalWidth || img.width || size;
			const ih = img.naturalHeight || img.height || size;
			const scale = Math.max(size / iw, size / ih);
			const dw = iw * scale;
			const dh = ih * scale;
			ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
		} else {
			ctx.drawImage(img, 0, 0, size, size);
		}

		const data = ctx.getImageData(0, 0, size, size).data;
		let rSum = 0;
		let gSum = 0;
		let bSum = 0;
		let totalW = 0;

		if (fit === 'cover') {
			for (let i = 0; i < data.length; i += 4) {
				const a = data[i + 3];
				if (a < 20) continue;
				const w = a / 255;
				rSum += data[i] * w;
				gSum += data[i + 1] * w;
				bSum += data[i + 2] * w;
				totalW += w;
			}
		} else {
			for (let i = 0; i < data.length; i += 4) {
				const a = data[i + 3];
				if (a < 24) continue;
				rSum += data[i];
				gSum += data[i + 1];
				bSum += data[i + 2];
				totalW += 1;
			}
		}

		if (totalW <= 0.01) return null;

		const rgb: [number, number, number] = [rSum / totalW, gSum / totalW, bSum / totalW];
		if (rawUrl) {
			setLru(rawRgbCache, fitKey, rgb, MAX_CACHE_SIZE);
			if (!rawRgbCache.has(rawUrl)) {
				setLru(rawRgbCache, rawUrl, rgb, MAX_CACHE_SIZE);
			}
		}
		return rgb;
	} catch {
		if (rawUrl) markImageCorsBlocked(rawUrl);
		return null;
	}
}

export function getCachedRawImageAverageRgb(
	url: string,
	fit: 'cover' | 'contain' | 'fill' = 'fill'
): [number, number, number] | null {
	const trimmed = url.trim();
	if (!trimmed) return null;
	if (fit === 'cover') {
		return getLru(rawRgbCache, `cover:${trimmed}`) ?? getLru(rawRgbCache, trimmed) ?? null;
	}
	return getLru(rawRgbCache, trimmed) ?? getLru(rawRgbCache, `cover:${trimmed}`) ?? null;
}

export function getCachedImageAverageColor(
	url: string,
	options?: ImageAverageColorOptions
): string | null {
	const trimmed = url.trim();
	if (!trimmed) return null;
	const key = buildCacheKey(trimmed, options);
	const cached = getLru(colorCache, key);
	if (cached) return cached;

	const raw = getCachedRawImageAverageRgb(trimmed);
	if (raw) {
		const color = formatFromRawRgb(raw, options);
		setLru(colorCache, key, color, MAX_CACHE_SIZE);
		return color;
	}
	return null;
}

/**
 * 로드 완료된 <img> 엘리먼트에서 전체 평균 색상을 추출합니다.
 * options로 채도 강조(saturationBoost)와 흰색 혼합(whiteMix)을 적용할 수 있습니다.
 * CORS 오염 캔버스나 읽기 오류 시 null을 반환합니다.
 */
export function extractImageAverageColor(
	img: HTMLImageElement,
	cacheKey?: string,
	options?: ImageAverageColorOptions
): string | null {
	if (typeof document === 'undefined' || !img.complete || img.naturalWidth === 0) {
		return null;
	}

	const rawUrl = cacheKey?.trim() || img.currentSrc || img.src;
	const key = buildCacheKey(rawUrl, options);
	const cached = getLru(colorCache, key);
	if (cached) return cached;

	const raw = extractRawImageAverageRgb(img, rawUrl, 'fill');
	if (!raw) return null;

	const color = formatFromRawRgb(raw, options);
	setLru(colorCache, key, color, MAX_CACHE_SIZE);
	return color;
}

export const DETAIL_GLOW_COLOR_OPTIONS: ImageAverageColorOptions = {
	whiteMix: 0.12,
	saturationBoost: 3.7
};

/**
 * 이미지 URL에서 직접 평균 색상을 비동기 추출합니다.
 * 동일 URL 동시 요청을 단일 Promise로 중복 제거(single-flight)하고 디코딩 비트맵을 RAM LRU에 보존합니다.
 */
export function loadImageAverageColor(
	url?: string | null,
	options: ImageAverageColorOptions = DETAIL_GLOW_COLOR_OPTIONS
): Promise<string | null> {
	const trimmed = url?.trim() ?? '';
	if (!trimmed || typeof window === 'undefined') return Promise.resolve(null);

	const cached = getCachedImageAverageColor(trimmed, options);
	if (cached) return Promise.resolve(cached);

	const crossOrigin = resolveImageCrossOrigin(trimmed);
	if (!crossOrigin && !isInlineUrl(trimmed)) return Promise.resolve(null);

	const key = buildCacheKey(trimmed, options);
	const inflight = inFlightColorLoads.get(key);
	if (inflight) return inflight;

	const promise = new Promise<string | null>((resolve) => {
		const img = new Image();
		if (crossOrigin) img.crossOrigin = crossOrigin;
		img.decoding = 'async';
		img.onload = () => {
			retainDecodedImage(trimmed, img);
			void img.decode?.().catch(() => {});
			resolve(extractImageAverageColor(img, trimmed, options));
		};
		img.onerror = () => {
			markImageCorsBlocked(trimmed);
			resolve(null);
		};
		img.src = trimmed;
	}).finally(() => {
		inFlightColorLoads.delete(key);
	});

	inFlightColorLoads.set(key, promise);
	return promise;
}
