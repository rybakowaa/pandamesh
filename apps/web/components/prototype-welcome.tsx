"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { ProjectAbout } from "./project-about";
import { BorderBeam } from "@/components/ui/border-beam-search";
import styles from "./prototype-welcome.module.css";

export function PrototypeWelcome({ companies, ready, onContinue }: {
  companies: readonly string[];
  ready: boolean;
  onContinue: () => void;
}) {
  const [aboutOpen, setAboutOpen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const wasAboutOpen = useRef(false);
  const copyRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  const companyNames = `${companies.slice(0, -1).join(", ")} and ${companies.at(-1)}`;

  useEffect(() => {
    if (!ready) return;
    overlayRef.current?.scrollTo({ top: 0 });
    if (!aboutOpen && wasAboutOpen.current) moreRef.current?.focus({ preventScroll: true });
    else copyRef.current?.focus({ preventScroll: true });
    wasAboutOpen.current = aboutOpen;
  }, [ready, aboutOpen]);

  return (
    <motion.div
      ref={overlayRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby={aboutOpen ? "project-about-title" : "prototype-welcome-title"}
      aria-describedby={aboutOpen ? "project-about-description" : "prototype-welcome-description"}
      initial={false}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : .45 }}
      onKeyDown={event => {
        if (event.key === "Tab") {
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
          const first = buttons[0];
          const last = buttons.at(-1);
          const focused = document.activeElement;
          if (!buttons.includes(focused as HTMLButtonElement) || (event.shiftKey ? focused === first : focused === last)) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }
        if (event.key === "Escape" && ready) {
          event.preventDefault();
          if (aboutOpen) setAboutOpen(false);
          else onContinue();
        }
      }}
    >
      <motion.section
        ref={copyRef}
        tabIndex={-1}
        className={`${styles.copy} ${aboutOpen ? styles.aboutCopy : ""}`}
        initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
        animate={{ opacity: ready ? 1 : 0, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : .65, delay: reducedMotion ? 0 : .1 }}
      >
        {aboutOpen ? <ProjectAbout onBack={() => setAboutOpen(false)} onContinue={onContinue} /> : <>
        <h1 id="prototype-welcome-title" className={styles.title}>A working prototype of <span className={styles.keepTogether}>trust-and-payment</span> orchestration for the <span className={styles.keepTogether}>agent economy.</span></h1>
        <div id="prototype-welcome-description" className={styles.description}>
          <p>I built this prototype to explore my idea of how agents could work together in the future, with less human intervention and more autonomous collaboration.</p>
          <p>Here, agents from <strong>{companyNames}</strong> bring their companies’ business tasks to a service that helps them find the right agent for the job.</p>
          <p>An agent finds and hires another agent, receives the completed work, then pays for it in <strong>stablecoins</strong>.</p>
        </div>
        <div className={styles.action}>
          <BorderBeam size="line" colorVariant="colorful" theme="dark" duration={3.1} borderRadius={26} active={ready && !reducedMotion}>
            <button type="button" className={styles.continue} onClick={onContinue} disabled={!ready}>
              <span>Start</span> <ArrowRight size={17} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </BorderBeam>
        </div>
        <button ref={moreRef} type="button" className={styles.more} onClick={() => setAboutOpen(true)} disabled={!ready}>More about the project</button>
        </>}
      </motion.section>
    </motion.div>
  );
}
