import { goto, preloadCode } from '$app/navigation';
import { auth, clearSignupFlow, isSignupFlowActive } from '#lib/auth';
import { toast } from '#lib/common/logic';
import {
	checkSignupSession,
	loadOnboardingSimilarArtists,
	loadWelcomeTerms,
	submitWelcomeSignup,
	type ArtistItem,
	type TermsItem,
	type WelcomeAgreementsMap,
	type WelcomeStep
} from '../welcome';
import { WelcomeArtistFeedController } from './welcomeArtistFeed.svelte';

/**
 * 웰컴(회원가입 온보딩) 페이지 전용 컨트롤러
 * - 가입 세션 검증, 초기 아티스트 피드(페이지네이션·검색)·약관 조회,
 *   아티스트 선택/유사 아티스트 확장, G13 가입 완료 처리를 전담합니다.
 */
export class WelcomePageController {
	readonly feed = new WelcomeArtistFeedController();

	allowed = $state(false);
	artistsPassed = $state(false);
	termsList = $state<TermsItem[]>([]);
	agreements = $state<WelcomeAgreementsMap>({});

	selectedIds = $state<string[]>([]);
	isSubmitting = $state(false);
	isCompleting = $state(false);
	introDone = $state(false);

	/** 유사 아티스트 확장을 이미 수행한 아티스트 ID 집합 (아티스트당 최초 1회만 확장) */
	private expandedSimilarIds = new Set<string>();

	/** 마운트 시 가입 세션 확인 및 초기 아티스트·약관 목록 병렬 로드 */
	init = async (): Promise<void> => {
		auth.captureXsrfFromUrl();

		const signupActive = isSignupFlowActive();
		if (signupActive) {
			// 가입 플로우 진입 시 인증 상태와 가입 세션을 병렬 확인해 워터폴 제거
			const [isAuthed, sessionStatus] = await Promise.all([
				auth.checkAuth(false),
				checkSignupSession()
			]);
			if (isAuthed) {
				await goto('/artist', { replaceState: true });
				return;
			}
			if (sessionStatus === 'EXPIRED') {
				clearSignupFlow();
				await goto('/', { replaceState: true });
				return;
			}
		} else {
			if (await auth.checkAuth(false)) {
				await goto('/artist', { replaceState: true });
				return;
			}
			clearSignupFlow();
			await goto('/', { replaceState: true });
			return;
		}

		this.allowed = true;

		try {
			const [, fetchedTerms] = await Promise.all([
				this.feed.loadInitial(),
				loadWelcomeTerms()
			]);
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

	/** 검색어 변경 핸들러 (WelcomeArtistFeedController에 위임) */
	handleSearchChange = (query: string): void => {
		this.feed.setSearchQuery(query);
	};

	/** 아티스트 선택/해제 및 클릭 위치 유사 아티스트 추천 확장 (검색 중 포함) */
	toggleArtist = (artist: ArtistItem, nextSelected: boolean): void => {
		if (!nextSelected) {
			this.selectedIds = this.selectedIds.filter((id) => id !== artist.id);
			return;
		}
		if (!this.selectedIds.includes(artist.id)) {
			this.selectedIds = [...this.selectedIds, artist.id];
			const fromSearch = this.feed.isSearching;
			if (fromSearch) {
				this.feed.recordSearchSelection(artist);
			}
			if (!this.expandedSimilarIds.has(artist.id)) {
				this.expandedSimilarIds.add(artist.id);
				void this.appendSimilarArtistsFor(artist, fromSearch);
			}
		}
	};

	/** 선택된 아티스트 전체 초기화 */
	resetSelection = (): void => {
		if (this.selectedIds.length === 0) return;
		this.selectedIds = [];
	};

	private appendSimilarArtistsFor = async (
		artist: ArtistItem,
		fromSearch: boolean
	): Promise<void> => {
		const existingIds = this.feed.items.map((a) => a.id);
		const similar = await loadOnboardingSimilarArtists({
			artistId: artist.id,
			excludeIds: existingIds,
			size: 3
		});
		if (similar.length > 0) {
			this.feed.insertSimilarArtistsAfter(artist, similar, fromSearch);
		}
	};

	proceedToTerms = (): void => {
		if (this.selectedIds.length === 0) return;
		this.artistsPassed = true;
		// 약관 단계 진입 시점부터 최종 이동 대상(/artist) 라우트 코드 청크를 백그라운드 프리로드
		void preloadCode('/(user)/artist').catch(() => {});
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
		void preloadCode('/(user)/artist').catch(() => {});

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

	dispose = (): void => {
		this.feed.dispose();
	};
}
