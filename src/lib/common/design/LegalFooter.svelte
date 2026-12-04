<script lang="ts">
	import { buildTermsHref } from '#lib/config/routes';
	import { CONTACT_EMAIL, CONTACT_MAILTO_HREF } from '#lib/config/site';

	interface Props {
		/** 정렬 (기본: center) */
		align?: 'start' | 'center';
		class?: string;
	}

	let { align = 'center', class: className = '' }: Props = $props();
</script>

<!-- 공용 미니 푸터: 이용약관 · 개인정보 처리방침 링크 + 저작권 표기 (순수 렌더링) -->
<footer class="legal-footer is-{align} {className}">
	<nav class="legal-links" aria-label="약관 및 정책">
		<a href={buildTermsHref('TOS')} data-sveltekit-reset="false">이용약관</a>
		<span class="legal-dot" aria-hidden="true">·</span>
		<a href={buildTermsHref('PRIVACY_POLICY')} data-sveltekit-reset="false">개인정보 처리방침</a>
	</nav>
	<small class="legal-meta">
		<span class="legal-email">{CONTACT_EMAIL}</span>
		<span class="legal-dot" aria-hidden="true">·</span>
		<span class="legal-copy">© INDIG</span>

	</small>
</footer>

<style>
	.legal-footer {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.4;
	}

	.legal-footer.is-center {
		align-items: center;
		text-align: center;
	}

	.legal-footer.is-start {
		align-items: flex-start;
		text-align: left;
	}

	.legal-links {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}

	.legal-links a,
	.legal-email {
		color: inherit;
		text-decoration: none;
		transition: color 0.16s ease;
	}

	.legal-links a:hover,
	.legal-links a:focus-visible{
		color: var(--fg);
		text-decoration: underline;
		text-underline-offset: 2px;
	}

	.legal-dot {
		opacity: 0.5;
	}

	.legal-meta {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
		font-size: inherit;
		opacity: 0.7;
	}

	.legal-footer.is-center .legal-meta {
		justify-content: center;
	}

	.legal-copy {
		font-size: inherit;
	}
</style>
