"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

interface AnimatedGradientBackgroundProps {
  className?: string;
  children?: ReactNode;
  intensity?: "subtle" | "medium" | "strong";
}

interface Beam {
  x: number;
  y: number;
  width: number;
  length: number;
  angle: number;
  speed: number;
  opacity: number;
  hue: number;
  pulse: number;
  pulseSpeed: number;
}

function createBeam(width: number, height: number): Beam {
  const angle = -35 + Math.random() * 10;
  return {
    x: Math.random() * width * 1.5 - width * 0.25,
    y: Math.random() * height * 1.5 - height * 0.25,
    width: 30 + Math.random() * 60,
    length: height * 2.5,
    angle,
    speed: 0.6 + Math.random() * 1.2,
    opacity: 0.12 + Math.random() * 0.16,
    hue: 190 + Math.random() * 70,
    pulse: Math.random() * Math.PI * 2,
    pulseSpeed: 0.02 + Math.random() * 0.03,
  };
}

export function BeamsBackground({
  className,
  children,
  intensity = "strong",
}: AnimatedGradientBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beamsRef = useRef<Beam[]>([]);
  const animationFrameRef = useRef<number>(0);
  const reducedMotion = useReducedMotion();
  const minimumBeams = 20;

  const opacityMap = {
    subtle: 0.7,
    medium: 0.85,
    strong: 1,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const canvasElement: HTMLCanvasElement = canvas;
    const drawingContext: CanvasRenderingContext2D = ctx;

    let viewportWidth = window.innerWidth;
    let viewportHeight = window.innerHeight;

    function resetBeam(beam: Beam, index: number, totalBeams: number) {
      const column = index % 3;
      const spacing = viewportWidth / 3;

      beam.y = viewportHeight + 100;
      beam.x = column * spacing + spacing / 2 + (Math.random() - 0.5) * spacing * 0.5;
      beam.width = 100 + Math.random() * 100;
      beam.length = viewportHeight * 2.5;
      beam.speed = 0.5 + Math.random() * 0.4;
      beam.hue = 190 + (index * 70) / totalBeams;
      beam.opacity = 0.2 + Math.random() * 0.1;
      return beam;
    }

    function drawBeam(beam: Beam) {
      drawingContext.save();
      drawingContext.translate(beam.x, beam.y);
      drawingContext.rotate((beam.angle * Math.PI) / 180);

      const pulsingOpacity = beam.opacity
        * (0.8 + Math.sin(beam.pulse) * 0.2)
        * opacityMap[intensity];
      const gradient = drawingContext.createLinearGradient(0, 0, 0, beam.length);

      gradient.addColorStop(0, `hsla(${beam.hue}, 85%, 65%, 0)`);
      gradient.addColorStop(0.1, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity * 0.5})`);
      gradient.addColorStop(0.4, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity})`);
      gradient.addColorStop(0.6, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity})`);
      gradient.addColorStop(0.9, `hsla(${beam.hue}, 85%, 65%, ${pulsingOpacity * 0.5})`);
      gradient.addColorStop(1, `hsla(${beam.hue}, 85%, 65%, 0)`);

      drawingContext.fillStyle = gradient;
      drawingContext.fillRect(-beam.width / 2, 0, beam.width, beam.length);
      drawingContext.restore();
    }

    function drawFrame(advance: boolean) {
      drawingContext.clearRect(0, 0, viewportWidth, viewportHeight);
      drawingContext.filter = "blur(35px)";

      const totalBeams = beamsRef.current.length;
      beamsRef.current.forEach((beam, index) => {
        if (advance) {
          beam.y -= beam.speed;
          beam.pulse += beam.pulseSpeed;
        }
        if (beam.y + beam.length < -100) resetBeam(beam, index, totalBeams);
        drawBeam(beam);
      });
    }

    function updateCanvasSize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      viewportWidth = window.innerWidth;
      viewportHeight = window.innerHeight;
      canvasElement.width = Math.round(viewportWidth * dpr);
      canvasElement.height = Math.round(viewportHeight * dpr);
      canvasElement.style.width = `${viewportWidth}px`;
      canvasElement.style.height = `${viewportHeight}px`;
      drawingContext.setTransform(dpr, 0, 0, dpr, 0, 0);

      const totalBeams = Math.round(minimumBeams * 1.5);
      beamsRef.current = Array.from({ length: totalBeams }, () =>
        createBeam(viewportWidth, viewportHeight),
      );
      drawFrame(false);
    }

    function animate() {
      drawFrame(true);
      animationFrameRef.current = requestAnimationFrame(animate);
    }

    updateCanvasSize();
    window.addEventListener("resize", updateCanvasSize, { passive: true });
    if (!reducedMotion) animate();

    return () => {
      window.removeEventListener("resize", updateCanvasSize);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [intensity, reducedMotion]);

  return (
    <div className={cn("relative min-h-[100dvh] w-full overflow-hidden bg-neutral-950", className)}>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0"
        style={{ filter: "blur(15px)" }}
        aria-hidden="true"
      />

      <motion.div
        className="pointer-events-none absolute inset-0 bg-neutral-950/5"
        animate={reducedMotion ? { opacity: 0.08 } : { opacity: [0.05, 0.15, 0.05] }}
        transition={reducedMotion ? { duration: 0 } : { duration: 10, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY }}
        style={{ backdropFilter: "blur(50px)" }}
        aria-hidden="true"
      />

      <div className="relative z-10 min-h-[100dvh] w-full">{children}</div>
    </div>
  );
}
