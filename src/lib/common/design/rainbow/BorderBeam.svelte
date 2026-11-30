<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import { createElement, type ComponentProps } from "react";
  import { createRoot, type Root } from "react-dom/client";
  import { BorderBeam } from "border-beam";
  import { Slot } from "./Slot";

  type Props = Omit<ComponentProps<typeof BorderBeam>, "children" | "ref"> & {
    children: Snippet;
  };

  let { children, ...rest }: Props = $props();

  let target = $state<HTMLDivElement>();
  let park = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let root = $state.raw<Root>();

  onMount(() => {
    const created = createRoot(target!);
    root = created;
    return () => created.unmount();
  });

  $effect(() => {
    if (!root || !park || !content) return;

    // 중간의 display: contents 래퍼 때문에 실제 요소에서 radius를 직접 읽음
    const first = content.firstElementChild;
    const detected = first
      ? parseFloat(getComputedStyle(first).borderTopLeftRadius)
      : NaN;

    root.render(
      createElement(
        BorderBeam,
        {
          ...rest,
          borderRadius:
            rest.borderRadius ?? (Number.isFinite(detected) ? detected : undefined),
          style: $state.snapshot(rest.style),
        } as any,
        createElement(Slot, { node: content, park }),
      ),
    );
  });
</script>

<div bind:this={target} style="display: contents"></div>

<div bind:this={park} style="display: contents">
  <div bind:this={content} style="display: contents">{@render children()}</div>
</div>