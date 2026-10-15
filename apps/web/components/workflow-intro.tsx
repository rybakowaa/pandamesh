"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, MousePointer2, X } from "lucide-react";
import styles from "./workflow-intro.module.css";

export type WorkflowIntroStep = "waiting" | "workflow" | "planning" | "agents" | "workspace" | "done";

interface Props {
  step: "workflow" | "planning" | "agents" | "workspace";
  onNext: () => void;
  onDismiss: () => void;
}

export function WorkflowIntro({ step, onNext, onDismiss }: Props) {
  const cardRef = useRef<HTMLElement>(null);
  const [position, setPosition] = useState({ left: 300, top: 170, width: 330, path: "" });

  useLayoutEffect(() => {
    const list = document.querySelector<HTMLOListElement>(".workflow-stage-list");
    const target = step === "workspace" ? document.querySelector<HTMLElement>(".planning-workspace") : step === "agents" ? document.querySelector<HTMLElement>(".workflow-robot-main") : step === "planning" ? list?.querySelector<HTMLElement>("[data-stage-index='0']") : list;
    if (!list || !target) return;
    if (step === "planning") list.scrollTo({ top: 0, behavior: "smooth" });
    const measure = () => {
      const rail = list.getBoundingClientRect();
      const rect = step === "workspace"
        ? { left: target.offsetLeft, top: target.offsetTop, width: target.offsetWidth, height: target.offsetHeight, right: target.offsetLeft + target.offsetWidth, bottom: target.offsetTop + target.offsetHeight }
        : target.getBoundingClientRect();
      if (step === "workspace") {
        const beside = rect.left - rail.right > 390;
        const width = beside ? 330 : Math.min(330, rect.width);
        const left = beside ? rect.left - width - 90 : rect.left;
        const top = beside ? rect.top + 118 : rect.bottom + 52;
        const startX = beside ? left + width + 12 : left + width / 2;
        const startY = beside ? top + 56 : top - 12;
        const endX = beside ? rect.left - 8 : rect.left + rect.width / 2;
        const endY = beside ? rect.top + 145 : rect.bottom + 8;
        setPosition({ left, top, width, path: `M ${startX} ${startY} Q ${beside ? endX - 32 : startX} ${beside ? startY : endY + 24} ${endX} ${endY}` });
        return;
      }
      if (step === "agents") {
        const team = [...document.querySelectorAll<HTMLElement>(".workflow-robot")].map(robot => robot.getBoundingClientRect());
        const teamRight = Math.max(...team.map(robot => robot.right));
        const teamLeft = Math.min(...team.map(robot => robot.left));
        const beside = window.innerWidth - teamRight >= 380;
        const before = !beside && teamLeft - rail.right >= 300;
        if (before) {
          const width = Math.min(330, teamLeft - rail.right - 62);
          const left = teamLeft - width - 40;
          const top = Math.max(80, rect.top + 8);
          const endX = rect.left - 7;
          const endY = rect.top + rect.height * .42;
          setPosition({ left, top, width, path: `M ${left + width + 12} ${top + 80} Q ${endX - 24} ${top + 80} ${endX} ${endY}` });
          return;
        }
        const width = Math.min(330, window.innerWidth - rail.right - 42);
        const left = beside ? teamRight + 56 : Math.min(window.innerWidth - width - 20, Math.max(rail.right + 22, rect.left + rect.width / 2 - width / 2));
        const cardHeight = cardRef.current?.offsetHeight ?? 280;
        const top = beside ? Math.max(80, rect.top + 8) : Math.max(72, rect.top - cardHeight - 54);
        const endX = beside ? rect.right + 7 : rect.left + rect.width / 2;
        const endY = beside ? rect.top + rect.height * .42 : rect.top - 8;
        const startX = beside ? left - 12 : left + width / 2;
        const startY = beside ? top + 80 : top + cardHeight + 12;
        setPosition({ left, top, width, path: `M ${startX} ${startY} Q ${beside ? endX + 32 : startX} ${beside ? startY : endY - 26} ${endX} ${endY}` });
        return;
      }
      const compact = window.innerWidth < 700;
      const left = rail.right + (compact ? 22 : 104);
      const width = Math.min(330, window.innerWidth - left - 20);
      const top = step === "workflow" ? 168 : compact ? 156 : 112;
      const endX = rect.right + 7;
      const endY = step === "workflow" ? rect.top + Math.min(130, rect.height / 3) : rect.top + rect.height / 2;
      const startX = compact ? left + 24 : left - 12;
      const startY = compact ? top - 14 : top + 45;
      setPosition({ left, top, width, path: `M ${startX} ${startY} Q ${endX + 32} ${startY} ${endX} ${endY}` });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    if (cardRef.current) observer.observe(cardRef.current);
    window.addEventListener("resize", measure);
    list.addEventListener("scroll", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); list.removeEventListener("scroll", measure); };
  }, [step]);

  useEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onDismiss(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onDismiss, step]);

  useEffect(() => {
    if (step !== "workflow") return;
    const timer = window.setTimeout(onNext, 6500);
    return () => window.clearTimeout(timer);
  }, [step, onNext]);

  return (
    <div className={styles.intro}>
      <div className={styles.mist} aria-hidden="true" />
      <svg className={styles.arrow} aria-hidden="true">
        <defs><marker id="intro-arrowhead" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto"><path d="M 1 1 L 7 4.5 L 1 8" fill="none" stroke="currentColor" strokeWidth="1.5" /></marker></defs>
        <path key={step} className={styles.stroke} d={position.path} pathLength="1" markerEnd="url(#intro-arrowhead)" />
      </svg>
      <section ref={cardRef} className={styles.card} style={{ left: position.left, top: position.top, width: position.width }} tabIndex={-1} aria-labelledby="workflow-intro-title" aria-describedby="workflow-intro-copy">
        <button className={styles.close} type="button" onClick={onDismiss} aria-label="Skip introduction"><X size={17} /></button>
        <div key={step} className={styles.copy}>
          <span className={styles.step}>{step === "workflow" ? "1" : step === "planning" ? "2" : step === "agents" ? "3" : "4"} / 4</span>
          <h2 id="workflow-intro-title">{step === "workflow" ? "Your task, step by step" : step === "planning" ? "Take a closer look" : step === "agents" ? "Meet your agent team" : "Watch each stage unfold"}</h2>
          <p id="workflow-intro-copy">{step === "workflow" ? "These are the stages your task moves through, from the first plan to the final result." : step === "planning" ? "Double-click Planning to see what happens in this stage and how it works." : step === "agents" ? "The agent in the middle is your Manager. It coordinates the whole task, with two assistants helping along the way." : "This workspace shows the current stage in action: what the agents do, their progress and the result. It updates as your task moves through the list."}</p>
          {step === "planning" ? <span className={styles.hint}><MousePointer2 size={15} /> Double-click a stage to explore</span> : null}
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={step === "workspace" ? onDismiss : onNext}>{step === "workspace" ? "Got it" : "Next"}<ArrowRight size={15} /></button>
          {step !== "workspace" ? <button className={styles.skip} type="button" onClick={onDismiss}>Skip</button> : null}
        </div>
      </section>
    </div>
  );
}
