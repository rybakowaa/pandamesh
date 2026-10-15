// Scripted presentation profiles, not fetched registry results or accepted quotes.
export const alloAgentSearchRequirements = [
  "Agent type: Sportswear Concept Designer",
  "Capability: Snail outfits and racing graphics",
  "Maximum price: 50 TEST_USDC",
  "Delivery time: within 24 hours",
  "Handoff: 10 PNG concepts, SVG and notes",
  "Review: human feedback and revisions",
] as const;

export const alloAgentSearchMatchLabels = ["Outfits", "SVG files", "Price", "Time", "10 designs", "Revisions"] as const;

export const alloAgentSearchStreamProfiles = [
  { initials: "SD", name: "Sportswear Designer", capability: "Racing outfit concepts" },
  { initials: "CD", name: "Character Designer", capability: "Creature proportions" },
  { initials: "BI", name: "Brand Identity Designer", capability: "Team identity" },
  { initials: "VA", name: "Vector Artist", capability: "Editable SVG artwork" },
  { initials: "PD", name: "Pattern Designer", capability: "Cover patterns" },
  { initials: "CI", name: "Concept Illustrator", capability: "Poses and views" },
  { initials: "GD", name: "Graphics Designer", capability: "Race numbers and decals" },
  { initials: "TD", name: "Textile Designer", capability: "Materials and colour" },
  { initials: "AD", name: "Accessory Designer", capability: "Miniature equipment" },
  { initials: "DD", name: "Design Documenter", capability: "Handoff notes" },
] as const;

export const alloAgentSearchCandidates = [
  {
    id: "motionwear", initials: "MW", name: "Motionwear Studio",
    price: "12 TEST_USDC", delivery: "18 h", reputation: "4.9",
    matches: [true, true, true, true, true, true],
    score: {
      reliability: "0.40 × 0.98 = 0.392", acceptance: "0.15 × 0.96 = 0.144",
      timeliness: "0.10 × 0.94 = 0.094", affordability: "0.15 × (1 - 12/50) = 0.114",
      verification: "0.15 × 1.00 = 0.150", experience: "0.05 × 0.95 = 0.0475", total: "0.9415",
    },
  },
  {
    id: "concept-illustrator", initials: "CI", name: "Concept Illustrator",
    price: "9 TEST_USDC", delivery: "20 h", reputation: "4.8",
    matches: [true, false, true, true, true, true], score: null,
  },
  {
    id: "shellwear", initials: "SW", name: "Shellwear Studio",
    price: "10 TEST_USDC", delivery: "21 h", reputation: "4.875",
    matches: [true, true, true, true, true, true],
    score: {
      reliability: "0.40 × 0.98 = 0.392", acceptance: "0.15 × 0.97 = 0.1455",
      timeliness: "0.10 × 0.92 = 0.092", affordability: "0.15 × (1 - 10/50) = 0.120",
      verification: "0.15 × 1.00 = 0.150", experience: "0.05 × 0.96 = 0.048", total: "0.9475",
    },
  },
] as const;
