import type { Component } from 'svelte';

export type BookingPageComponent = Component<{ concertId: number }>;

let bookingPagePromise: Promise<BookingPageComponent> | null = null;
let loadedBookingPage: BookingPageComponent | null = null;

export function getLoadedBookingPage(): BookingPageComponent | null {
	return loadedBookingPage;
}

/**
 * 공연 예매 오버레이(BookingPage) 청크를 필요 시점 또는 유휴/호버 시점에 동적 프리로드합니다.
 */
export function preloadBookingPage(): Promise<BookingPageComponent> {
	if (loadedBookingPage) return Promise.resolve(loadedBookingPage);
	if (!bookingPagePromise) {
		bookingPagePromise = import('../BookingPage.svelte')
			.then((mod) => {
				loadedBookingPage = mod.default;
				return mod.default;
			})
			.catch((err) => {
				bookingPagePromise = null;
				throw err;
			});
	}
	return bookingPagePromise;
}
