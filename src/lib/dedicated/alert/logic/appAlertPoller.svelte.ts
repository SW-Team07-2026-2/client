import { goto } from '$app/navigation';
import { page } from '$app/state';
import { api, auth } from '#lib/auth';
import { haptic, isNativeApp } from '#lib/common/logic';
import { MEMBER_API } from '#lib/config/endpoints';
import { alertBadge, markAlertAsRead, resolveAlertHref, type AlertItem } from './alert.svelte';

const POLL_INTERVAL_MS = 60_000;
const FOCUS_POLL_COOLDOWN_MS = 20_000;
const LAST_SEEN_STORAGE_KEY = 'indig_app_last_seen_alert_id';
const ALERT_CHANNEL_ID = 'indig_alerts';
const MAX_POPUPS_PER_TICK = 3;

let nativePermissionEnsured = false;

async function ensureNativeNotificationPermission(): Promise<void> {
	if (nativePermissionEnsured) return;
	nativePermissionEnsured = true;
	try {
		const { LocalNotifications } = await import('@capacitor/local-notifications');
		const perm = await LocalNotifications.checkPermissions();
		if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
			await LocalNotifications.requestPermissions();
		}
	} catch {
		nativePermissionEnsured = false;
	}
}

interface AlertListResponse {
	items?: AlertItem[] | null;
}

function readLastSeenId(): number | null {
	if (typeof window === 'undefined') return null;
	const raw = window.localStorage.getItem(LAST_SEEN_STORAGE_KEY);
	if (!raw) return null;
	const parsed = Number(raw);
	return Number.isFinite(parsed) ? parsed : null;
}

function writeLastSeenId(id: number): void {
	if (typeof window === 'undefined') return;
	window.localStorage.setItem(LAST_SEEN_STORAGE_KEY, String(id));
}

/**
 * 전역 포그라운드 알림 폴러 (브라우저 · 네이티브 앱 공통)
 * - 일반 웹 브라우저: 1분 간격으로 안 읽은 알림 배지(`alertBadge`)만 조용히 갱신 (팝업 없음)
 * - 네이티브 앱(Capacitor): 1분 간격으로 알림 목록을 조회해 배지 갱신 + 새 안 읽은 알림 OS 팝업 표시
 * - 네이티브 앱 백그라운드/종료 시에는 Android WorkManager(AlertPollWorker)가 15분 간격으로 별도 동작
 */
export function useAppAlertPoller(): void {
	// 앱 최초 실행 시(로그인 여부와 무관하게) 알림 권한이 미결정 상태면 즉시 요청 (1회 중복 방지)
	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!isNativeApp.current) return;
		void ensureNativeNotificationPermission();
	});

	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!auth.isLoggedIn || !auth.isVerified) return;

		const isNative = isNativeApp.current;
		let disposed = false;
		let inflight = false;
		let lastPollAt = 0;
		let timer: ReturnType<typeof setTimeout> | null = null;
		let actionHandle: { remove: () => Promise<void> } | null = null;

		const clearTimer = () => {
			if (timer !== null) {
				clearTimeout(timer);
				timer = null;
			}
		};

		const scheduleNext = (delayMs = POLL_INTERVAL_MS) => {
			clearTimer();
			if (disposed || document.visibilityState !== 'visible') return;
			timer = setTimeout(() => {
				timer = null;
				void pollOnce();
			}, delayMs);
		};

		const setupNotificationListener = async () => {
			if (!isNative) return;
			try {
				await ensureNativeNotificationPermission();
				if (disposed) return;
				const { LocalNotifications } = await import('@capacitor/local-notifications');

				actionHandle = await LocalNotifications.addListener(
					'localNotificationActionPerformed',
					(event) => {
						const rawAlertId = event.notification.extra?.alertId;
						const alertId = typeof rawAlertId === 'number' ? rawAlertId : Number(rawAlertId);
						if (Number.isFinite(alertId) && alertId > 0) {
							void markAlertAsRead(alertId);
						}

						const href = event.notification.extra?.href;
						if (typeof href === 'string' && href.startsWith('/')) {
							void goto(href);
						} else {
							void goto('/alert');
						}
					}
				);
			} catch {
				// 로컬 알림 플러그인 초기화 실패 시 무시
			}
		};

		const pollOnce = async () => {
			if (disposed || inflight || document.visibilityState !== 'visible') return;
			inflight = true;
			lastPollAt = Date.now();
			try {
				// 일반 웹 브라우저: 배지 수만 조용히 갱신 (팝업 없음)
				if (!isNative) {
					await alertBadge.refresh();
					return;
				}

				const res = await api<AlertListResponse>(`${MEMBER_API.notifications}?size=10`);
				const items = Array.isArray(res?.items) ? res.items : [];
				if (disposed || items.length === 0) return;

				const unreadInWindow = items.filter((item) => !item.isRead).length;
				if (unreadInWindow > alertBadge.unreadCount) {
					alertBadge.setCount(unreadInWindow);
				}

				const lastSeenId = readLastSeenId();
				let maxId = lastSeenId ?? 0;
				const newUnread: AlertItem[] = [];

				for (const item of items) {
					if (item.id > maxId) {
						maxId = item.id;
					}
					if (lastSeenId !== null && !item.isRead && item.id > lastSeenId) {
						newUnread.push(item);
					}
				}

				if (lastSeenId === null) {
					writeLastSeenId(maxId);
					return;
				}

				if (maxId > lastSeenId) {
					writeLastSeenId(maxId);
				}

				if (newUnread.length > 0) {
					const { LocalNotifications } = await import('@capacitor/local-notifications');
					const notifications = newUnread.slice(0, MAX_POPUPS_PER_TICK).map((item) => ({
						id: item.id % 2_147_483_647,
						title: 'INDIG 알림',
						body: item.message || '새로운 알림이 도착했습니다.',
						channelId: ALERT_CHANNEL_ID,
						// 즉시 표시 알림은 정밀 예약 알람이 불필요하므로 false 지정 (Android 12+ '알람 및 리마인더' 설정창 강제 오픈 방지)
						isExactNotification: false,
						extra: {
							alertId: item.id,
							href: resolveAlertHref(item) ?? '/alert'
						}
					}));
					await LocalNotifications.schedule({ notifications });
					void haptic.notify('success');
				}
			} catch {
				// 폴링 실패 시 다음 주기에 재시도
			} finally {
				inflight = false;
				if (!disposed && document.visibilityState === 'visible') {
					scheduleNext(POLL_INTERVAL_MS);
				}
			}
		};

		void setupNotificationListener();
		if (isNative) {
			void pollOnce();
		} else {
			scheduleNext(POLL_INTERVAL_MS);
		}

		const onVisibilityChange = () => {
			if (document.visibilityState === 'hidden') {
				clearTimer();
				return;
			}
			if (document.visibilityState === 'visible') {
				const elapsed = Date.now() - lastPollAt;
				if (elapsed >= FOCUS_POLL_COOLDOWN_MS) {
					void pollOnce();
				} else {
					scheduleNext(Math.max(1000, POLL_INTERVAL_MS - elapsed));
				}
			}
		};
		document.addEventListener('visibilitychange', onVisibilityChange);

		return () => {
			disposed = true;
			clearTimer();
			document.removeEventListener('visibilitychange', onVisibilityChange);
			if (actionHandle) {
				void actionHandle.remove();
			}
		};
	});

	// 백그라운드(WorkManager) 알림 팝업 클릭으로 ?readAlertId= 쿼리가 붙어 진입한 경우 자동 읽음 처리
	$effect(() => {
		if (typeof window === 'undefined') return;
		if (!auth.isLoggedIn) return;

		const rawId = page.url.searchParams.get('readAlertId');
		if (!rawId) return;

		const alertId = Number(rawId);
		const url = new URL(window.location.href);
		url.searchParams.delete('readAlertId');
		const cleanUrl = url.pathname + (url.search || '') + (url.hash || '');
		window.history.replaceState(window.history.state, '', cleanUrl);

		if (Number.isFinite(alertId) && alertId > 0) {
			void markAlertAsRead(alertId);
		}
	});
}
