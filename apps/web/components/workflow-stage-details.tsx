"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import type { WorkflowStageGuide } from "./workflow-stage-guides";
import styles from "./workflow-stage-details.module.css";

interface Props {
  openStages: readonly number[];
  stages: readonly { title: string }[];
  guides: readonly WorkflowStageGuide[];
  company: string;
  reworkSkipped: boolean;
  stageOrder?: readonly number[];
  onClose: (index: number) => void;
}

export function WorkflowStageDetails({ openStages, stages, guides, company, reworkSkipped, stageOrder, onClose }: Props) {
  const available = openStages.filter(index => guides[index] && (!stageOrder || stageOrder.includes(index)));
  const newest = available.at(-1) ?? 0;
  const [selected, setSelected] = useState(newest);
  const active = available.includes(selected) ? selected : newest;
  const bodyRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  useEffect(() => { setSelected(newest); }, [newest, openStages]);
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [active]);
  const guide = guides[active];
  const stage = stages[active];
  if (!available.length || !guide || !stage) return null;

  return (
    <aside className={`workflow-detail-stack ${styles.panel}`} aria-label="Detailed workflow guide">
      {available.length > 1 ? (
        <div className={styles.tabs} role="tablist" aria-label="Open stage descriptions">
          {available.map((index, position) => (
            <button
              key={index}
              ref={node => { if (node) tabRefs.current.set(index, node); else tabRefs.current.delete(index); }}
              type="button" role="tab" id={`stage-guide-tab-${index}`}
              aria-selected={active === index} aria-controls="stage-guide-content"
              tabIndex={active === index ? 0 : -1}
              onClick={() => setSelected(index)}
              onKeyDown={event => {
                const next = event.key === "ArrowRight" ? available[(position + 1) % available.length] : event.key === "ArrowLeft" ? available[(position - 1 + available.length) % available.length] : event.key === "Home" ? available[0] : event.key === "End" ? available.at(-1) : undefined;
                if (next === undefined) return;
                event.preventDefault(); setSelected(next); tabRefs.current.get(next)?.focus();
              }}
            >{stages[index]?.title}</button>
          ))}
        </div>
      ) : null}
      <section className={styles.document} id="stage-guide-content" role={available.length > 1 ? "tabpanel" : "region"} aria-labelledby={available.length > 1 ? `stage-guide-tab-${active}` : "stage-guide-title"}>
        <header className={styles.header}>
          <span className={styles.number}>{String(stageOrder ? stageOrder.indexOf(active) + 1 : active + 1 - (reworkSkipped && active > 12 ? 1 : 0)).padStart(2, "0")}</span>
          <div><span>{company} · Stage guide</span><h2 id="stage-guide-title">{stage.title}</h2></div>
          <button type="button" aria-label={`Close ${stage.title} description`} onClick={() => onClose(active)}><X size={17} strokeWidth={1.7} /></button>
        </header>
        <div className={styles.body} ref={bodyRef} tabIndex={0}>
          <p className={styles.summary}>{guide.summary}</p>
          <section className={styles.steps}>
            <h3>What happens in the backend</h3>
            <ol>{guide.steps.map((step, index) => (
              <li key={step.title}>
                <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h4>{step.title}</h4>
                  <p>{step.description}</p>
                  {step.substeps?.map((substep, subIndex) => (
                    <div className={styles.substep} key={substep.title}>
                      <h5>{index + 1}.{subIndex + 1} · {substep.title}</h5>
                      <p>{substep.description}</p>
                    </div>
                  ))}
                  {step.metrics ? (
                    <table className={styles.metrics}>
                      <caption>Same weights for every candidate</caption>
                      <thead><tr><th scope="col">Metric</th><th scope="col">Weight</th><th scope="col">What it measures</th></tr></thead>
                      <tbody>{step.metrics.map(metric => (
                        <tr key={metric.name}><th scope="row">{metric.name}</th><td>{metric.weight}%</td><td>{metric.description}</td></tr>
                      ))}</tbody>
                    </table>
                  ) : null}
                </div>
              </li>
            ))}</ol>
          </section>
          <section className={styles.output}><h3><ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" /> What is passed forward</h3><p>{guide.output}</p></section>
        </div>
      </section>
    </aside>
  );
}
