"use client";

import { Search } from "lucide-react";
import { BeamsBackground } from "@/components/ui/beams-background";
import { BorderBeam } from "@/components/ui/border-beam-search";

export function BeamsBackgroundDemo() {
  return <BeamsBackground />;
}

function SearchBar() {
  return (
    <div style={{ width: 366, maxWidth: "100%", height: 42, borderRadius: 64, overflow: "hidden", position: "relative", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ position: "absolute", inset: 0, borderRadius: 20, background: "#1d1d1d", boxShadow: "inset 0 0 0 1px rgba(44,47,54,0.52), inset 0 0 50px 0 rgba(255,255,255,0.02)", display: "flex", alignItems: "center", padding: "0 13px", gap: 10, color: "#565656" }}>
        <Search aria-hidden="true" size={20} strokeWidth={2} style={{ opacity: .4, flexShrink: 0 }} />
        <span style={{ fontSize: 15, lineHeight: "18px", color: "#565656" }}>Search</span>
      </div>
    </div>
  );
}

export default function Default() {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 600, maxWidth: "100%", minHeight: 360, margin: "0 auto", background: "#0d0d0f", borderRadius: 24 }}>
      <BorderBeam size="line" colorVariant="colorful" duration={3.1} borderRadius={20} style={{ maxWidth: "100%" }}>
        <SearchBar />
      </BorderBeam>
    </div>
  );
}
