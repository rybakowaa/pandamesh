"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { getImageProps } from "next/image";
import { Check } from "lucide-react";
import { alloOutfitConcepts as concepts } from "./allo-outfit-concepts";
import styles from "./allo-work-scene.module.css";

export const alloWorkDuration = 10400;

const steps = ["Shape the shell covers", "Vary all ten outfits", "Draw the racing details", "Prepare the collection"];
const clamp = (value: number) => Math.min(1, Math.max(0, value));

const flightDuration = 1450;
const launchTime = (index: number) => 750 + index * 750;
const conceptImages = concepts.map((concept, index) => getImageProps({
  src: `/allo-snail-${String(index + 1).padStart(2, "0")}-v2.png`,
  alt: `${concept.name}: ${concept.angle} racing-snail outfit`,
  width: 192,
  height: 144,
}).props.src);

let artworkPreload: Promise<void> | undefined;
export function preloadAlloOutfits() {
  if (!artworkPreload) {
    artworkPreload = Promise.all(conceptImages.map(src => {
      const image = new window.Image();
      image.src = src;
      return image.decode().catch(() => { artworkPreload = undefined; });
    })).then(() => undefined);
  }
  return artworkPreload;
}

// Detailed scene artwork; the submission manifest remains a separate demo record.
export function OutfitSketch({ index }: { index: number }) {
  return <image href={conceptImages[index]} x="0" y="0" width="64" height="49" preserveAspectRatio="xMidYMid meet" />;
}

function DrawingRobot({ id }: { id: string }) {
  const asset = "/allo-designer-robot-standing-v2.png";
  const hand = "M158 455H240L316 637Q376 638 405 690L398 815Q355 869 240 847L156 796Z";
  const notebook = "M877 583L1125 634V918H805L808 776L852 654Z";
  return <svg viewBox="0 0 1254 1254" className={styles.robot} aria-hidden="true">
    <defs>
      <clipPath id={`${id}-body`}><path d={`M0 0H1254V1254H0Z ${hand} ${notebook}`} fillRule="evenodd" clipRule="evenodd" /></clipPath>
      <clipPath id={`${id}-hand`}><path d={hand} /></clipPath>
      <clipPath id={`${id}-book`}><path d={notebook} /></clipPath>
    </defs>
    <g className={styles.sway}>
      <image href={asset} width="1254" height="1254" clipPath={`url(#${id}-body)`} />
      <g transform="translate(-215 35) rotate(-8 940 740)">
        <g className={styles.book}><image href={asset} width="1254" height="1254" clipPath={`url(#${id}-book)`} /></g>
      </g>
      <g className={styles.ink} fill="none" stroke="#9a7087" strokeWidth="8" strokeLinecap="round">
        <path pathLength="1" d="M688 767C671 747 698 723 718 740C737 762 704 780 694 755C691 743 708 740 712 751M675 782Q718 799 750 778M742 778L748 762M750 777L761 768" />
      </g>
      <g transform="translate(145 -20)"><g className={styles.writing}><g transform="rotate(120 275 735)"><image href={asset} width="1254" height="1254" clipPath={`url(#${id}-hand)`} /></g></g></g>
    </g>
  </svg>;
}

export function AlloWorkScene({ elapsed, paused, complete }: { elapsed: number; paused: boolean; complete: boolean }) {
  const id = useId().replace(/:/g, "");
  const container = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const sheets = useRef<Array<SVGGElement | null>>([]);
  const flights = useRef<Animation[]>([]);
  const playback = useRef({ elapsed, paused });
  useLayoutEffect(() => {
    playback.current = { elapsed, paused };
    for (const animation of flights.current) {
      const current = Number(animation.currentTime ?? 0);
      const end = Number(animation.effect?.getComputedTiming().endTime ?? 0);
      if (paused) {
        if (animation.playState === "running") animation.pause();
      } else if (animation.playState === "paused" && current < end) {
        animation.play();
      }
      // Correct only a real timeline discontinuity (e.g. a background tab).
      // Ordinary 50 ms progress updates never reposition the moving sheets.
      if (!paused && animation.playState === "running" && Math.abs(current - elapsed) > 300) animation.currentTime = elapsed;
    }
  }, [elapsed, paused]);
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setNarrow((entry?.contentRect.width ?? 400) < 280));
    observer.observe(element);
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(media.matches);
    updateMotion();
    media.addEventListener("change", updateMotion);
    return () => { observer.disconnect(); media.removeEventListener("change", updateMotion); };
  }, []);
  const columns = narrow ? 2 : 5;
  const width = narrow ? 220 : 400;
  const height = narrow ? 595 : 410;
  const robotY = narrow ? 406 : 205;
  const robotSize = narrow ? 176 : 205;
  const robotX = (width - robotSize) / 2;
  const origin = { x: robotX + robotSize * .56, y: robotY + robotSize * .62 };
  useLayoutEffect(() => {
    // Let the browser sample flight transforms at the display refresh rate.
    // All ten illustrations stay mounted and decoded throughout the scene.
    const animations = sheets.current.flatMap((element, index) => {
      if (!element) return [];
      const x = (narrow ? 34 : 12) + (index % columns) * 76;
      const y = 10 + Math.floor(index / columns) * (narrow ? 79 : 91);
      const keyframes = Array.from({ length: 49 }, (_, frame) => {
        const progress = frame / 48;
        const position = reducedMotion ? 1 : progress;
        const centerX = origin.x + (x + 34 - origin.x) * position + Math.sin(position * Math.PI) * (index % 2 ? 14 : -14);
        const centerY = origin.y + (y + 37 - origin.y) * position;
        return { offset: progress, opacity: reducedMotion ? progress : clamp(progress * 5), transform: `translate(${centerX}px, ${centerY}px) rotate(${(1 - position) * (index % 2 ? 12 : -12)}deg) scale(${.2 + position * .8}) translate(-34px, -37px)` };
      });
      const animation = element.animate(keyframes, {
        duration: reducedMotion ? 1 : flightDuration,
        delay: launchTime(index) + (reducedMotion ? flightDuration : 0),
        easing: "cubic-bezier(.32, 0, .2, 1)", fill: "both",
      });
      animation.currentTime = playback.current.elapsed;
      if (playback.current.paused) animation.pause();
      return [animation];
    });
    flights.current = animations;
    return () => { animations.forEach(animation => animation.cancel()); flights.current = []; };
  }, [narrow, reducedMotion, columns, origin.x, origin.y]);
  const count = concepts.filter((_, index) => elapsed >= launchTime(index) + flightDuration).length;
  const doneSteps = Math.min(4, Math.floor(elapsed / (alloWorkDuration / 4)));
  return <section ref={container} className={`${styles.scene} ${paused ? styles.paused : ""}`} data-allo-stage="8" aria-label="Shellwear draws ten racing outfit concepts">
    <header className={styles.heading}><div><span>Shellwear’s sketchbook</span><h2>Drawing the racing collection</h2></div><p><strong>{count}</strong><span>/ 10 designs</span></p></header>
    <div className={styles.artboard}>
      <svg className={styles.canvas} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${count} of ten snail racing outfit sketches drawn; Shellwear is working in her notebook`}>
        <ellipse cx={width / 2} cy={height - 18} rx="43" ry="5" fill="#dfe5ea" opacity=".6" />
        <svg x={robotX} y={robotY} width={robotSize} height={robotSize} viewBox="0 0 1254 1254"><DrawingRobot id={id} /></svg>
        {concepts.map((concept, index) => {
          const x = (narrow ? 34 : 12) + (index % columns) * 76;
          const y = 10 + Math.floor(index / columns) * (narrow ? 79 : 91);
          return <g ref={element => { sheets.current[index] = element; }} key={concept.name} className={styles.sheet} data-concept={index + 1} data-landed={elapsed >= launchTime(index) + flightDuration} opacity="0" transform={`translate(${x} ${y})`}>
            <rect x="0" y="0" width="68" height="74" rx="6" fill="#fffefd" stroke="#dce2e7" strokeWidth=".9" />
            <path d="M52 0V10H68" fill="#f4f8fa" stroke="#dce2e7" strokeWidth=".7" />
            <g transform="translate(2 6)"><OutfitSketch index={index} /></g>
            <text x="8" y="61" fill="#34393d" fontSize="6.5" fontWeight="500">{concept.name}</text>
            <text x="8" y="68" fill="#818f99" fontSize="4.8">{concept.angle} · {concept.pose}</text>
          </g>;
        })}
      </svg>
    </div>
    <div className={styles.signature}><strong>Shellwear Studio</strong><span>{complete ? "All ten sketches are ready for the handoff" : "Sketching, refining, and drawing the next outfit…"}</span></div>
    <footer className={styles.footer}><ol>{steps.map((step, index) => <li key={step} className={index < doneSteps ? styles.done : index === doneSteps ? styles.current : ""}><span>{index < doneSteps ? <Check size={12} /> : index + 1}</span>{step}</li>)}</ol><div className={styles.progress} role="progressbar" aria-label="Collection progress" aria-valuemin={0} aria-valuemax={10} aria-valuenow={count}><span style={{ width: `${count * 10}%` }} /></div></footer>
  </section>;
}
