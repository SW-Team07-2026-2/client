<script module lang="ts">
	import type { BorderBeamProps } from 'border-beam';

	interface LoadedBeamDeps {
		createElement: typeof import('react').createElement;
		createRoot: typeof import('react-dom/client').createRoot;
		BorderBeam: typeof import('border-beam').BorderBeam;
	}

	let beamDepsPromise: Promise<LoadedBeamDeps> | null = null;
	let loadedBeamDeps: LoadedBeamDeps | null = null;

	/** 챗봇 오픈 등 상호작용 직전에 react/border-beam 청크를 비동기 선행 적재 (초기 번들 부하 0) */
	export function preloadBorderBeam(): Promise<LoadedBeamDeps> {
		if (loadedBeamDeps) return Promise.resolve(loadedBeamDeps);
		if (!beamDepsPromise) {
			beamDepsPromise = Promise.all([
				import('react'),
				import('react-dom/client'),
				import('border-beam')
			]).then(([reactMod, reactDomMod, beamMod]) => {
				loadedBeamDeps = {
					createElement: reactMod.createElement,
					createRoot: reactDomMod.createRoot,
					BorderBeam: beamMod.BorderBeam
				};
				return loadedBeamDeps;
			});
		}
		return beamDepsPromise;
	}
</script>

<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import type { Root } from 'react-dom/client';

	type Props = Omit<BorderBeamProps, 'children' | 'ref'> & {
		children: Snippet;
	};

	const UNITLESS_PROPS = new Set([
		'opacity',
		'zIndex',
		'fontWeight',
		'lineHeight',
		'flex',
		'flexGrow',
		'flexShrink',
		'order',
		'zoom',
		'scale'
	]);

	function serializeHostStyle(style?: BorderBeamProps['style']): string {
		const parts: string[] = ['position: relative;'];
		if (style) {
			for (const [key, val] of Object.entries(style)) {
				if (val === undefined || val === null) continue;
				const cssKey = key.startsWith('--')
					? key
					: key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
				const cssVal =
					typeof val === 'number' && val !== 0 && !UNITLESS_PROPS.has(key) && !key.startsWith('--')
						? `${val}px`
						: String(val);
				parts.push(`${cssKey}: ${cssVal};`);
			}
		}
		return parts.join(' ');
	}

	let { children, ...rest }: Props = $props();

	let hostEl = $state<HTMLDivElement | null>(null);
	let overlayTarget = $state<HTMLDivElement | null>(null);
	let deps = $state.raw<LoadedBeamDeps | null>(loadedBeamDeps);
	let root = $state.raw<Root | null>(null);
	let everActivated = $state(false);
	let detectedRadius = $state<number | undefined>(undefined);

	const hostStyle = $derived(serializeHostStyle(rest.style));
	const isActive = $derived(rest.active ?? true);

	$effect(() => {
		if (isActive && !everActivated) {
			everActivated = true;
		}
	});

	// active가 한 번이라도 켜지면 React/border-beam 청크를 비동기 로드 (초기 페이지 로드에서 완전 분리)
	$effect(() => {
		if (!everActivated || deps || typeof window === 'undefined') return;
		let cancelled = false;
		void preloadBorderBeam().then((loaded) => {
			if (!cancelled) {
				deps = loaded;
			}
		});
		return () => {
			cancelled = true;
		};
	});

	// overlayTarget이 준비되고 deps가 로드되면 React root를 한 번만 생성
	$effect(() => {
		if (!overlayTarget || !deps || root) return;
		const created = deps.createRoot(overlayTarget);
		root = created;
	});

	onDestroy(() => {
		root?.unmount();
		root = null;
	});

	$effect(() => {
		if (!root || !deps || !hostEl) return;

		let resolvedRadius = rest.borderRadius;
		if (resolvedRadius === undefined) {
			if (detectedRadius === undefined) {
				const first = hostEl.firstElementChild;
				const parsed = first ? parseFloat(getComputedStyle(first).borderTopLeftRadius) : NaN;
				detectedRadius = Number.isFinite(parsed) ? parsed : undefined;
			}
			resolvedRadius = detectedRadius;
		}

		// children은 Svelte DOM 제자리에 고정 유지(포커스 손실·DOM 텔레포트 0)하고,
		// BorderBeam의 순수 CSS 오버레이 레이어(::before/::after/[data-beam-bloom])만 동일 크기로 덮음
		root.render(
			deps.createElement(
				deps.BorderBeam,
				{
					...rest,
					borderRadius: resolvedRadius,
					style: {
						position: 'absolute',
						inset: 0,
						width: '100%',
						height: '100%',
						pointerEvents: 'none'
					}
				} as any,
				deps.createElement('div', {
					style: { width: '100%', height: '100%', pointerEvents: 'none' }
				})
			)
		);
	});
</script>

<div bind:this={hostEl} class="bb-host" style={hostStyle}>
	{@render children()}
	{#if everActivated}
		<div bind:this={overlayTarget} class="bb-overlay-anchor" aria-hidden="true"></div>
	{/if}
</div>

<style>
	.bb-host {
		isolation: isolate;
	}

	.bb-overlay-anchor {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
</style>
