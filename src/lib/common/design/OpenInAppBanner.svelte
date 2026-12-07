<script lang="ts">
	import { SquareArrowOutUpRightIcon } from '#lib/common/design/icon';

	interface Props {
		visible: boolean;
		/** 하단 네비게이션 바가 없는 경로(예: 첫 화면)에서는 바닥 여백을 좁힘 */
		hasBottomNav?: boolean;
		onOpen: () => void;
		onDismiss: () => void;
	}

	let { visible, hasBottomNav = true, onOpen, onDismiss }: Props = $props();
</script>

<!-- 모바일 웹 전용 "INDIG 앱으로 열기" 플로팅 배너 (순수 렌더링) -->
{#if visible}
	<aside
		class="open-in-app-dock"
		class:has-bottom-nav={hasBottomNav}
		aria-label="INDIG 앱으로 열기"
	>
		<div class="open-in-app-pill">
			<button type="button" class="open-in-app-action" onclick={onOpen}>
				<span class="open-in-app-badge" aria-hidden="true">INDIG</span>
				<span class="open-in-app-label">앱으로 열기</span>
				<SquareArrowOutUpRightIcon size={14} />
			</button>

			<button
				type="button"
				class="open-in-app-close"
				aria-label="앱으로 열기 배너 닫기"
				onclick={onDismiss}
			>
				<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</div>
	</aside>
{/if}

<style>
	.open-in-app-dock {
		position: fixed;
		left: 0;
		right: 0;
		bottom: calc(18px + env(safe-area-inset-bottom, 0px));
		z-index: 54;
		display: flex;
		justify-content: center;
		padding: 0 1rem;
		pointer-events: none;
	}

	.open-in-app-dock.has-bottom-nav {
		bottom: calc(var(--mobile-bottom-bar-height, 72px) + 12px + env(safe-area-inset-bottom, 0px));
	}

	.open-in-app-pill {
		pointer-events: auto;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.3rem 0.35rem 0.3rem 0.45rem;
		border-radius: 999px;
		border: var(--thin-border);
		background: var(--glass-bg);
		-webkit-backdrop-filter: var(--glass-filter);
		backdrop-filter: var(--glass-filter);
		box-shadow: 0 10px 28px color-mix(in srgb, var(--bg) 72%, transparent);
	}

	.open-in-app-action {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		height: 34px;
		padding: 0 0.65rem 0 0.35rem;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--white);
		font: inherit;
		font-size: 0.84rem;
		font-weight: var(--fw-semibold);
		letter-spacing: -0.01em;
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			transform 0.14s ease;
	}

	.open-in-app-action:active {
		transform: scale(0.97);
		background: color-mix(in srgb, var(--white) 10%, transparent);
	}

	.open-in-app-badge {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		height: 24px;
		padding: 0 0.5rem;
		border-radius: 999px;
		background: var(--white);
		color: var(--bg);
		font-size: 0.68rem;
		font-weight: var(--fw-extrabold);
		letter-spacing: 0.04em;
	}

	.open-in-app-label {
		white-space: nowrap;
	}

	.open-in-app-close {
		width: 30px;
		height: 30px;
		padding: 0;
		border: none;
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.16s ease,
			color 0.16s ease;
	}

	.open-in-app-close:hover,
	.open-in-app-close:active {
		background: color-mix(in srgb, var(--white) 10%, transparent);
		color: var(--white);
	}
</style>
