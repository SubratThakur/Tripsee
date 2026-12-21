export type FeatureItem = {
  label: string;
  status: "ready" | "in_progress" | "planned";
};

export type PhaseBlock = {
  phase: number;
  title: string;
  objective: string;
  features: FeatureItem[];
};

export const phaseBlocks: PhaseBlock[] = [
  {
    phase: 1,
    title: "Foundation and Trips",
    objective: "Ship onboarding, authentication, and trip creation flow.",
    features: [
      { label: "Google and phone OTP auth", status: "in_progress" },
      { label: "Trip creation (fixed/flexible)", status: "planned" },
      { label: "Trip overview and traveler roles", status: "planned" },
    ],
  },
  {
    phase: 2,
    title: "Itinerary and Collaboration",
    objective: "Enable day-wise planning and group decision making.",
    features: [
      { label: "Day-wise itinerary timeline", status: "planned" },
      { label: "Activity cards with map pin", status: "planned" },
      { label: "Polls and traveler suggestions", status: "planned" },
    ],
  },
  {
    phase: 3,
    title: "Live Trip and Expenses",
    objective: "Support during-trip usage with local-first reliability.",
    features: [
      { label: "Expense split and settlement", status: "planned" },
      { label: "Live activity complete/skip", status: "planned" },
      { label: "Batched sync and offline queue", status: "ready" },
    ],
  },
  {
    phase: 4,
    title: "Media and Insights",
    objective: "Complete the relive loop and social sharing basics.",
    features: [
      { label: "Media by day and destination", status: "planned" },
      { label: "Trip insights dashboard", status: "planned" },
      { label: "Public/private trip toggle", status: "planned" },
    ],
  },
  {
    phase: 5,
    title: "Stability and Launch",
    objective: "Polish, test, and harden for first 50 real users.",
    features: [
      { label: "Performance and UX refinement", status: "planned" },
      { label: "Crash and quality monitoring", status: "planned" },
      { label: "Beta checklist and release controls", status: "planned" },
    ],
  },
];
