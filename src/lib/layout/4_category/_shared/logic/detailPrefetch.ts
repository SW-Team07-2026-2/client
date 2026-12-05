import { api } from '#lib/auth/auth.svelte';
import {
	DETAIL_GLOW_COLOR_OPTIONS,
	hasRetainedDecodedImage,
	loadImageAverageColor,
	resolveImageCrossOrigin,
	retainDecodedImage
} from '#lib/common/design/fluid/imageColor';

interface CacheEntry<T = unknown> {
	promise: Promise<T>;
	data?: T;
	resolved: boolean;
	timestamp: number;
}

const PREFETCH_FRESH_TTL_MS = 60_000;
const PREFETCH_STALE_TTL_MS = 300_000;
const MAX_CACHE_ENTRIES = 150;

const apiPrefetchCache = new Map<string, CacheEntry>();
const warmedColorUrls = new Set<string>();

function touchEntry(path: string, entry: CacheEntry): void {
	apiPrefetchCache.delete(path);
	apiPrefetchCache.set(path, entry);
	while (apiPrefetchCache.size > MAX_CACHE_ENTRIES) {
		const oldestKey = apiPrefetchCache.keys().next().value;
		if (!oldestKey) break;
		apiPrefetchCache.delete(oldestKey);
	}
}

function startApiFetch<T>(path: string, now: number): Promise<T> {
	const entry: CacheEntry<T> = {
		promise: null as unknown as Promise<T>,
		resolved: false,
		timestamp: now
	};
	const promise = api<T>(path)
		.then((data) => {
			entry.data = data;
			entry.resolved = true;
			entry.timestamp = Date.now();
			return data;
		})
		.catch((err) => {
			// 실패한 요청은 캐시에서 즉시 제거해 실제 진입 시 재시도할 수 있게 유지
			if (apiPrefetchCache.get(path)?.promise === promise) {
				apiPrefetchCache.delete(path);
			}
			throw err;
		});
	entry.promise = promise;
	touchEntry(path, entry);
	return promise;
}

export function invalidateDetailPrefetch(pathPrefix?: string): void {
	if (!pathPrefix) {
		apiPrefetchCache.clear();
		return;
	}
	for (const key of apiPrefetchCache.keys()) {
		if (key.startsWith(pathPrefix)) {
			apiPrefetchCache.delete(key);
		}
	}
}

/**
 * 카드 호버(PC) 또는 탭 의도(모바일) 시 상세 API 응답을 백그라운드에서 선제 프리페치합니다.
 * 동일 경로가 fresh TTL 내에 이미 요청 중이거나 완료된 경우 중복 요청을 보내지 않습니다.
 */
export function prefetchDetailApi<T = unknown>(path: string): void {
	if (typeof window === 'undefined' || !path) return;
	const now = Date.now();
	const existing = apiPrefetchCache.get(path);
	if (existing && now - existing.timestamp < PREFETCH_FRESH_TTL_MS) {
		touchEntry(path, existing);
		return;
	}

	const promise = startApiFetch<T>(path, now);
	// 미처리 rejection 경고 방지
	void promise.catch(() => {});
}

/**
 * 상세 컨트롤러가 API를 조회할 때 선제 프리페치된 프로미스가 유효하면 즉시 재사용하고,
 * SWR 기간(60s~5m) 내 캐시가 있으면 즉시 반환하면서 백그라운드에서 조용히 최신화합니다.
 */
export function fetchDetailWithPrefetch<T>(path: string): Promise<T> {
	const now = Date.now();
	const existing = apiPrefetchCache.get(path);
	if (existing) {
		const age = now - existing.timestamp;
		if (age < PREFETCH_FRESH_TTL_MS) {
			touchEntry(path, existing);
			return existing.promise as Promise<T>;
		}
		if (age < PREFETCH_STALE_TTL_MS && existing.resolved) {
			const staleData = existing.data as T;
			void startApiFetch<T>(path, now).catch(() => {});
			return Promise.resolve(staleData);
		}
		apiPrefetchCache.delete(path);
	}
	return startApiFetch<T>(path, now);
}

/**
 * 상세 대표 이미지의 디코딩 비트맵(RAM LRU) 및 평균색(앰비언트 글로우)을 미리 워밍합니다.
 */
export function prefetchDetailImage(url?: string | null): void {
	if (typeof window === 'undefined') return;
	const trimmed = url?.trim();
	if (!trimmed) return;

	if (!hasRetainedDecodedImage(trimmed)) {
		const img = new Image();
		const cors = resolveImageCrossOrigin(trimmed);
		if (cors) img.crossOrigin = cors;
		img.decoding = 'async';
		img.onload = () => {
			retainDecodedImage(trimmed, img);
			if (typeof img.decode === 'function') {
				void img.decode().catch(() => {});
			}
		};
		img.src = trimmed;
	}

	if (!warmedColorUrls.has(trimmed)) {
		warmedColorUrls.add(trimmed);
		if (warmedColorUrls.size > 160) {
			const first = warmedColorUrls.values().next().value;
			if (first) warmedColorUrls.delete(first);
		}
		void loadImageAverageColor(trimmed, DETAIL_GLOW_COLOR_OPTIONS);
	}
}

/**
 * 모바일 스크롤 제스처 중 불필요한 API/이미지 프리페치 폭주를 차단하기 위해
 * 터치 다운 후 6px 이상 이동하면 취소되는 탭 의도 감지 프리페치 헬퍼입니다.
 */
export function scheduleTouchPrefetch(e: PointerEvent, prefetch: () => void): void {
	if (typeof window === 'undefined') return;
	if (e.pointerType === 'mouse') {
		prefetch();
		return;
	}

	const startX = e.clientX;
	const startY = e.clientY;
	const pointerId = e.pointerId;
	let done = false;

	const cleanup = () => {
		window.removeEventListener('pointermove', onMove);
		window.removeEventListener('pointerup', onUp);
		window.removeEventListener('pointercancel', onCancel);
	};

	const fire = () => {
		if (done) return;
		done = true;
		clearTimeout(timer);
		cleanup();
		prefetch();
	};

	const cancel = () => {
		if (done) return;
		done = true;
		clearTimeout(timer);
		cleanup();
	};

	const onMove = (ev: PointerEvent) => {
		if (ev.pointerId !== pointerId) return;
		if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
			cancel();
		}
	};

	const onUp = (ev: PointerEvent) => {
		if (ev.pointerId !== pointerId) return;
		fire();
	};

	const onCancel = (ev: PointerEvent) => {
		if (ev.pointerId !== pointerId) return;
		cancel();
	};

	const timer = setTimeout(fire, 45);
	window.addEventListener('pointermove', onMove, { passive: true });
	window.addEventListener('pointerup', onUp, { passive: true });
	window.addEventListener('pointercancel', onCancel, { passive: true });
}
