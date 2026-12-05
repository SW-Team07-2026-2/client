const KO_INT_FORMAT = new Intl.NumberFormat('ko-KR');

/** 원화 금액 포맷 (예: 35000 -> "35,000원") */
export function formatWon(price?: number | null): string {
	if (typeof price !== 'number' || !Number.isFinite(price)) return '';
	return `${KO_INT_FORMAT.format(price)}원`;
}

/** 공연 가격 포맷 (0원 -> "무료", 그 외 반올림 후 "NN,NNN원") */
export function formatConcertPrice(price?: number | null): string {
	if (typeof price !== 'number' || !Number.isFinite(price)) return '';
	if (price === 0) return '무료';
	return formatWon(Math.round(price));
}

/** 원화 가격 범위 포맷 (예: "35,000원 ~ 55,000원") */
export function formatWonRange(minPrice?: number | null, maxPrice?: number | null): string {
	if (typeof minPrice !== 'number' || !Number.isFinite(minPrice)) return '';
	if (typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice > minPrice) {
		return `${KO_INT_FORMAT.format(minPrice)}원 ~ ${KO_INT_FORMAT.format(maxPrice)}원`;
	}
	return `${KO_INT_FORMAT.format(minPrice)}원`;
}
