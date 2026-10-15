"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, X } from "lucide-react";
import { unavailableCompanyRequests } from "./company-request-availability";
import styles from "./company-agents-entry.module.css";

interface CompanyTask {
  number: string;
  company: string;
  category: string;
  request: string;
}

const scenes: Record<string, { id: string; caption: string; image?: string }> = {
  BOOTS: { id: "boots", caption: "Cosmetics store" },
  Allo: { id: "allo", caption: "Sportswear", image: "/company-agents/allo-sportswear-v2.png" },
  "Medical Lab": { id: "northstar", caption: "Medical startup", image: "/company-agents/medical-lab-v1.png" },
  "Linden GmbH": { id: "vela", caption: "IT services", image: "/company-agents/linden-it-v3.png" },
  Kanso: { id: "kanso", caption: "Marketing agency", image: "/company-agents/kanso-marketing-v4.png" },
};

export function CompanyAgentsEntry({ tasks, onSelect, unavailableCompanies, noticeCompany, onDismissNotice }: {
  tasks: readonly CompanyTask[];
  onSelect: (task: CompanyTask) => void;
  unavailableCompanies: readonly string[];
  noticeCompany: string | null;
  onDismissNotice: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const transitionRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (transitionRef.current !== null) clearTimeout(transitionRef.current);
  }, []);

  function selectCompany(task: CompanyTask) {
    if (transitionRef.current !== null) return;
    if (unavailableCompanyRequests[task.company]) {
      onSelect(task);
      return;
    }
    setSelected(task.company);
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 440;
    transitionRef.current = setTimeout(() => onSelect(task), delay);
  }

  return (
    <section className={`${styles.entry} ${selected ? styles.choosing : ""}`} aria-labelledby="company-agents-title">
      <header className={styles.heading}>
        <h1 id="company-agents-title" tabIndex={-1}>Requests to resolve</h1>
        <p>Choose a company to open its request.</p>
      </header>

      <div className={styles.world} aria-label="Company agents">
        {tasks.map((task, index) => {
          const scene = scenes[task.company];
          if (!scene) return null;
          const unavailable = unavailableCompanies.includes(task.company);
          const notice = unavailableCompanyRequests[task.company];
          return (
            <div key={task.company} data-company={task.company} className={`${styles.company} ${styles[scene.id]} ${selected === task.company ? styles.selected : ""} ${unavailable ? styles.unavailable : ""} ${noticeCompany === task.company ? styles.noticeOpen : ""}`}>
            <button
              type="button"
              className={styles.companyButton}
              disabled={selected !== null}
              aria-label={notice ? `View ${task.company} request status` : `Open ${task.company} request: ${task.request}`}
              aria-expanded={notice ? noticeCompany === task.company : undefined}
              aria-controls={notice ? `company-notice-${scene.id}` : undefined}
              onClick={() => selectCompany(task)}
            >
              <span className={styles.art}>
                <Image
                  src={scene.image ?? `/company-agents/${scene.id}-v1.png`}
                  alt=""
                  width={1024}
                  height={1024}
                  sizes="(max-width: 560px) 32vw, (max-width: 900px) 24vw, (max-width: 1333px) 15vw, 200px"
                  loading="eager"
                  fetchPriority={index === 0 ? "high" : "auto"}
                  draggable={false}
                />
              </span>
              <span className={styles.caption}>
                <strong>{task.company}</strong>
                <span>{scene.caption}</span>
                <span className={`${styles.openRequest} ${!notice ? styles.availableRequest : ""}`}>{notice ? unavailable ? "Not available yet" : "View status" : "Open request"} <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" /></span>
              </span>
            </button>
            {noticeCompany === task.company && notice ? <aside id={`company-notice-${scene.id}`} className={styles.notice} aria-label={`${task.company} request status`}>
              <button type="button" className={styles.dismissNotice} onClick={onDismissNotice} aria-label="Close request status"><X size={15} /></button>
              <div role="status"><strong>{notice.title}</strong><p>{notice.message}</p></div>
              <div className={styles.alternatives}>{tasks.filter(option => option.company === "BOOTS" || option.company === "Allo").map(option => <button type="button" key={option.company} onClick={() => selectCompany(option)}>Open {option.company}<ArrowUpRight size={12} aria-hidden="true" /></button>)}</div>
            </aside> : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
