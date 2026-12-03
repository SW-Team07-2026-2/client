import {
	api,
	auth,
	fetchTermsList,
	type TermsItem,
	type SignupAgreementInput,
	type SignupResult
} from '#lib/auth';
import { trackGa } from '#lib/common/logic/analytics';
import { CATALOG_API, RECOMMENDER_API } from '#lib/config/endpoints';

export interface ArtistItem {
	id: string;
	name: string;
	image: string;
	genre?: string;
}

export interface CatalogArtistDto {
	id: number;
	name: string;
	genres?: string[];
	genre?: string | null;
	debutYear?: number;
	profileUrl?: string | null;
}

export interface CatalogArtistPageResult {
	items: ArtistItem[];
	page: number;
	hasNext: boolean;
}

export type { TermsItem, SignupAgreementInput, SignupResult };

/** 웰컴(회원가입 온보딩) URL 단계 */
export type WelcomeStep = 'terms' | 'artists';

/** 약관 항목별 동의 상태 맵 */
export type WelcomeAgreementsMap = Record<number, boolean>;

function mapCatalogDtoToArtistItem(dto: CatalogArtistDto): ArtistItem {
	const genreText =
		Array.isArray(dto.genres) && dto.genres.length > 0
			? dto.genres.join(', ')
			: dto.genre?.trim() || undefined;

	return {
		id: String(dto.id),
		name: dto.name,
		image: dto.profileUrl?.trim() ?? '',
		genre: genreText
	};
}

interface RecommendedArtistEnvelope {
	data?: CatalogArtistDto;
}

function unwrapCatalogArtistEntries(
	raw: Array<RecommendedArtistEnvelope | CatalogArtistDto> | undefined
): ArtistItem[] {
	if (!Array.isArray(raw)) return [];
	return raw
		.map((entry) => {
			if (entry && typeof entry === 'object' && 'data' in entry && entry.data) {
				return entry.data;
			}
			return entry as CatalogArtistDto;
		})
		.filter((dto): dto is CatalogArtistDto => Boolean(dto && typeof dto.id === 'number'))
		.map(mapCatalogDtoToArtistItem);
}

/**
 * 기존 카탈로그 검색 API 가용 여부 확인 (추천 API 장애 시 안내 분기용)
 */
export async function checkCatalogSearchAvailable(): Promise<boolean> {
	try {
		await api<{ items?: CatalogArtistDto[] }>(`${CATALOG_API.artists}?page=0&size=1`);
		return true;
	} catch {
		return false;
	}
}

/**
 * 웰컴 온보딩 아티스트 목록 조회
 * - 미검색(q 없음): 인기순 추천 피드(GET /api/recommender/popular/artists) 전용 호출 (임의 카탈로그 폴백 금지)
 * - 검색(q 있음): 카탈로그 검색(GET /api/catalog/artists?q=...) 조회
 */
export async function loadCatalogArtists(options?: {
	page?: number;
	size?: number;
	q?: string;
}): Promise<CatalogArtistPageResult> {
	const page = options?.page ?? 0;
	const size = options?.size ?? 20;
	const trimmedQuery = options?.q?.trim() ?? '';

	const params = new URLSearchParams({
		page: String(page),
		size: String(size)
	});

	if (!trimmedQuery) {
		const res = await api<{
			items?: Array<RecommendedArtistEnvelope | CatalogArtistDto>;
			page?: number;
			size?: number;
			hasNext?: boolean;
			degraded?: boolean;
		}>(`${RECOMMENDER_API.popular('artists')}?${params.toString()}`);

		if (res?.degraded) {
			throw new Error('RECOMMENDER_UNAVAILABLE');
		}

		const items = unwrapCatalogArtistEntries(res?.items);
		if (page === 0 && items.length === 0) {
			throw new Error('RECOMMENDER_UNAVAILABLE');
		}

		return {
			items,
			page: typeof res?.page === 'number' ? res.page : page,
			hasNext: Boolean(res?.hasNext)
		};
	}

	params.set('q', trimmedQuery);
	const res = await api<{
		items: CatalogArtistDto[];
		page: number;
		size: number;
		hasNext: boolean;
	}>(`${CATALOG_API.artists}?${params.toString()}`);

	const items = Array.isArray(res?.items) ? res.items : [];
	return {
		items: items.map(mapCatalogDtoToArtistItem),
		page: res?.page ?? page,
		hasNext: Boolean(res?.hasNext)
	};
}

/**
 * 온보딩 밴드 체인 유사 아티스트 추천 (GET /api/recommender/onboarding/similar)
 * - 실패/미연동 시 빈 배열 반환 (기존 온보딩 흐름에 영향 없음)
 */
export async function loadOnboardingSimilarArtists(options: {
	artistId: string | number;
	excludeIds?: string[];
	size?: number;
}): Promise<ArtistItem[]> {
	try {
		const params = new URLSearchParams({
			artistId: String(options.artistId),
			size: String(options.size ?? 3)
		});
		const exclude = (options.excludeIds ?? []).filter(Boolean);
		if (exclude.length > 0) {
			params.set('exclude', exclude.join(','));
		}
		const res = await api<{ items?: CatalogArtistDto[] }>(
			`${RECOMMENDER_API.onboardingSimilar}?${params.toString()}`
		);
		const items = Array.isArray(res?.items) ? res.items : [];
		return items.map(mapCatalogDtoToArtistItem);
	} catch {
		return [];
	}
}

/**
 * v2 GET /api/auth/signup — SIGNUP 쿠키 유효성 서버 검증
 */
export async function checkSignupSession(): Promise<'VALID' | 'EXPIRED' | 'UNKNOWN'> {
	try {
		const res = await fetch(`${auth.apiBaseUrl}/api/auth/signup`, {
			method: 'GET',
			credentials: 'include'
		});
		const body = await res.json().catch(() => null);
		auth.captureXsrfFromResponse(res, body);

		if (res.ok) return 'VALID';
		if (res.status === 401) return 'EXPIRED';
		return 'UNKNOWN';
	} catch {
		return 'UNKNOWN';
	}
}

/**
 * M24 GET /api/members/terms 약관 목록 조회
 * - 응답 헤더의 X-XSRF-TOKEN도 api() 래퍼가 자동 캡처
 */
export async function loadWelcomeTerms(): Promise<TermsItem[]> {
	const items = await fetchTermsList();
	return Array.isArray(items) ? items : [];
}

/**
 * 약관 체크 상태 맵을 G13 POST /api/auth/signup 요청 페이로드로 변환
 */
export function buildAgreementPayload(
	termsList: TermsItem[],
	agreements: WelcomeAgreementsMap
): SignupAgreementInput[] {
	return termsList.map((term) => ({
		termsId: term.termsId,
		agreed: Boolean(agreements[term.termsId])
	}));
}

/**
 * 선택된 아티스트 문자열 ID 배열을 G13 요청용 숫자 ID 배열로 변환
 */
export function parseArtistIds(selectedIds: string[]): number[] {
	return selectedIds
		.map((id) => Number(id))
		.filter((num) => Number.isInteger(num) && num > 0);
}

/**
 * G13 POST /api/auth/signup 최종 가입 완료 호출 래퍼
 */
export async function submitWelcomeSignup(
	selectedIds: string[],
	termsList: TermsItem[],
	agreements: WelcomeAgreementsMap
): Promise<SignupResult> {
	const artistIds = parseArtistIds(selectedIds);
	const agreementPayloads = buildAgreementPayload(termsList, agreements);
	const result = await auth.signup(artistIds, agreementPayloads);
	trackGa('sign_up', { method: 'kakao' });
	return result;
}
