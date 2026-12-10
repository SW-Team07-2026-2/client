import { goto } from '$app/navigation';
import { api } from '#lib/auth/auth.svelte';
import { invalidateCatalogFeedCache } from '#lib/common/catalog/catalogFeed';
import { cartState, catalogFeed, isMobile, type CartViewDto } from '#lib/common/logic';
import { trackGa } from '#lib/common/logic/analytics';
import { CART_API, CATALOG_API, CONCERT_API, PAYMENT_API, RECOMMENDER_API } from '#lib/config/endpoints';
import {
	buildBookingPayHref,
	buildBookingSeatHref,
	CART_ROUTE_PATH,
	CHECKOUT_ROUTE_PATH,
	MYPAGE_ROUTE_PATH,
	MYPAGE_SUB_ROUTES
} from '#lib/config/routes';
import { clearRememberedMyPageSection } from '#lib/layout/4_category/4-5_mypage/logic/myPageTree.svelte';
import { concertDetailState } from '#lib/layout/4_category/4-2_concert/logic/concertDetailState.svelte';
import { albumDetailState } from '#lib/layout/4_category/4-3_album/logic/albumDetailState.svelte';
import { goodsDetailState } from '#lib/layout/4_category/4-4_merch/logic/goodsDetailState.svelte';
import { invalidateDetailPrefetch } from '#lib/layout/4_category/_shared/logic/detailPrefetch';
import {
	clearBookingPaymentDraft,
	loadBookingPaymentDraft,
	saveBookingPaymentDraft
} from '#lib/dedicated/booking/logic/bookingDraft';
import { clearCheckoutDraft, loadCheckoutDraft } from './checkoutDraft';
import type { PaymentConfirmStatus, PaymentResultMode, PaymentView } from './types';

export interface PaymentReceiptRow {
	label: string;
	value: string;
	mono?: boolean;
}

export interface PaymentResultQuery {
	paymentKey?: string | null;
	orderId?: string | null;
	catalogOrderId?: string | null;
	amount?: string | null;
	code?: string | null;
	message?: string | null;
	flow?: string | null;
	bookingId?: string | null;
	concertId?: string | null;
	sessionId?: string | null;
}

interface BookingConfirmResponse {
	bookingId: number;
	status: 'CONFIRMED' | 'PENDING' | 'EXPIRED' | string;
	paymentStatus?: 'APPROVED' | 'DECLINED' | string;
	reason?: string | null;
	pgOrderId?: string | null;
}

interface BookingDetailDto {
	bookingId: number;
	status: string;
	totalPrice?: number;
	pgOrderId?: string | null;
	createdAt?: string | null;
	concert?: {
		id?: number;
		title?: string;
		startsAt?: string;
		venueName?: string;
	} | null;
	seats?: Array<{
		id?: number;
		section?: string;
		row?: string | number;
		number?: number | string;
		price?: number;
	}>;
}

interface CatalogOrderDetailDto {
	orderId: number;
	status: string;
	totalPrice?: number;
	createdAt?: string | null;
	pgOrderId?: string | null;
	items?: Array<{
		productId?: number;
		productName?: string | null;
		name?: string | null;
		optionName?: string | null;
		qty?: number;
		price?: number;
	}>;
}

const ERROR_MESSAGES: Record<string, string> = {
	AMOUNT_MISMATCH: '결제 금액이 주문 정보와 일치하지 않습니다.',
	ALREADY_CONFIRMED: '이미 결제가 완료된 주문입니다.',
	ALREADY_PAID: '이미 결제가 완료된 예매입니다.',
	PAYMENT_EXPIRED: '결제 유효 시간이 만료되었습니다. 다시 주문해 주세요.',
	HOLD_EXPIRED: '좌석 선점 시간이 만료되어 결제가 진행되지 않았습니다. 좌석을 다시 선택해 주세요.',
	BOOKING_CANCELLED: '취소된 예매입니다. 좌석을 다시 선택해 주세요.',
	PAYMENT_NOT_PENDING: '결제 가능한 상태가 아닙니다.',
	PAYMENT_PENDING: '결제 승인 결과를 확인하고 있습니다. 잠시만 기다려 주세요.',
	SEAT_LOCKED: '결제 승인 결과를 확인하고 있습니다. 잠시만 기다려 주세요.',
	PG_PROCESSING: '결제 승인 결과를 확인하고 있습니다. 잠시 후 다시 확인해 주세요.',
	PG_UNAVAILABLE: '결제사 응답이 지연되고 있습니다. 잠시 후 다시 확인해 주세요.',
	PAY_PROCESS_CANCELED: '결제가 취소되었습니다.',
	USER_CANCEL: '결제가 취소되었습니다.'
};

/**
 * 결제 후 결과 페이지 전용 컨트롤러 (`src/lib/dedicated/pay/logic/paymentResultPage.svelte.ts`)
 * - 굿즈 · 음반: `POST /api/payments/confirm`
 * - 공연 티켓 (`flow=ticket`): `POST /api/concerts/bookings/{bookingId}/confirm`
 */
export class PaymentResultController {
	status = $state<PaymentConfirmStatus>('confirming');
	payment = $state<PaymentView | null>(null);
	orderName = $state('');
	amount = $state<number | null>(null);
	orderRef = $state('');
	errorCode = $state<string | null>(null);
	errorMessage = $state<string | null>(null);
	isTicketFlow = $state(false);

	private ticketVenueName = $state('');
	private ticketSessionStartsAt = $state('');
	private ticketSeatLabels = $state<string[]>([]);
	private checkoutSummary = $state('');

	readonly receiptRows = $derived.by<PaymentReceiptRow[]>(() => {
		const rows: PaymentReceiptRow[] = [];
		if (this.orderRef) {
			rows.push({ label: '주문 번호', value: this.orderRef, mono: true });
		}
		if (this.isTicketFlow) {
			if (this.ticketSessionStartsAt) {
				rows.push({
					label: '공연 일시',
					value: this.formatDisplayDate(this.ticketSessionStartsAt)
				});
			}
			if (this.ticketVenueName) {
				rows.push({ label: '공연장', value: this.ticketVenueName });
			}
			if (this.ticketSeatLabels.length > 0) {
				rows.push({ label: '선택 좌석', value: this.ticketSeatLabels.join(', ') });
			}
		} else if (this.checkoutSummary) {
			rows.push({ label: '주문 상품', value: this.checkoutSummary });
		}
		if (this.payment?.method) {
			rows.push({ label: '결제 수단', value: this.payment.method });
		}
		const completedRaw = this.payment?.completedAt || this.payment?.requestedAt;
		if (completedRaw) {
			rows.push({ label: '결제 일시', value: this.formatDisplayDate(completedRaw) });
		}
		if (this.status === 'succeeded') {
			rows.push({ label: '결제 상태', value: '승인 완료' });
		}
		return rows;
	});

	private formatDisplayDate(raw: string): string {
		const d = new Date(raw);
		if (Number.isNaN(d.getTime())) {
			return raw.replace('T', ' ').slice(0, 16);
		}
		const yyyy = d.getFullYear();
		const mm = String(d.getMonth() + 1).padStart(2, '0');
		const dd = String(d.getDate()).padStart(2, '0');
		const hh = String(d.getHours()).padStart(2, '0');
		const min = String(d.getMinutes()).padStart(2, '0');
		return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
	}

	private lastQuery: PaymentResultQuery | null = null;
	private ticketBookingId: number | null = null;
	private ticketConcertId: number | null = null;
	private ticketSessionId: number | null = null;
	private retryableBookingId: number | null = null;
	private catalogOrderId: number | null = null;
	private purchasedCatalogTargets: Array<{
		targetType: 'GOODS' | 'PHYSICAL_ALBUM';
		targetId: number;
	}> = [];
	private syncedRecommenderKeys = new Set<string>();
	private confirmToken = 0;
	private isLeaving = false;
	private hasInvalidatedCatalog = false;
	private pendingPollTimer: ReturnType<typeof setTimeout> | null = null;
	private pendingPollDeadline = 0;

	private static readonly PENDING_POLL_INTERVAL_MS = 3_000;
	private static readonly PENDING_POLL_MAX_DURATION_MS = 120_000;

	private clearLocalCatalogCaches(): void {
		invalidateCatalogFeedCache();
		invalidateDetailPrefetch();
		goodsDetailState.clearCache();
		albumDetailState.clearCatalogCache();
		concertDetailState.clearCache();
		catalogFeed.triggerRefresh();
	}

	/**
	 * 결제 승인 완료 후 Keep-Alive 목록·상세 메모리 캐시를 일괄 무효화합니다.
	 * - 결제 전/승인 중 백그라운드 프리로드된 이전 재고·품절 응답을 폐기하고
	 *   목록 탭 복귀 시 `CatalogFeedController`가 최신 데이터를 즉시 재조회하도록 합니다.
	 */
	private invalidateCatalogAfterPayment(): void {
		if (this.hasInvalidatedCatalog) return;
		this.hasInvalidatedCatalog = true;
		this.clearLocalCatalogCaches();
	}

	/**
	 * 결제·예매 승인 직후 AI 추천 서버에 PURCHASE / BOOKING 피드백을 전송해
	 * 해당 상품·공연의 품절/예매 상태를 추천·인기 탭에 즉시 반영합니다.
	 * (완료 후 로컬 목록 캐시를 한 번 더 갱신해 빠른 화면 복귀 시에도 최신 상태를 보장)
	 */
	private syncPurchasedItemsWithRecommender(
		extraTargets?: Array<{
			targetType: 'GOODS' | 'PHYSICAL_ALBUM' | 'CONCERT';
			targetId: number;
			metricType: 'PURCHASE' | 'BOOKING';
		}>
	): void {
		const queue: Array<{
			targetType: 'GOODS' | 'PHYSICAL_ALBUM' | 'CONCERT';
			targetId: number;
			metricType: 'PURCHASE' | 'BOOKING';
		}> = [];

		if (extraTargets && extraTargets.length > 0) {
			queue.push(...extraTargets);
		} else if (this.isTicketFlow) {
			if (this.ticketConcertId !== null && this.ticketConcertId > 0) {
				queue.push({
					targetType: 'CONCERT',
					targetId: this.ticketConcertId,
					metricType: 'BOOKING'
				});
			}
		} else {
			for (const target of this.purchasedCatalogTargets) {
				queue.push({
					targetType: target.targetType,
					targetId: target.targetId,
					metricType: 'PURCHASE'
				});
			}
		}

		const uniqueToSend = queue.filter((item) => {
			if (!Number.isInteger(item.targetId) || item.targetId <= 0) return false;
			const key = `${item.metricType}:${item.targetType}:${item.targetId}`;
			if (this.syncedRecommenderKeys.has(key)) return false;
			this.syncedRecommenderKeys.add(key);
			return true;
		});

		if (uniqueToSend.length === 0) return;

		void Promise.allSettled(
			uniqueToSend.map((item) =>
				api(RECOMMENDER_API.feedback, {
					method: 'POST',
					body: JSON.stringify({
						target_type: item.targetType,
						target_id: item.targetId,
						metric_type: item.metricType,
						metric_value: 1
					})
				})
			)
		).then((results) => {
			if (results.some((r) => r.status === 'fulfilled')) {
				this.clearLocalCatalogCaches();
			}
		});
	}

	private clearPendingPollTimer(): void {
		if (this.pendingPollTimer !== null) {
			clearTimeout(this.pendingPollTimer);
			this.pendingPollTimer = null;
		}
	}

	cleanup = (): void => {
		this.confirmToken += 1;
		this.clearPendingPollTimer();
	};

	/**
	 * 결제 결과 페이지를 버튼으로 벗어날 때 `/payments/*` 이력을 히스토리에서 완전히 제거
	 * - intermediatePath가 있으면 `/payments/*` 자리를 안전 경로(예: `/mypage`)로 `replaceState` 이동한 뒤 목표 페이지로 push
	 *   -> 예매/주문 내역에서 뒤로가기 시 결제 완료나 토스 위젯이 아니라 마이페이지로 자연 복귀하며 앞으로 가기도 정상 유지
	 * - 없으면 `/payments/*` 자리를 목표 경로로 직접 `replaceState` 교체
	 */
	private leavePaymentResult = async (target: string, intermediatePath?: string): Promise<void> => {
		if (this.isLeaving) return;
		this.isLeaving = true;
		this.clearPendingPollTimer();

		if (intermediatePath) {
			await goto(intermediatePath, { replaceState: true, reset: false });
			await goto(target, { reset: false });
			return;
		}

		await goto(target, { replaceState: true, reset: false });
	};

	initialize = async (mode: PaymentResultMode, query: PaymentResultQuery): Promise<void> => {
		this.lastQuery = query;

		const parsedBookingId = query.bookingId ? Number(query.bookingId) : NaN;
		const parsedConcertId = query.concertId ? Number(query.concertId) : NaN;
		const parsedSessionId = query.sessionId ? Number(query.sessionId) : NaN;
		const ticketDraft = loadBookingPaymentDraft();
		const isTicket =
			query.flow === 'ticket' ||
			(Number.isInteger(parsedBookingId) && parsedBookingId > 0);

		this.isTicketFlow = isTicket;
		this.hasInvalidatedCatalog = false;
		this.purchasedCatalogTargets = [];
		this.syncedRecommenderKeys.clear();
		this.retryableBookingId = null;
		this.clearPendingPollTimer();
		this.ticketBookingId =
			Number.isInteger(parsedBookingId) && parsedBookingId > 0
				? parsedBookingId
				: (ticketDraft?.bookingId ?? null);
		this.ticketConcertId =
			Number.isInteger(parsedConcertId) && parsedConcertId > 0
				? parsedConcertId
				: (ticketDraft?.concertId ?? null);
		this.ticketSessionId =
			Number.isInteger(parsedSessionId) && parsedSessionId > 0
				? parsedSessionId
				: (ticketDraft?.sessionId ?? null);

		if (isTicket && ticketDraft) {
			this.catalogOrderId = null;
			this.ticketVenueName = ticketDraft.venueName ?? '';
			this.ticketSessionStartsAt = ticketDraft.sessionStartsAt ?? '';
			this.ticketSeatLabels = [...(ticketDraft.seatLabels ?? [])];
			this.checkoutSummary = '';
			this.orderName =
				ticketDraft.seatLabels.length > 1
					? `${ticketDraft.concertTitle} (${ticketDraft.seatLabels.length}매)`
					: `${ticketDraft.concertTitle} 티켓`;
		} else {
			const draft = loadCheckoutDraft();
			const queryOrderId = query.catalogOrderId ? Number(query.catalogOrderId) : NaN;
			const draftOrderId = draft?.pendingOrder?.orderId != null ? Number(draft.pendingOrder.orderId) : NaN;
			this.catalogOrderId =
				Number.isInteger(queryOrderId) && queryOrderId > 0
					? queryOrderId
					: Number.isInteger(draftOrderId) && draftOrderId > 0
						? draftOrderId
						: null;
			if (draft?.pendingOrder?.orderName) {
				this.orderName = draft.pendingOrder.orderName;
			}
			const items = draft?.items ?? [];
			const seenProducts = new Set<number>();
			for (const item of items) {
				const pid = Number(item.productId);
				if (!Number.isInteger(pid) || pid <= 0 || seenProducts.has(pid)) continue;
				seenProducts.add(pid);
				const targetType =
					String(item.productType || '').toUpperCase() === 'PHYSICAL_ALBUM'
						? 'PHYSICAL_ALBUM'
						: 'GOODS';
				this.purchasedCatalogTargets.push({ targetType, targetId: pid });
			}
			if (items.length === 1) {
				const it = items[0];
				this.checkoutSummary = it.optionName
					? `${it.productName} (${it.optionName}) × ${it.qty}`
					: `${it.productName} × ${it.qty}`;
			} else if (items.length > 1) {
				this.checkoutSummary = `${items[0].productName} 외 ${items.length - 1}건`;
			}
		}

		if (mode === 'fail') {
			this.status = 'failed';
			this.orderRef = query.orderId?.trim() ?? '';
			this.errorCode = query.code?.trim() || 'PAYMENT_FAILED';
			this.errorMessage =
				query.message?.trim() ||
				(this.errorCode ? ERROR_MESSAGES[this.errorCode] : null) ||
				'결제가 완료되지 않았습니다.';
			// 결제 실패·취소 복귀 시 티켓 좌석 선점 즉시 해제 (QA 2-1)
			if (isTicket && this.ticketBookingId !== null) {
				clearBookingPaymentDraft();
				void api(CONCERT_API.bookingCancel(this.ticketBookingId), { method: 'POST' }).catch(
					() => {}
				);
			}
			return;
		}

		if (isTicket) {
			await this.confirmTicketBooking(query);
		} else {
			await this.confirmPayment(query);
		}
	};

	retryConfirm = async (): Promise<void> => {
		if (!this.lastQuery) return;
		if (this.isTicketFlow) {
			// PAYMENT_PENDING / SEAT_LOCKED 상태에서는 confirm 재전송 없이 예매 조회 폴링만 수행 (QA 2-2)
			if (this.status === 'pending' && this.ticketBookingId !== null) {
				this.startTicketPendingPolling(this.ticketBookingId, this.confirmToken, true);
				return;
			}
			await this.confirmTicketBooking(this.lastQuery);
		} else {
			await this.confirmPayment(this.lastQuery);
		}
	};

	goToOrders = (): void => {
		const intermediatePath = isMobile.current
			? MYPAGE_ROUTE_PATH
			: this.isTicketFlow
				? '/concert'
				: '/artist';

		if (isMobile.current) {
			clearRememberedMyPageSection();
		}

		if (this.isTicketFlow) {
			const target = this.ticketBookingId
				? `${MYPAGE_SUB_ROUTES.ticket}?bookingId=${this.ticketBookingId}`
				: MYPAGE_SUB_ROUTES.ticket;
			void this.leavePaymentResult(target, intermediatePath);
			return;
		}
		const target = this.catalogOrderId
			? `${MYPAGE_SUB_ROUTES.order}?orderId=${this.catalogOrderId}`
			: MYPAGE_SUB_ROUTES.order;
		void this.leavePaymentResult(target, intermediatePath);
	};

	goToCart = (): void => {
		void this.leavePaymentResult(CART_ROUTE_PATH);
	};

	goToCheckout = (): void => {
		if (this.isTicketFlow && this.ticketConcertId !== null) {
			if (this.retryableBookingId !== null) {
				const base = buildBookingPayHref(this.ticketConcertId, this.ticketSessionId);
				const sep = base.includes('?') ? '&' : '?';
				void this.leavePaymentResult(`${base}${sep}resumeBookingId=${this.retryableBookingId}`);
				return;
			}
			void this.leavePaymentResult(
				buildBookingSeatHref(this.ticketConcertId, this.ticketSessionId)
			);
			return;
		}
		void this.leavePaymentResult(CHECKOUT_ROUTE_PATH);
	};

	goHome = (): void => {
		void this.leavePaymentResult(this.isTicketFlow ? '/concert' : '/artist');
	};

	private async confirmTicketBooking(query: PaymentResultQuery): Promise<void> {
		const paymentKey = query.paymentKey?.trim() ?? '';
		const orderId = query.orderId?.trim() ?? '';
		const parsedAmount = Number(query.amount);
		const bookingId = this.ticketBookingId;

		this.orderRef = orderId;
		this.amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;

		if (
			!bookingId ||
			!paymentKey ||
			!Number.isFinite(parsedAmount) ||
			parsedAmount <= 0
		) {
			this.status = 'failed';
			this.errorCode = 'INVALID_CALLBACK';
			this.errorMessage = '티켓 결제 승인에 필요한 정보가 올바르지 않습니다.';
			return;
		}

		const token = ++this.confirmToken;
		this.status = 'confirming';
		this.errorCode = null;
		this.errorMessage = null;

		try {
			const res = await api<BookingConfirmResponse>(
				CONCERT_API.bookingConfirm(bookingId),
				{
					method: 'POST',
					body: JSON.stringify({
						paymentKey,
						amount: parsedAmount
					})
				}
			);
			if (token !== this.confirmToken) return;

			if (res?.status === 'CONFIRMED' || res?.paymentStatus === 'APPROVED') {
				this.retryableBookingId = null;
				this.orderRef = res.pgOrderId || orderId || `#${bookingId}`;
				this.payment = {
					paymentId: bookingId,
					orderType: 'TICKET',
					orderRef: this.orderRef,
					amount: parsedAmount,
					status: 'APPROVED',
					completedAt: new Date().toISOString()
				};
				this.status = 'succeeded';
				this.trackTicketPurchase();
				clearBookingPaymentDraft();
				concertDetailState.bumpBookingRevision();
				this.invalidateCatalogAfterPayment();
				this.syncPurchasedItemsWithRecommender();
				if (
					this.ticketSeatLabels.length === 0 ||
					!this.ticketVenueName ||
					this.ticketConcertId === null
				) {
					void this.hydrateTicketBookingDetail(bookingId, token, this.ticketConcertId === null);
				}
				return;
			}

			// 카드 거절 등으로 승인 실패했지만 좌석 선점(PENDING)이 유지되고 새 pgOrderId가 발급된 경우 (QA 2-5)
			if (res?.status === 'PENDING') {
				const prevDraft = loadBookingPaymentDraft();
				const nextPgOrderId = res.pgOrderId?.trim() || orderId;
				if (this.ticketConcertId !== null && nextPgOrderId) {
					saveBookingPaymentDraft({
						bookingId,
						concertId: this.ticketConcertId,
						sessionId: this.ticketSessionId,
						concertTitle: prevDraft?.concertTitle || this.orderName || `공연 #${this.ticketConcertId}`,
						sessionStartsAt: this.ticketSessionStartsAt || prevDraft?.sessionStartsAt || '',
						venueName: this.ticketVenueName || prevDraft?.venueName || '',
						pgOrderId: nextPgOrderId,
						amount: parsedAmount,
						seatLabels:
							this.ticketSeatLabels.length > 0
								? [...this.ticketSeatLabels]
								: [...(prevDraft?.seatLabels ?? [])]
					});
					this.retryableBookingId = bookingId;
				}
				this.status = 'failed';
				this.errorCode = res.paymentStatus || 'PAYMENT_DECLINED';
				this.errorMessage =
					res.reason || '결제가 거절되었습니다. 기존 좌석 선점으로 다시 결제할 수 있습니다.';
				return;
			}

			this.retryableBookingId = null;
			clearBookingPaymentDraft();
			this.status = 'failed';
			this.errorCode =
				res?.status === 'EXPIRED' ? 'HOLD_EXPIRED' : res?.paymentStatus || 'PAYMENT_DECLINED';
			this.errorMessage =
				res?.status === 'EXPIRED'
					? ERROR_MESSAGES.HOLD_EXPIRED
					: res?.reason || '결제가 승인되지 않았습니다. 좌석을 다시 선택해 주세요.';
		} catch (err) {
			if (token !== this.confirmToken) return;
			const apiErr = err as { status?: number; code?: string } | null;
			const code = apiErr?.code ?? null;
			this.errorCode = code;

			if (code === 'ALREADY_PAID' || code === 'ALREADY_CONFIRMED') {
				this.retryableBookingId = null;
				this.status = 'succeeded';
				clearBookingPaymentDraft();
				concertDetailState.bumpBookingRevision();
				this.invalidateCatalogAfterPayment();
				void this.hydrateTicketBookingDetail(bookingId, token);
				return;
			}

			// 503 PAYMENT_PENDING / 409 SEAT_LOCKED -> confirm 재전송 없이 3초 폴링 (최대 2분, QA 2-2)
			if (
				code === 'PAYMENT_PENDING' ||
				code === 'SEAT_LOCKED' ||
				code === 'PG_PROCESSING' ||
				code === 'PG_UNAVAILABLE' ||
				apiErr?.status === 503
			) {
				this.status = 'pending';
				this.errorMessage =
					(code && ERROR_MESSAGES[code]) ||
					'결제 승인 결과를 확인하고 있습니다. 잠시만 기다려 주세요.';
				this.startTicketPendingPolling(bookingId, token, false);
				return;
			}

			console.error('Ticket booking confirm failed:', err);
			this.retryableBookingId = null;
			clearBookingPaymentDraft();
			this.status = 'failed';
			this.errorMessage =
				(code && ERROR_MESSAGES[code]) ||
				'티켓 결제 승인에 실패했습니다. 잠시 후 다시 시도해 주세요.';
		}
	}

	private startTicketPendingPolling(
		bookingId: number,
		token: number,
		immediate: boolean
	): void {
		this.clearPendingPollTimer();
		this.pendingPollDeadline = Date.now() + PaymentResultController.PENDING_POLL_MAX_DURATION_MS;
		if (immediate) {
			void this.pollTicketBookingStatus(bookingId, token);
			return;
		}
		this.pendingPollTimer = setTimeout(() => {
			this.pendingPollTimer = null;
			void this.pollTicketBookingStatus(bookingId, token);
		}, PaymentResultController.PENDING_POLL_INTERVAL_MS);
	}

	/** 티켓 결제 승인 성공 -> GA4 purchase (새로고침 뒤 ALREADY_CONFIRMED 는 보내지 않음) */
	private trackTicketPurchase(): void {
		trackGa('purchase', {
			order_type: 'TICKET',
			transaction_id: this.orderRef,
			concert_id: this.ticketConcertId ?? undefined,
			value: this.amount ?? undefined
		});
	}

	private async pollTicketBookingStatus(bookingId: number, token: number): Promise<void> {
		if (token !== this.confirmToken) return;

		try {
			const detail = await api<BookingDetailDto>(CONCERT_API.booking(bookingId));
			if (token !== this.confirmToken) return;

			if (detail?.status === 'CONFIRMED') {
				this.clearPendingPollTimer();
				this.retryableBookingId = null;
				this.applyTicketBookingDetail(detail, bookingId);
				this.status = 'succeeded';
				this.trackTicketPurchase();
				clearBookingPaymentDraft();
				concertDetailState.bumpBookingRevision();
				this.invalidateCatalogAfterPayment();
				this.syncPurchasedItemsWithRecommender();
				return;
			}

			if (detail?.status === 'CANCELLED' || detail?.status === 'EXPIRED') {
				this.clearPendingPollTimer();
				this.retryableBookingId = null;
				clearBookingPaymentDraft();
				this.status = 'failed';
				this.errorCode = detail.status === 'EXPIRED' ? 'HOLD_EXPIRED' : 'BOOKING_CANCELLED';
				this.errorMessage =
					detail.status === 'EXPIRED'
						? ERROR_MESSAGES.HOLD_EXPIRED
						: ERROR_MESSAGES.BOOKING_CANCELLED;
				return;
			}
		} catch {
			// 일시 조회 실패 시 2분 타임아웃 전까지 계속 폴링
		}

		if (Date.now() >= this.pendingPollDeadline) {
			this.clearPendingPollTimer();
			this.errorMessage =
				'결제 승인 확인이 지연되고 있습니다. 마이페이지 예매 내역에서 최종 상태를 확인해 주세요.';
			return;
		}

		this.pendingPollTimer = setTimeout(() => {
			this.pendingPollTimer = null;
			void this.pollTicketBookingStatus(bookingId, token);
		}, PaymentResultController.PENDING_POLL_INTERVAL_MS);
	}

	private async confirmPayment(query: PaymentResultQuery): Promise<void> {
		const paymentKey = query.paymentKey?.trim() ?? '';
		const orderId = query.orderId?.trim() ?? '';
		const parsedAmount = Number(query.amount);

		this.orderRef = orderId;
		this.amount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;

		if (!paymentKey || !orderId || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
			this.status = 'failed';
			this.errorCode = 'INVALID_CALLBACK';
			this.errorMessage = '결제 승인에 필요한 정보가 올바르지 않습니다.';
			return;
		}

		const token = ++this.confirmToken;
		this.status = 'confirming';
		this.errorCode = null;
		this.errorMessage = null;

		try {
			const res = await api<PaymentView>(PAYMENT_API.confirm, {
				method: 'POST',
				body: JSON.stringify({
					paymentKey,
					orderId,
					amount: parsedAmount
				})
			});
			if (token !== this.confirmToken) return;

			this.payment = res;
			this.amount = typeof res?.amount === 'number' ? res.amount : parsedAmount;
			this.orderRef = res?.orderRef || orderId;
			this.status = 'succeeded';
			trackGa('purchase', {
				order_type: 'GOODS',
				transaction_id: this.orderRef,
				value: this.amount
			});

			// 결제 성공 시 체크아웃 초안 정리 + 서버 장바구니 최신 상태 동기화 + 카탈로그 캐시 무효화 + AI 서버 실시간 재고 반영
			clearCheckoutDraft();
			this.invalidateCatalogAfterPayment();
			this.syncPurchasedItemsWithRecommender();
			void this.refreshCartState();
			if (!this.checkoutSummary || !this.orderName || this.purchasedCatalogTargets.length === 0) {
				void this.hydrateCatalogOrderDetail(this.catalogOrderId, orderId, token, true);
			}
		} catch (err) {
			if (token !== this.confirmToken) return;
			const code = (err as { code?: string })?.code ?? null;
			this.errorCode = code;

			if (code === 'ALREADY_CONFIRMED') {
				this.status = 'succeeded';
				clearCheckoutDraft();
				this.invalidateCatalogAfterPayment();
				void this.refreshCartState();
				void this.hydrateCatalogOrderDetail(this.catalogOrderId, orderId, token);
				return;
			}

			if (code === 'PG_PROCESSING' || code === 'PG_UNAVAILABLE' || code === 'PAYMENT_PENDING') {
				this.status = 'pending';
				this.errorMessage =
					(code && ERROR_MESSAGES[code]) || '결제 결과를 확인 중입니다. 잠시 후 다시 시도해 주세요.';
				return;
			}

			console.error('Payment confirm failed:', err);
			this.status = 'failed';
			this.errorMessage =
				(code && ERROR_MESSAGES[code]) ||
				'결제 승인에 실패했습니다. 카드 한도나 결제 정보를 확인해 주세요.';
		}
	}

	private applyTicketBookingDetail(detail: BookingDetailDto, bookingId: number): void {
		if (
			this.ticketConcertId === null &&
			typeof detail.concert?.id === 'number' &&
			detail.concert.id > 0
		) {
			this.ticketConcertId = detail.concert.id;
		}
		if (detail.pgOrderId) {
			this.orderRef = detail.pgOrderId;
		}
		if (typeof detail.totalPrice === 'number' && detail.totalPrice > 0) {
			this.amount = detail.totalPrice;
		}
		if (detail.concert?.venueName) {
			this.ticketVenueName = detail.concert.venueName;
		}
		if (detail.concert?.startsAt) {
			this.ticketSessionStartsAt = detail.concert.startsAt;
		}
		const seatLabels = Array.isArray(detail.seats)
			? detail.seats.map((s) => `${s.section ?? ''}구역 ${s.row ?? ''}열 ${s.number ?? ''}번`.trim())
			: [];
		if (seatLabels.length > 0) {
			this.ticketSeatLabels = seatLabels;
		}
		if (!this.orderName && detail.concert?.title) {
			this.orderName =
				seatLabels.length > 1
					? `${detail.concert.title} (${seatLabels.length}매)`
					: `${detail.concert.title} 티켓`;
		}
		if (!this.payment) {
			this.payment = {
				paymentId: bookingId,
				orderType: 'TICKET',
				orderRef: this.orderRef || `#${bookingId}`,
				amount: this.amount ?? 0,
				status: 'APPROVED',
				completedAt: detail.createdAt ?? undefined
			};
		}
	}

	private async hydrateTicketBookingDetail(
		bookingId: number,
		token: number,
		syncRecommender = false
	): Promise<void> {
		try {
			const detail = await api<BookingDetailDto>(CONCERT_API.booking(bookingId));
			if (token !== this.confirmToken || !detail) return;
			this.applyTicketBookingDetail(detail, bookingId);
			if (syncRecommender && this.ticketConcertId !== null) {
				this.syncPurchasedItemsWithRecommender();
			}
		} catch {
			// 상세 보강 실패 시 기존 표시 정보 유지
		}
	}

	private async hydrateCatalogOrderDetail(
		catalogOrderId: number | null,
		pgOrderId: string,
		token: number,
		syncRecommender = false
	): Promise<void> {
		try {
			if (catalogOrderId !== null) {
				const detail = await api<CatalogOrderDetailDto>(CATALOG_API.order(catalogOrderId));
				if (token !== this.confirmToken) return;
				if (detail) {
					if (detail.pgOrderId) this.orderRef = detail.pgOrderId;
					if (typeof detail.totalPrice === 'number' && detail.totalPrice > 0) {
						this.amount = detail.totalPrice;
					}
					const items = Array.isArray(detail.items) ? detail.items : [];
					if (syncRecommender && this.purchasedCatalogTargets.length === 0 && items.length > 0) {
						const fallbackTargets: Array<{
							targetType: 'GOODS';
							targetId: number;
							metricType: 'PURCHASE';
						}> = [];
						for (const it of items) {
							const pid = Number(it.productId);
							if (Number.isInteger(pid) && pid > 0) {
								fallbackTargets.push({
									targetType: 'GOODS',
									targetId: pid,
									metricType: 'PURCHASE'
								});
							}
						}
						if (fallbackTargets.length > 0) {
							this.syncPurchasedItemsWithRecommender(fallbackTargets);
						}
					}
					if (items.length === 1) {
						const it = items[0];
						const name = it.productName?.trim() || it.name?.trim() || `상품 #${it.productId ?? ''}`;
						const opt = it.optionName?.trim();
						const qty = it.qty ?? 1;
						this.checkoutSummary = opt ? `${name} (${opt}) × ${qty}` : `${name} × ${qty}`;
						if (!this.orderName) this.orderName = opt ? `${name} (${opt})` : name;
					} else if (items.length > 1) {
						const firstName =
							items[0]?.productName?.trim() || items[0]?.name?.trim() || '주문 상품';
						this.checkoutSummary = `${firstName} 외 ${items.length - 1}건`;
						if (!this.orderName) this.orderName = `${firstName} 외 ${items.length - 1}건`;
					}
					if (!this.payment && detail.createdAt) {
						this.payment = {
							paymentId: catalogOrderId,
							orderType: 'GOODS',
							orderRef: this.orderRef || pgOrderId || String(catalogOrderId),
							amount: this.amount ?? 0,
							status: 'APPROVED',
							completedAt: detail.createdAt
						};
					}
				}
			}

			if (!this.payment?.method) {
				const page = await api<{ items?: PaymentView[] }>(`${PAYMENT_API.me}?size=20`);
				if (token !== this.confirmToken) return;
				const matched = (page?.items ?? []).find(
					(p) =>
						(catalogOrderId !== null && p.orderRef === String(catalogOrderId)) ||
						(pgOrderId && p.orderRef === pgOrderId)
				);
				if (matched) {
					this.payment = matched;
				}
			}
		} catch {
			// 상세 보강 실패 시 기존 표시 정보 유지
		}
	}

	private async refreshCartState(): Promise<void> {
		try {
			const res = await api<CartViewDto>(CART_API.root);
			cartState.syncFromCartView(res);
		} catch {
			// 무시
		}
	}
}
