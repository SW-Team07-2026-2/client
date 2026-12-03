<script lang="ts">
	import FdButton from '#lib/common/design/fluid/FdButton.svelte';
	import type { WelcomeStep } from '../../welcome';

	interface Props {
		step: WelcomeStep;
		hasSelection: boolean;
		canSubmitTerms?: boolean;
		isSubmitting?: boolean;
		onReset?: () => void;
		onNext: () => void;
		onBack: () => void;
		onSubmitTerms: () => void;
	}

	let {
		step,
		hasSelection,
		canSubmitTerms = false,
		isSubmitting = false,
		onReset,
		onNext,
		onBack,
		onSubmitTerms
	}: Props = $props();

	const isTermsStep = $derived(step === 'terms');
	const isBarVisible = $derived(isTermsStep || hasSelection);
	const isPrimaryEnabled = $derived(
		isTermsStep ? canSubmitTerms && !isSubmitting : hasSelection && !isSubmitting
	);
	const isSecondaryEnabled = $derived(isTermsStep ? !isSubmitting : hasSelection && !isSubmitting);

	function handleSecondaryClick() {
		if (!isSecondaryEnabled) return;
		if (isTermsStep) {
			onBack();
		} else {
			onReset?.();
		}
	}

	function handlePrimaryClick() {
		if (!isPrimaryEnabled) return;
		if (isTermsStep) {
			onSubmitTerms();
		} else {
			onNext();
		}
	}
</script>

<!-- 컴팩트(900px 이하) 하단 액션 바: 아티스트 단계(초기화 · 다음으로) <-> 약관 단계(이전으로 · 시작하기) 부드러운 전환 (순수 렌더링) -->
<div
	class="mb-bottom-action-bar"
	aria-hidden={!isBarVisible}
	inert={!isBarVisible ? true : undefined}
>
	<div class="mb-bottom-inner" class:is-visible={isBarVisible}>
		<div class="mb-secondary-slot">
			<FdButton
				class="mb-secondary-btn"
				color="var(--surface)"
				hoverColor="var(--surface-2)"
				pressColor="var(--surface-3)"
				waveColor="var(--line-wave)"
				textColor="var(--fg)"
				disabled={!isSecondaryEnabled}
				onclick={handleSecondaryClick}
			>
				<span class="label-swap-box">
					<span class="label-swap-item" class:is-active={!isTermsStep} aria-hidden={isTermsStep}>
						초기화
					</span>
					<span class="label-swap-item" class:is-active={isTermsStep} aria-hidden={!isTermsStep}>
						이전으로
					</span>
				</span>
			</FdButton>
		</div>

		<div class="mb-primary-slot">
			<FdButton
				class="mb-primary-btn"
				fullWidth
				color={isPrimaryEnabled ? 'var(--white)' : 'var(--surface)'}
				hoverColor={isPrimaryEnabled ? 'var(--white-2)' : 'var(--surface)'}
				pressColor={isPrimaryEnabled ? 'var(--white-3)' : 'var(--surface)'}
				waveColor={isPrimaryEnabled ? 'var(--white)' : 'var(--surface-2)'}
				textColor={isPrimaryEnabled ? 'var(--bg)' : 'var(--muted)'}
				disabled={!isPrimaryEnabled}
				onclick={handlePrimaryClick}
			>
				<span class="label-swap-box">
					<span class="label-swap-item" class:is-active={!isTermsStep} aria-hidden={isTermsStep}>
						다음으로
					</span>
					<span class="label-swap-item" class:is-active={isTermsStep} aria-hidden={!isTermsStep}>
						{isSubmitting ? '처리 중...' : '시작하기'}
					</span>
				</span>
			</FdButton>
		</div>
	</div>
</div>

<style>
	.mb-bottom-action-bar {
		position: sticky;
		bottom: 0;
		z-index: 40;
		width: 100%;
		overflow: hidden;
		pointer-events: none;
		background: transparent;
	}

	.mb-bottom-inner {
		width: 100%;
		padding: 1rem var(--content-padding-x-mobile) calc(1rem + env(safe-area-inset-bottom, 0px));
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		opacity: 0;
		transform: translate3d(0, calc(100% + 16px), 0);
		will-change: transform, opacity;
		transition:
			transform 0.42s cubic-bezier(0.22, 1, 0.36, 1),
			opacity 0.32s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-bottom-inner.is-visible {
		opacity: 1;
		transform: translate3d(0, 0, 0);
	}

	.mb-secondary-slot {
		flex-shrink: 0;
	}

	.mb-primary-slot {
		flex: 1 1 auto;
		min-width: 0;
	}

	.mb-bottom-inner.is-visible :global(.fd-wrap) {
		pointer-events: auto;
	}

	.mb-bottom-inner :global(.fd-wrap) {
		margin: calc(-1 * var(--fd-i-inset, 0px));
		transition: opacity 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-bottom-inner :global(.fd-body) {
		transition: color 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-primary-slot :global(.fd-wrap.full-width) {
		width: auto;
	}

	.mb-bottom-inner :global(button.mb-secondary-btn) {
		height: 48px !important;
		padding: 0 1.2rem !important;
		font-size: 0.9rem !important;
		font-weight: var(--fw-semibold) !important;
		letter-spacing: -0.015em;
		white-space: nowrap;
		transition: color 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.mb-bottom-inner :global(button.mb-primary-btn) {
		height: 48px !important;
		font-size: 0.96rem !important;
		font-weight: var(--fw-bold) !important;
		letter-spacing: -0.015em;
		transition: color 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	/* 버튼 텍스트(초기화 <-> 이전으로, 다음으로 <-> 시작하기) 부드러운 크로스페이드/슬라이드 */
	.label-swap-box {
		display: inline-grid;
		place-items: center;
	}

	.label-swap-item {
		grid-column: 1;
		grid-row: 1;
		white-space: nowrap;
		opacity: 0;
		transform: translate3d(0, 7px, 0);
		transition:
			opacity 0.32s cubic-bezier(0.22, 1, 0.36, 1),
			transform 0.36s cubic-bezier(0.22, 1, 0.36, 1);
	}

	.label-swap-item.is-active {
		opacity: 1;
		transform: translate3d(0, 0, 0);
	}

	@media (prefers-reduced-motion: reduce) {
		.mb-bottom-inner,
		.mb-bottom-inner :global(.fd-wrap),
		.mb-bottom-inner :global(.fd-body),
		.mb-bottom-inner :global(button.mb-secondary-btn),
		.mb-bottom-inner :global(button.mb-primary-btn),
		.label-swap-item {
			transition: none;
		}
	}
</style>
