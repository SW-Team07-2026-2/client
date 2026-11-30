import { goto } from '$app/navigation';
import { auth, clearSignupFlow, isSignupFlowActive } from '#lib/auth';
import { toast } from '#lib/common/logic';
import {
	checkSignupSession,
	loadCatalogArtists,
	loadOnboardingSimilarArtists,
	loadWelcomeTerms,
	submitWelcomeSignup,
	type ArtistItem,
	type TermsItem,
	type WelcomeAgreementsMap,
	type WelcomeStep
} from '../welcome';

/**
 * 웰컴(회원가입 온보딩) 페이지 전용 컨트롤러
 * - 가입 세션 검증, 초기 아티스트/약관 조회, 검색·선택·추가 로딩, G13 가입 완료 처리를 전담합니다.
 */
export class WelcomePageController {
	allowed = $state(false);
	artistsPassed = $state(false);
	termsList = $state<TermsItem[]>([]);
	agreements = $state<WelcomeAgreementsMap>({});

	artists = $state<ArtistItem[]>([]);
	catalogPage = $state(0);
	hasNextCatalog = $state(false);

	selectedIds = $state<string[]>([]);
	searchQuery = $state('');
	isLoadingMore = $state(false);
	isSubmitting = $state(false);
	isCompleting = $state(false);
	introDone = $state(false);

	get visibleArtists(): ArtistItem[] {
		const q = this.searchQuery.trim().toLowerCase();
		if (!q) return this.artists;
		return this.artists.filter(
			(a) => a.name.toLowerCase().includes(q) || a.genre?.toLowerCase().includes(q)
		);
	}

	/** 마운트 시 가입 세션 확인 및 초기 아티스트·약관 목록 병렬 로드 */
	init = async (): Promise<void> => {
		auth.captureXsrfFromUrl();

		if (await auth.checkAuth(false)) {
			await goto('/artist', { replaceState: true });
			return;
		}

		if (!isSignupFlowActive()) {
			clearSignupFlow();
			await goto('/', { replaceState: true });
			return;
		}

		const sessionStatus = await checkSignupSession();
		if (sessionStatus === 'EXPIRED') {
			clearSignupFlow();
			await goto('/', { replaceState: true });
			return;
		}

		this.allowed = true;

		try {
			const [catalogRes, fetchedTerms] = await Promise.all([
				loadCatalogArtists({ page: 0, size: 20 }),
				loadWelcomeTerms()
			]);

			this.artists = catalogRes.items;
			this.catalogPage = catalogRes.page;
			this.hasNextCatalog = catalogRes.hasNext;
			this.termsList = fetchedTerms;
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : '';
			toast.error(message || '온보딩 데이터를 불러오지 못했습니다.');
		}
	};

	/** 아티스트 선택 단계를 거치지 않고 ?step=terms로 직접 접근 시 되돌림 */
	enforceStepGuard = (step: WelcomeStep): void => {
		if (!this.allowed) return;
		if (step === 'terms' && (!this.artistsPassed || this.selectedIds.length === 0)) {
			void goto('/welcome?step=artists', { replaceState: true });
		}
	};

	toggleArtist = (artist: ArtistItem, _index: number, nextSelected: boolean): void => {
		if (!nextSelected) {
			this.selectedIds = this.selectedIds.filter((id) => id !== artist.id);
			return;
		}
		if (!this.selectedIds.includes(artist.id)) {
			this.selectedIds = [...this.selectedIds, artist.id];
			void this.appendSimilarArtistsFor(artist.id);
		}
	};

	private appendSimilarArtistsFor = async (artistId: string): Promise<void> => {
		const existingIds = this.artists.map((a) => a.id);
		const similar = await loadOnboardingSimilarArtists({
			artistId,
			excludeIds: existingIds,
			size: 3
		});
		if (similar.length === 0) return;
		const currentSet = new Set(this.artists.map((a) => a.id));
		const fresh = similar.filter((item) => !currentSet.has(item.id));
		if (fresh.length > 0) {
			this.artists = [...this.artists, ...fresh];
		}
	};

	addMoreArtists = async (): Promise<void> => {
		if (this.isLoadingMore || !this.hasNextCatalog) return;
		this.isLoadingMore = true;
		try {
			const existingIds = new Set(this.artists.map((a) => a.id));
			const next = await loadCatalogArtists({
				page: this.catalogPage + 1,
				size: 12
			});
			const fresh = next.items.filter((item) => !existingIds.has(item.id));
			if (fresh.length > 0) {
				this.artists = [...this.artists, ...fresh];
			}
			this.catalogPage = next.page;
			this.hasNextCatalog = next.hasNext;
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : '';
			toast.error(message || '아티스트를 더 불러오지 못했습니다.');
		} finally {
			this.isLoadingMore = false;
		}
	};

	proceedToTerms = (): void => {
		if (this.selectedIds.length === 0) return;
		this.artistsPassed = true;
		void goto('/welcome?step=terms');
	};

	backToArtists = (): void => {
		if (typeof window !== 'undefined' && window.history.length > 1) {
			window.history.back();
		} else {
			void goto('/welcome?step=artists');
		}
	};

	cancel = (): void => {
		clearSignupFlow();
		void goto('/', { replaceState: true });
	};

	submit = async (): Promise<void> => {
		if (this.isSubmitting) return;
		this.isSubmitting = true;
		this.isCompleting = true;

		try {
			await Promise.all([
				submitWelcomeSignup(this.selectedIds, this.termsList, this.agreements),
				new Promise((resolve) => setTimeout(resolve, 1300))
			]);

			await goto('/artist', { replaceState: true });
		} catch (err: unknown) {
			console.warn('G13 signup failed:', err);
			this.isCompleting = false;
			this.isSubmitting = false;

			const apiErr = err as { code?: string; message?: string } | null;
			const code = apiErr?.code;
			const message = apiErr?.message;

			if (code === 'TERMS_OUTDATED' || code === 'REQUIRED_AGREEMENT_MISSING') {
				toast.error(message || '약관이 변경되었어요. 다시 확인하고 동의해 주세요.');
				this.termsList = await loadWelcomeTerms();
				this.agreements = {};
			} else if (code === 'SIGNUP_EXPIRED' || code === 'SIGNUP_INVALID') {
				toast.error(message || '가입 시간이 지났어요. 다시 로그인해 주세요.');
				clearSignupFlow();
				setTimeout(() => {
					void goto('/', { replaceState: true });
				}, 1200);
			} else {
				toast.error(message || '가입 처리에 실패했어요. 잠시 후 다시 시도해 주세요.');
			}
		}
	};
}
