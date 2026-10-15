"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

export function CommitmentTree({ children }: { children: ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState("");

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const leaves = container.querySelector<HTMLElement>(".crypto-commitment-leaves");
    const root = container.querySelector<HTMLElement>(".crypto-submission-root");
    const cards = Array.from(container.querySelectorAll<HTMLElement>("article"));
    if (!leaves || !root || !cards.length) return;

    const measure = () => {
      // Layout coordinates stay stable while the surrounding workspace animates.
      const center = root.offsetLeft + root.offsetWidth / 2;
      const rootTop = root.offsetTop;
      const branches = cards.map((card, index) => {
        const left = index % 2 === 0;
        const x = leaves.offsetLeft + card.offsetLeft + (left ? card.offsetWidth - 1 : 1);
        const y = leaves.offsetTop + card.offsetTop + card.offsetHeight / 2;
        const reach = center - x;
        const joinY = Math.min(y + Math.abs(reach) * 1.25, rootTop - 8);
        // Horizontal at the card, vertical at the shared stem: no sharp joins.
        return {
          joinY,
          d: `M ${x} ${y} C ${x + reach * .65} ${y}, ${center} ${y + (joinY - y) * .35}, ${center} ${joinY}`,
        };
      });
      setPath(`${branches.map((branch) => branch.d).join(" ")} M ${center} ${Math.min(...branches.map((branch) => branch.joinY))} V ${rootTop + 1}`);
    };

    const observer = new ResizeObserver(measure);
    [container, leaves, root, ...cards].forEach((element) => observer.observe(element));
    measure();
    return () => observer.disconnect();
  }, []);

  return (
    <div className="crypto-commitment-diagram" ref={containerRef}>
      <svg className="crypto-root-branches" aria-hidden="true">
        <path d={path} />
      </svg>
      {children}
    </div>
  );
}
