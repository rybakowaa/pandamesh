"use client";

import { LayoutGrid } from "lucide-react";
import styles from "./task-menu-button.module.css";

export function TaskMenuButton({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={styles.trigger} aria-label="Back to task menu" onClick={onClick} disabled={disabled}>
      <LayoutGrid size={16} strokeWidth={1.7} aria-hidden="true" />
      Menu
    </button>
  );
}
