import {
	CONCERT_REGION_OPTIONS,
	CONCERT_STATUS_OPTIONS,
	getGenreLabel
} from '#lib/common/type/filterOptions';

export type ConcertTicketStatus =
	| '예매중'
	| '매진임박'
	| '매진'
	| '오픈예정'
	| '판매전'
	| '판매중'
	| '판매종료';

export interface ConcertArtistSummaryDto {
	id: number;
	name: string;
	genre?: string | null;
}

export interface ConcertVenueSummaryDto {
	id?: number | null;
	name?: string | null;
	region?: string | null;
}

export interface ConcertSummaryDto {
	id: number;
	title: string;
	type?: string | null;
	genre?: string | null;
	artists?: ConcertArtistSummaryDto[] | null;
	startsAt?: string | null;
	lastStartsAt?: string | null;
	sessionId?: number | null;
	price?: number | null;
	saleStatus?: string | null;
	venue?: ConcertVenueSummaryDto | null;
	posterUrl?: string | null;
}

export interface CatalogConcert {
	id: number;
	title: string;
	artistName: string;
	genre?: string | null;
	dateText: string;
	venue: string;
	price?: number | null;
	status?: ConcertTicketStatus;
	posterUrl?: string | null;
	type?: string | null;
	region?: string | null;
}

const CONCERT_STATUS_LABEL_MAP: Record<string, ConcertTicketStatus> = Object.fromEntries(
	CONCERT_STATUS_OPTIONS.map((opt) => [opt.value, opt.label as ConcertTicketStatus])
);

const CONCERT_REGION_LABEL_MAP: Record<string, string> = Object.fromEntries(
	CONCERT_REGION_OPTIONS.map((opt) => [opt.value, opt.label])
);

function formatConcertDateText(iso?: string | null): string {
	if (!iso) return '';
	const trimmed = iso.trim();
	// 날짜 전용 문자열(YYYY-MM-DD)은 그대로 포맷, 시각 포함 ISO(UTC Z 등)는 KST로 변환
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
		return trimmed.replace(/-/g, '.');
	}
	const parsed = new Date(trimmed);
	if (Number.isNaN(parsed.getTime())) {
		return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10).replace(/-/g, '.') : trimmed;
	}
	const kst = new Date(parsed.getTime() + 9 * 60 * 60 * 1000);
	const y = kst.getUTCFullYear();
	const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
	const d = String(kst.getUTCDate()).padStart(2, '0');
	return `${y}.${m}.${d}`;
}

function formatConcertDateRange(startsAt?: string | null, lastStartsAt?: string | null): string {
	const start = formatConcertDateText(startsAt);
	const end = formatConcertDateText(lastStartsAt);
	if (start && end && end !== start) {
		return `${start} ~ ${end}`;
	}
	return start || end;
}

export function mapConcertSummary(item: ConcertSummaryDto): CatalogConcert {
	const artistNames = Array.isArray(item.artists)
		? item.artists.map((a) => a?.name?.trim()).filter((n): n is string => Boolean(n))
		: [];
	const regionLabel = item.venue?.region
		? CONCERT_REGION_LABEL_MAP[item.venue.region] ?? item.venue.region
		: '';
	const venueName = item.venue?.name?.trim() || regionLabel;
	const rawStatus = item.saleStatus?.trim() ?? '';
	const mappedStatus = rawStatus
		? (CONCERT_STATUS_LABEL_MAP[rawStatus] ?? (rawStatus as ConcertTicketStatus))
		: undefined;

	return {
		id: item.id,
		title: item.title ?? '',
		artistName: artistNames.join(', '),
		genre: item.genre ? getGenreLabel(item.genre) : null,
		dateText: formatConcertDateRange(item.startsAt, item.lastStartsAt),
		venue: venueName,
		price: typeof item.price === 'number' ? item.price : null,
		status: mappedStatus,
		posterUrl: item.posterUrl ?? null,
		type: item.type ?? null,
		region: item.venue?.region ?? null
	};
}

export function resolveConcertPosterUrl(concert: Pick<CatalogConcert, 'posterUrl'>): string {
	return concert.posterUrl?.trim() ?? '';
}
