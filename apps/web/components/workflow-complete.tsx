"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BorderBeam } from "@/components/ui/border-beam-search";
import welcomeStyles from "./prototype-welcome.module.css";
import styles from "./workflow-complete.module.css";

export function WorkflowComplete({ company, onMenu, onProject }: {
  company: string;
  onMenu: () => void;
  onProject: () => void;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const previousFocus = document.activeElement;
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      window.requestAnimationFrame(() => {
        if (previousFocus instanceof HTMLElement && previousFocus !== document.body
          && previousFocus.isConnected && !previousFocus.closest("[inert]")) {
          previousFocus.focus({ preventScroll: true });
        } else {
          document.querySelector<HTMLElement>("main button:not(:disabled)")?.focus({ preventScroll: true });
        }
      });
    };
  }, []);

  return (
    <motion.div
      className={`${welcomeStyles.overlay} ${styles.overlay}`}
      role="dialog" aria-modal="true"
      aria-labelledby="workflow-complete-title" aria-describedby="workflow-complete-description"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : .35 }}
      onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); onProject(); }
        if (event.key === "Tab") {
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
          const first = buttons[0];
          const last = buttons.at(-1);
          const focused = document.activeElement;
          if (!buttons.includes(focused as HTMLButtonElement) || (event.shiftKey ? focused === first : focused === last)) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }
      }}
    >
      <section className={welcomeStyles.copy}>
        <p className={styles.eyebrow}>{company} · Complete</p>
        <h1 ref={titleRef} tabIndex={-1} id="workflow-complete-title" className={welcomeStyles.title}>You’ve seen the complete workflow.</h1>
        <div id="workflow-complete-description" className={welcomeStyles.description}>
          <p>You’ve just explored the full visualization of a local demonstration of a secure marketplace for AI services.</p>
          <p>The local prototype coordinates planning, hiring, risk, evidence, verification, escrow and reputation. The agents’ domain work and blockchain settlement are simulated.</p>
        </div>
        <div className={styles.actions}>
          <div className={styles.menuAction}>
            <BorderBeam size="line" colorVariant="colorful" theme="dark" duration={3.1} borderRadius={26} active={!reducedMotion}>
              <button type="button" className={welcomeStyles.continue} onClick={onMenu}><span>Back to menu</span></button>
            </BorderBeam>
          </div>
          <button type="button" className={styles.project} onClick={onProject}>Back to {company}</button>
        </div>
      </section>
    </motion.div>
  );
}
