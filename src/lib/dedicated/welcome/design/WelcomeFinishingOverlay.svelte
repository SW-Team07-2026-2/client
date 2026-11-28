<script lang="ts">
	import { fade } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { FdTitle } from '#lib/common';
</script>

<!-- 회원가입 완료 직후 로고 뷰 트랜지션용 풀스크린 오버레이 (순수 렌더링) -->
<div
	class="welcome-finishing-overlay"
	in:fade={{ duration: 420, delay: 140, easing: cubicOut }}
	out:fade={{ duration: 220, easing: cubicOut }}
	role="status"
	aria-live="polite"
	aria-label="회원가입 처리 중"
>
	<p class="finishing-label">Welcome to</p>
	<div class="finishing-logo-wrap">
		<FdTitle disconnectOnClick={false} lpPattern={false} />
	</div>
	<div class="finishing-loader" aria-hidden="true">
		<span class="spinner"></span>
	</div>
</div>

<style>
	.welcome-finishing-overlay {
		position: fixed;
		inset: 0;
		z-index: 80;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 2rem 1.25rem;
		box-sizing: border-box;
		background-color: var(--bg);
	}

	.finishing-label {
		margin: 0;
		font-size: clamp(1.2rem, 3.5vw, 2.2rem);
		font-weight: var(--fw-medium);
		color: var(--muted);
		letter-spacing: -0.02em;
		text-align: center;
		animation: finishingFadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.15s both;
	}

	.finishing-logo-wrap {
		view-transition-name: indig-logo;
		width: 100%;
		max-width: min(86vw, 42rem);
		aspect-ratio: 38 / 10;
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		margin-top: clamp(0.5rem, 1.5vh, 1.25rem);
		animation: finishingLogoPop 0.75s cubic-bezier(0.16, 1, 0.3, 1) 0.2s both;
	}

	.finishing-loader {
		margin-top: clamp(1.75rem, 4vh, 2.75rem);
		display: flex;
		align-items: center;
		justify-content: center;
		animation: finishingFadeUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) 0.38s both;
	}

	.spinner {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 2px solid color-mix(in srgb, var(--white) 16%, transparent);
		border-top-color: var(--white);
		animation: finishingSpin 0.8s linear infinite;
	}

	@keyframes finishingFadeUp {
		from {
			opacity: 0;
			transform: translateY(10px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes finishingLogoPop {
		from {
			opacity: 0;
			transform: scale(0.94);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@keyframes finishingSpin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
