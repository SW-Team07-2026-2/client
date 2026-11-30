import { createElement, useLayoutEffect, useRef } from "react";

export function Slot({ node, park }: { node: HTMLElement; park: HTMLElement }) {
    const host = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        host.current!.appendChild(node);
        return () => {
            park.appendChild(node);
        };
    }, [node, park]);

    return createElement("div", { ref: host, style: { display: "contents" } });
}