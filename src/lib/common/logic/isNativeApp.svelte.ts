import { Capacitor } from '@capacitor/core';

/**
 * 전역 네이티브 앱(Capacitor) 실행 환경 감지 스토어 (Svelte 5 Runes)
 * - 일반 웹 브라우저 접속(`'web'`)과 설치된 네이티브 앱(`'android' | 'ios'`)을 전역에서 일관되게 판별합니다.
 * - SSR 환경에서는 안전하게 `false` / `'web'`을 반환합니다.
 *
 * 사용 예시:
 *   import { isNativeApp } from '#lib/common/logic';
 *
 *   // 1) Svelte 5 프로퍼티 방식 (권장)
 *   {#if isNativeApp.current}
 *     ...
 *   {/if}
 *
 *   // 2) 함수 호출 방식
 *   if (isNativeApp()) { ... }
 *
 *   // 3) 보조 유틸
 *   isNativeApp.isWeb      // 일반 웹 브라우저 여부 (!isNativeApp.current)
 *   isNativeApp.isAndroid  // 안드로이드 네이티브 앱 여부
 *   isNativeApp.isIos      // iOS 네이티브 앱 여부
 *   isNativeApp.platform   // 'android' | 'ios' | 'web'
 */

export type NativePlatform = 'android' | 'ios' | 'web';

function normalizePlatform(raw: string): NativePlatform {
	if (raw === 'android' || raw === 'ios') return raw;
	return 'web';
}

class NativeAppDetector {
	#isNative = $state<boolean>(false); // SSR 기본값 (웹 브라우저)
	#platform = $state<NativePlatform>('web');

	/** 네이티브 앱(Capacitor) 내부 실행 여부 */
	get current(): boolean {
		return this.#isNative;
	}

	/** current의 별칭 */
	get value(): boolean {
		return this.current;
	}

	/** 일반 웹 브라우저 여부 (!current) */
	get isWeb(): boolean {
		return !this.current;
	}

	/** 현재 실행 플랫폼 ('android' | 'ios' | 'web') */
	get platform(): NativePlatform {
		return this.#platform;
	}

	/** 안드로이드 네이티브 앱 여부 */
	get isAndroid(): boolean {
		return this.#isNative && this.#platform === 'android';
	}

	/** iOS 네이티브 앱 여부 */
	get isIos(): boolean {
		return this.#isNative && this.#platform === 'ios';
	}

	constructor() {
		if (typeof window !== 'undefined') {
			this.#sync();
		}
	}

	#sync(): void {
		try {
			const native = Capacitor.isNativePlatform();
			this.#isNative = native;
			this.#platform = native ? normalizePlatform(Capacitor.getPlatform()) : 'web';
		} catch {
			this.#isNative = false;
			this.#platform = 'web';
		}
	}
}

const detector = new NativeAppDetector();

/**
 * 함수로도 호출할 수 있고(`isNativeApp()`), 객체 속성(`isNativeApp.current`)으로도 접근 가능한 하이브리드 인터페이스
 */
export interface IsNativeAppAccessor {
	(): boolean;
	readonly current: boolean;
	readonly value: boolean;
	readonly isWeb: boolean;
	readonly isAndroid: boolean;
	readonly isIos: boolean;
	readonly platform: NativePlatform;
}

function createIsNativeAppAccessor(): IsNativeAppAccessor {
	const fn = (() => detector.current) as IsNativeAppAccessor;

	Object.defineProperties(fn, {
		current: {
			get() {
				return detector.current;
			},
			enumerable: true
		},
		value: {
			get() {
				return detector.value;
			},
			enumerable: true
		},
		isWeb: {
			get() {
				return detector.isWeb;
			},
			enumerable: true
		},
		isAndroid: {
			get() {
				return detector.isAndroid;
			},
			enumerable: true
		},
		isIos: {
			get() {
				return detector.isIos;
			},
			enumerable: true
		},
		platform: {
			get() {
				return detector.platform;
			},
			enumerable: true
		}
	});

	return fn;
}

export const isNativeApp = createIsNativeAppAccessor();
export default isNativeApp;
