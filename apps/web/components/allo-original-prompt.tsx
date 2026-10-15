"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { alloDesignPrompt } from "./allo-design-plan";
import styles from "./allo-design-scene.module.css";

export function AlloOriginalPrompt({ onRead }: { onRead: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [pages, setPages] = useState([alloDesignPrompt]);
  const [page, setPage] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLParagraphElement>(null);
  const promptRef = useRef<HTMLElement>(null);
  const contentId = useId();

  useLayoutEffect(() => {
    if (!expanded) return;
    const content = contentRef.current;
    const measure = measureRef.current;
    if (!content || !measure) return;
    const paginate = () => {
      const words = alloDesignPrompt.match(/\S+\s*/g) ?? [];
      const result: string[] = [];
      let start = 0;
      while (start < words.length) {
        let low = start + 1;
        let high = words.length;
        let end = low;
        while (low <= high) {
          const middle = Math.floor((low + high) / 2);
          measure.textContent = words.slice(start, middle).join("");
          if (measure.getBoundingClientRect().height <= content.clientHeight - 2) {
            end = middle;
            low = middle + 1;
          } else high = middle - 1;
        }
        result.push(words.slice(start, end).join(""));
        start = end;
      }
      setPages(result);
      setPage(current => Math.min(current, result.length - 1));
    };
    paginate();
    const observer = new ResizeObserver(paginate);
    observer.observe(content);
    // The reader covers the scene, so its controls must not receive focus behind it.
    const scene = promptRef.current?.nextElementSibling;
    const wasInert = scene?.hasAttribute("inert");
    scene?.setAttribute("inert", "");
    return () => {
      observer.disconnect();
      if (!wasInert) scene?.removeAttribute("inert");
    };
  }, [expanded]);

  return <aside ref={promptRef} className={`${styles.prompt} ${expanded ? styles.promptReader : ""}`} aria-label="Original design prompt" onKeyDown={event => {
    if (event.key === "Escape") setExpanded(false);
  }}>
    <div className={styles.promptHeader}>
      <span>Original prompt · Allo</span>
      <button type="button" className={styles.promptToggle} aria-expanded={expanded} aria-controls={contentId} onClick={() => { if (!expanded) onRead(); setExpanded(value => !value); setPage(0); }}>
        {expanded ? "Less" : "More"}<span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
    </div>
    <div id={contentId} ref={contentRef} className={`${styles.promptContent} ${expanded ? styles.promptExpanded : styles.promptCollapsed}`}>
      <p>{expanded ? pages[page] : "10 snail racing outfits"}</p>
      {expanded ? <p ref={measureRef} className={styles.promptMeasure} aria-hidden="true" /> : null}
    </div>
    {expanded ? <nav className={styles.promptPagination} aria-label="Prompt pages">
      <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span role="status" aria-live="polite">{page + 1} / {pages.length}</span>
      <button type="button" disabled={page === pages.length - 1} onClick={() => setPage(value => value + 1)}>Next</button>
    </nav> : null}
  </aside>;
}
