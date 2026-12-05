import { isNativeApp } from './isNativeApp.svelte';

export type HapticImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticNotifyType = 'success' | 'warning' | 'error';

let hapticsModulePromise: Promise<typeof import('@capacitor/haptics')> | null = null;

function loadHaptics() {
	if (!hapticsModulePromise) {
		hapticsModulePromise = import('@capacitor/haptics');
	}
	return hapticsModulePromise;
}

/**
 * 전역 햅틱/진동 유틸리티
 * - 네이티브 앱(Capacitor): `@capacitor/haptics` 네이티브 햅틱 엔진 사용
 * - 일반 웹 브라우저: 지원 기기에서만 `navigator.vibrate()` 폴백
 * - 미지원 환경/SSR에서는 오류 없이 안전하게 무시됩니다.
 */
async function triggerImpact(style: HapticImpactStyle = 'light'): Promise<void> {
	if (typeof window === 'undefined') return;

	if (isNativeApp.current) {
		try {
			const { Haptics, ImpactStyle } = await loadHaptics();
			const mapped =
				style === 'heavy'
					? ImpactStyle.Heavy
					: style === 'medium'
						? ImpactStyle.Medium
						: ImpactStyle.Light;
			await Haptics.impact({ style: mapped });
			return;
		} catch {
			// fallback below
		}
	}

	if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
		const ms = style === 'heavy' ? 35 : style === 'medium' ? 20 : 10;
		navigator.vibrate(ms);
	}
}

async function triggerNotification(type: HapticNotifyType = 'success'): Promise<void> {
	if (typeof window === 'undefined') return;

	if (isNativeApp.current) {
		try {
			const { Haptics, NotificationType } = await loadHaptics();
			const mapped =
				type === 'error'
					? NotificationType.Error
					: type === 'warning'
						? NotificationType.Warning
						: NotificationType.Success;
			await Haptics.notification({ type: mapped });
			return;
		} catch {
			// fallback below
		}
	}

	if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
		navigator.vibrate([180, 90, 180]);
	}
}

async function triggerVibrate(durationMs = 200): Promise<void> {
	if (typeof window === 'undefined') return;
	const safeMs = Math.max(10, Math.min(2000, Math.round(durationMs)));

	if (isNativeApp.current) {
		try {
			const { Haptics } = await loadHaptics();
			await Haptics.vibrate({ duration: safeMs });
			return;
		} catch {
			// fallback below
		}
	}

	if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
		navigator.vibrate(safeMs);
	}
}

export const haptic = {
	impact: triggerImpact,
	notify: triggerNotification,
	vibrate: triggerVibrate
} as const;
