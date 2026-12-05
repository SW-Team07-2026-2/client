import { goto } from '$app/navigation';
import { api, fetchTermsList, type TermsCode, type TermsItem } from '#lib/auth';
import { MEMBER_API } from '#lib/config/endpoints';
import { buildTermsHref } from '#lib/config/routes';

/** 약관 탭 노출 순서 (서버 응답에 없는 코드는 제외) */
export const TERMS_TAB_ORDER: readonly TermsCode[] = [
	'TOS',
	'PRIVACY_POLICY',
	'PRIVACY',
	'MARKETING',
	'AGE14'
];

/** 약관 탭 짧은 라벨 (서버 title은 '~ 동의' 형태라 열람용으로 축약) */
export const TERMS_TAB_LABELS: Partial<Record<TermsCode, string>> = {
	TOS: '이용약관',
	PRIVACY_POLICY: '개인정보 처리방침',
	PRIVACY: '개인정보 수집·이용',
	MARKETING: '마케팅 수신',
	AGE14: '만 14세 확인'
};

export const DEFAULT_TERMS_CODE: TermsCode = 'TOS';

interface TermsByCodeResponse {
	termsId?: number;
	code?: TermsCode;
	version?: string;
	title?: string;
	content?: string;
	required?: boolean;
}

/** 세션 내 약관 목록 메모리 캐시 (재진입 시 0ms 즉시 표시) */
let cachedTermsItems: TermsItem[] | null = null;
let inFlightTermsLoad: Promise<TermsItem[]> | null = null;

async function fetchMergedTerms(force = false): Promise<TermsItem[]> {
	if (!force && cachedTermsItems) return cachedTermsItems;
	if (!force && inFlightTermsLoad) return inFlightTermsLoad;

	const promise = (async () => {
		const [list, privacyPolicy] = await Promise.all([
			fetchTermsList(),
			api<TermsByCodeResponse>(MEMBER_API.termsByCode('PRIVACY_POLICY')).catch(() => null)
		]);
		const merged = [...list];
		if (
			privacyPolicy &&
			typeof privacyPolicy.content === 'string' &&
			!merged.some((t) => t.code === 'PRIVACY_POLICY')
		) {
			merged.push({
				termsId: typeof privacyPolicy.termsId === 'number' ? privacyPolicy.termsId : -1,
				code: 'PRIVACY_POLICY',
				version: privacyPolicy.version?.trim() || '',
				title: privacyPolicy.title?.trim() || '개인정보 처리방침',
				content: privacyPolicy.content,
				required: Boolean(privacyPolicy.required)
			});
		}
		cachedTermsItems = merged;
		return merged;
	})().finally(() => {
		if (inFlightTermsLoad === promise) {
			inFlightTermsLoad = null;
		}
	});

	inFlightTermsLoad = promise;
	return promise;
}

/**
 * 약관 전문 열람 페이지 컨트롤러 (비로그인 공개: GET /api/members/terms + /api/members/terms/PRIVACY_POLICY)
 * - 약관 전문 및 법정 개인정보 처리방침 로드, URL(`?code=`) 기준 활성 탭 동기화
 */
export class TermsPageController {
	terms = $state<TermsItem[]>(cachedTermsItems ?? []);
	isLoading = $state(cachedTermsItems === null);
	errorMessage = $state<string | null>(null);
	requestedCode = $state<string | null>(null);

	readonly sortedTerms = $derived.by<TermsItem[]>(() => {
		const rank = (code: TermsCode) => {
			const idx = TERMS_TAB_ORDER.indexOf(code);
			return idx === -1 ? TERMS_TAB_ORDER.length : idx;
		};
		return [...this.terms].sort((a, b) => rank(a.code) - rank(b.code));
	});

	readonly activeTerm = $derived.by<TermsItem | null>(() => {
		const list = this.sortedTerms;
		if (list.length === 0) return null;
		const requested = this.requestedCode?.toUpperCase();
		return (
			list.find((t) => t.code === requested) ??
			list.find((t) => t.code === DEFAULT_TERMS_CODE) ??
			list[0]
		);
	});

	setRequestedCode = (code: string | null): void => {
		this.requestedCode = code;
	};

	load = async (force = false): Promise<void> => {
		if (!force && cachedTermsItems) {
			this.terms = cachedTermsItems;
			this.isLoading = false;
			this.errorMessage = null;
			return;
		}
		this.isLoading = true;
		this.errorMessage = null;
		try {
			this.terms = await fetchMergedTerms(force);
		} catch (err) {
			console.error('Failed to load terms:', err);
			this.errorMessage = '약관 내용을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
		} finally {
			this.isLoading = false;
		}
	};

	selectTerm = (code: TermsCode): void => {
		if (this.activeTerm?.code === code) return;
		this.requestedCode = code;
		void goto(buildTermsHref(code), { replaceState: true, reset: false });
	};
}
