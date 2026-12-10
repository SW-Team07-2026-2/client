/**
 * 백엔드 API 엔드포인트 중앙 설정
 * - 컴포넌트·컨트롤러 내 리터럴 API 경로 하드코딩을 방지합니다. (AGENTS.md §3)
 */

export const AUTH_API = {
	signup: '/api/auth/signup',
	refresh: '/api/auth/refresh',
	logout: '/api/auth/logout'
} as const;

export const MEMBER_API = {
	me: '/api/members/me',
	terms: '/api/members/terms',
	termsByCode: (code: string) => `/api/members/terms/${encodeURIComponent(code)}`,
	agreements: '/api/members/me/agreements',
	marketingAgreement: '/api/members/me/agreements/marketing',
	addresses: '/api/members/me/addresses',
	address: (id: number | string) => `/api/members/me/addresses/${id}`,
	addressDefault: (id: number | string) => `/api/members/me/addresses/${id}/default`,
	follows: '/api/members/follows',
	follow: (artistId: number | string) => `/api/members/follows/${artistId}`,
	notifications: '/api/members/notifications',
	notificationsBadge: '/api/members/notifications/badge',
	notificationsRead: '/api/members/notifications/read',
	collections: '/api/members/collections',
	collection: (id: number | string) => `/api/members/collections/${id}`
} as const;

export const CATALOG_API = {
	artists: '/api/catalog/artists',
	artist: (id: number | string) => `/api/catalog/artists/${id}`,
	artistSearch: '/api/catalog/search/artists',
	artistFollowing: '/api/catalog/following/artists',

	albums: '/api/catalog/albums',
	album: (id: number | string) => `/api/catalog/albums/${id}`,
	albumSearch: '/api/catalog/search/albums',
	albumFollowing: '/api/catalog/following/albums',
	physicalAlbumSearch: '/api/catalog/search/physical-albums',
	physicalAlbumFollowing: '/api/catalog/following/physical-albums',

	goods: '/api/catalog/goods',
	goodsSearch: '/api/catalog/search/goods',
	goodsFollowing: '/api/catalog/following/goods',

	products: '/api/catalog/products',
	product: (id: number | string) => `/api/catalog/products/${id}`,

	orders: '/api/catalog/orders',
	order: (id: number | string) => `/api/catalog/orders/${id}`,
	orderCancel: (id: number | string) => `/api/catalog/orders/${id}/cancel`
} as const;

export const CONCERT_API = {
	list: '/api/concerts',
	detail: (id: number | string) => `/api/concerts/${id}`,
	search: '/api/concerts/search',
	following: '/api/concerts/following',
	queue: (concertId: number | string) => `/api/concerts/${concertId}/queue`,
	queueStatus: (concertId: number | string) => `/api/concerts/${concertId}/queue/status`,
	seats: (concertId: number | string) => `/api/concerts/${concertId}/seats`,
	bookings: '/api/concerts/bookings',
	booking: (bookingId: number | string) => `/api/concerts/bookings/${bookingId}`,
	bookingConfirm: (bookingId: number | string) => `/api/concerts/bookings/${bookingId}/confirm`,
	bookingCancel: (bookingId: number | string) => `/api/concerts/bookings/${bookingId}/cancel`,
	bookingQr: (bookingId: number | string) => `/api/concerts/bookings/${bookingId}/entry-qr`
} as const;

export const CART_API = {
	root: '/api/cart',
	items: '/api/cart/items',
	item: (productId: number | string) => `/api/cart/items/${productId}`
} as const;

export const PAYMENT_API = {
	confirm: '/api/payments/confirm',
	me: '/api/payments/me'
} as const;

export type RecommenderTab = 'artists' | 'physical-albums' | 'goods' | 'concerts';
export type RecommenderTargetType = 'ARTIST' | 'CONCERT' | 'PHYSICAL_ALBUM' | 'GOODS';

export const RECOMMENDER_API = {
	recommend: (tab: RecommenderTab) => `/api/recommender/${tab}`,
	popular: (tab: RecommenderTab) => `/api/recommender/popular/${tab}`,
	similar: (targetType: RecommenderTargetType, itemId: number | string) =>
		`/api/recommender/similar/${targetType}/${itemId}`,
	onboardingSimilar: '/api/recommender/onboarding/similar',
	feedback: '/api/recommender/feedback'
} as const;
