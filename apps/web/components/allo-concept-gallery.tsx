"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ArrowUpRight, FileImage, X } from "lucide-react";
import { alloOutfitConcepts } from "./allo-outfit-concepts";
import styles from "./allo-concept-gallery.module.css";

function Gallery({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current!;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog ref={dialogRef} className={styles.gallery} aria-labelledby="allo-gallery-title" onClose={event => {
      // Ignore a queued close event if the effect has already reopened the dialog.
      if (!event.currentTarget.open) onClose();
    }}>
      <header className={styles.galleryHeader}>
        <div><span>ALLO · SHELLWEAR STUDIO</span><h2 id="allo-gallery-title">Ten little racers.</h2><p>The complete outfit collection</p></div>
        <button type="button" className={styles.close} onClick={() => dialogRef.current?.close()} aria-label="Close design collection" autoFocus><X size={22} /></button>
      </header>
      <div className={styles.grid}>
        {alloOutfitConcepts.map((concept, index) => (
          <figure className={styles.card} key={concept.name} style={{ "--card-delay": `${index * 65}ms` } as CSSProperties}>
            <Image src={`/allo-snail-${String(index + 1).padStart(2, "0")}-v2.png`} alt={`${concept.name}: ${concept.angle} racing-snail outfit, ${concept.pose.toLowerCase()} pose`} width={512} height={384} sizes="(max-width: 379px) 90vw, (max-width: 699px) 46vw, (max-width: 1099px) 30vw, 240px" loading="eager" />
            <figcaption><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{concept.name}</strong><small>{concept.angle} · {concept.pose}</small></div></figcaption>
          </figure>
        ))}
      </div>
    </dialog>, document.body,
  );
}

export function AlloConceptGallery() {
  const [open, setOpen] = useState(false);
  const [viewed, setViewed] = useState(false);
  return <>
    <button type="button" className={`${styles.trigger} ${!viewed ? styles.inviting : ""}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setViewed(true); setOpen(true); }}>
      <FileImage aria-hidden="true" /><strong>10 concepts</strong><span>PNG · varied views &amp; poses</span>
      <span className={styles.hint}>Click to view all 10 <ArrowUpRight size={13} aria-hidden="true" /></span>
    </button>
    {open ? <Gallery onClose={() => setOpen(false)} /> : null}
  </>;
}
