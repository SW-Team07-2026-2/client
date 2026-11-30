<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import { createElement, type ComponentProps } from "react";
  import { createRoot, type Root } from "react-dom/client";
  import { DistortionWave, type DistortionWaveHandle } from "distortion-waves";
  import { Slot } from "./Slot";
  import { captureWithBorders } from "./capture";

  type WaveProps = Omit<
    ComponentProps<typeof DistortionWave>,
    "children" | "revealedContent" | "overlay" | "ref"
  >;
  type Props = WaveProps & {
    children: Snippet;
    revealedContent?: Snippet;
    overlay?: Snippet;
  };

  let { children, revealedContent, overlay, ...rest }: Props = $props();

  let target = $state<HTMLDivElement>();
  let park = $state<HTMLDivElement>();
  let front = $state<HTMLDivElement>();
  let back = $state<HTMLDivElement>();
  let top = $state<HTMLDivElement>();
  let root = $state.raw<Root>();
  let handle: DistortionWaveHandle | null = null;

  const setHandle = (value: DistortionWaveHandle | null) => {
    handle = value;
  };

  onMount(() => {
    const created = createRoot(target!);
    root = created;
    return () => created.unmount();
  });

  $effect(() => {
    if (!root || !park || !front) return;
    const holder = park;
    const slot = (node?: HTMLDivElement) =>
      node ? createElement(Slot, { node, park: holder }) : undefined;

    root.render(
      createElement(DistortionWave, {
        ...rest,
        capture: rest.capture ?? captureWithBorders, // 추가
        // $state 객체의 내부 값이 바뀌어도 반영되도록 복사
        waveStyle: $state.snapshot(rest.waveStyle),
        ref: setHandle,
        children: slot(front),
        revealedContent: slot(back),
        overlay: slot(top),
      } as any),
    );
  });

  export function play(...args: Parameters<DistortionWaveHandle["play"]>) {
    return handle?.play(...args);
  }
  export function reverse() {
    return handle?.reverse();
  }
  export function reset() {
    return handle?.reset();
  }
  export function prepare() {
    return handle?.prepare();
  }
</script>

<div bind:this={target} style="display: contents"></div>

<div bind:this={park} hidden>
  <div bind:this={front} style="display: contents">{@render children()}</div>
  {#if revealedContent}
    <div bind:this={back} style="display: contents">{@render revealedContent()}</div>
  {/if}
  {#if overlay}
    <div bind:this={top} style="display: contents">{@render overlay()}</div>
  {/if}
</div>