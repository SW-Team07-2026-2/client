<script lang="ts">
	interface Props {
		/** 인코딩할 QR 문자열 (가공 없이 그대로 캔버스에 렌더링) */
		token: string;
		/** QR 캔버스 크기(px, 기본 216) */
		size?: number;
	}

	let { token, size = 216 }: Props = $props();

	let canvasEl = $state<HTMLCanvasElement | null>(null);
	let renderError = $state(false);

	$effect(() => {
		const el = canvasEl;
		const currentToken = token;
		const currentSize = size;
		if (!el || !currentToken) return;

		let cancelled = false;
		renderError = false;

		void import('qrcode')
			.then((QRCode) => {
				if (cancelled) return;
				return QRCode.toCanvas(el, currentToken, {
					width: currentSize,
					margin: 1,
					errorCorrectionLevel: 'M',
					color: {
						dark: '#070709',
						light: '#ffffff'
					}
				});
			})
			.catch((err) => {
				if (cancelled) return;
				console.error('Failed to render QR canvas:', err);
				renderError = true;
			});

		return () => {
			cancelled = true;
		};
	});
</script>

<!-- 공용 브라우저 로컬 캔버스 기반 QR 코드 렌더러 (외부 전송 없음, 순수 렌더링) -->
<div class="common-qr-box" style:width="{size}px" style:height="{size}px">
	{#if renderError}
		<p class="common-qr-fallback">QR을 그리지 못했습니다.</p>
	{:else}
		<canvas
			bind:this={canvasEl}
			class="common-qr-canvas"
			width={size}
			height={size}
			aria-label="공연 입장 QR 코드"
		></canvas>
	{/if}
</div>

<style>
	.common-qr-box {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.common-qr-canvas {
		display: block;
		border-radius: 8px;
	}

	.common-qr-fallback {
		margin: 0;
		font-size: 0.82rem;
		color: var(--bg);
		text-align: center;
	}
</style>
