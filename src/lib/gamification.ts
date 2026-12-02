// Weekly streak + badges. Pure: no DB, no server-only. Weeks are Monday dates, "YYYY-MM-DD".

import type { Badge } from "./gamification-types";

export const XP_WEIGHTS = {
  goal_progress: 10,
  material: 5,
  photo: 5,
  review_given: 15,
  challenge_graded: 20,
  open_school: 10,
  personal_goal: 10,
  geographic_rank: 25,
} as const;

export const XP_DAILY_CAPS = {
  goal_progress: 30,
  material: 20,
  photo: 15,
  review_given: 30,
  challenge_graded: 20,
  open_school: 20,
  personal_goal: 20,
  geographic_rank: 25,
} as const;

export const STREAK_MULTIPLIER = {
  floor: 1,
  ceiling: 2,
  perWeek: 0.1,
} as const;

export const streakMultiplier = (streak: number) =>
  Math.min(
    STREAK_MULTIPLIER.ceiling,
    STREAK_MULTIPLIER.floor + Math.max(0, Math.floor(streak)) * STREAK_MULTIPLIER.perWeek,
  );

export const levelForXp = (xp: number) => {
  const safeXp = Math.max(0, xp);
  const level = Math.max(1, Math.floor(Math.sqrt(safeXp / 100)) + 1);
  return {
    level,
    levelXp: (level - 1) ** 2 * 100,
    nextLevelXp: level ** 2 * 100,
  };
};

const DAY = 86_400_000;
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => ymd(Date.parse(d) + n * DAY);
const mondayOf = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));

// Today's calendar date in Romania ("YYYY-MM-DD").
export const todayRo = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(new Date());

// Consecutive active weeks ending at `today`'s week. The running week never breaks the streak;
// each calendar month forgives one empty week (no +1, no break); a second one ends it.
export function weeklyStreak(weeks: string[], today: string): number {
  const active = new Set(weeks);
  if (active.size === 0) return 0;
  const earliest = [...active].sort()[0];
  const forgiven = new Set<string>();
  let streak = 0;
  for (let w = mondayOf(today), running = true; w >= earliest; w = addDays(w, -7), running = false) {
    if (active.has(w)) streak++;
    else if (running) continue;
    else if (forgiven.has(w.slice(0, 7))) break;
    else forgiven.add(w.slice(0, 7));
  }
  return streak;
}

// Longest streak ever: the streak as of each active week. Badges use it so they never disappear.
export const bestStreak = (weeks: string[]) => Math.max(0, ...weeks.map((w) => weeklyStreak(weeks, w)));

export type BadgeInput = {
  weeks: string[];
  goalDone: boolean;
  points: number;
  reviewGiven?: boolean;
  challengeScore?: number;
  openSchool?: boolean;
  personalGoalDone?: boolean;
  countyRank?: number | null;
  zoneRank?: number | null;
  earnedAt?: Partial<Record<string, string>>;
};

export const BADGES: {
  key: string;
  label: string;
  hint: string;
  earned: (i: BadgeInput & { best: number }) => boolean;
  progress: (i: BadgeInput & { best: number }) => number | null;
}[] = [
  { key: "first", label: "Primul pas", hint: "Prima activitate în platformă", earned: (i) => i.weeks.length > 0, progress: () => null },
  { key: "steady", label: "Constant", hint: "4 săptămâni la rând", earned: (i) => i.best >= 4, progress: (i) => Math.min(1, i.best / 4) },
  { key: "unstoppable", label: "De neoprit", hint: "12 săptămâni la rând", earned: (i) => i.best >= 12, progress: (i) => Math.min(1, i.best / 12) },
  { key: "goal", label: "Obiectiv atins", hint: "Un goal la 100%", earned: (i) => i.goalDone, progress: () => null },
  { key: "points", label: "Punctaj", hint: "50 de puncte în anul școlar", earned: (i) => i.points >= 50, progress: (i) => Math.min(1, i.points / 50) },
  { key: "reviewer", label: "Conectat", hint: "Ai dat un review colegului", earned: (i) => i.reviewGiven === true, progress: () => null },
  { key: "challenger", label: "Provocare depășită", hint: "Ai fost notat cu cel puțin 16/20 într-un challenge", earned: (i) => (i.challengeScore ?? 0) >= 16, progress: (i) => Math.min(1, (i.challengeScore ?? 0) / 16) },
  { key: "open-school", label: "Curios", hint: "Ai accesat Open School", earned: (i) => i.openSchool === true, progress: () => null },
  { key: "personal-goal", label: "Planificator", hint: "Ai îndeplinit un obiectiv personal", earned: (i) => i.personalGoalDone === true, progress: () => null },
  { key: "county-first", label: "Nr. 1 în județ", hint: "Locul 1 în județ într-o perioadă", earned: (i) => i.countyRank === 1, progress: () => null },
  { key: "zone-first", label: "Nr. 1 în zonă", hint: "Locul 1 în zonă într-o perioadă", earned: (i) => i.zoneRank === 1, progress: () => null },
];

export const earnedBadges = (i: BadgeInput): Badge[] => {
  const full = { ...i, best: bestStreak(i.weeks) };
  return BADGES.map((b) => ({
    key: b.key,
    label: b.label,
    hint: b.hint,
    earned: b.earned(full),
    earnedAt: b.earned(full) ? i.earnedAt?.[b.key] ?? null : null,
    progress: b.progress(full),
  }));
};
