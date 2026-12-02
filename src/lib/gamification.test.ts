import { expect, test } from "bun:test";
import {
  XP_WEIGHTS,
  XP_DAILY_CAPS,
  bestStreak,
  earnedBadges,
  levelForXp,
  streakMultiplier,
  weeklyStreak,
} from "./gamification";

test("XP weights, caps, streak multiplier and levels are stable", () => {
  expect(XP_WEIGHTS.goal_progress).toBe(10);
  expect(XP_DAILY_CAPS.goal_progress).toBe(30);
  expect(streakMultiplier(0)).toBe(1);
  expect(streakMultiplier(10)).toBe(2);
  expect(levelForXp(99)).toEqual({ level: 1, levelXp: 0, nextLevelXp: 100 });
  expect(levelForXp(100)).toEqual({ level: 2, levelXp: 100, nextLevelXp: 400 });
});

// Mondays: Sep 7, 14, 21, 28 and Oct 5, 12 of 2026.
test("no activity, no streak", () => {
  expect(weeklyStreak([], "2026-10-05")).toBe(0);
});

test("consecutive weeks count; any weekday of the current week works", () => {
  expect(weeklyStreak(["2026-09-21", "2026-09-28", "2026-10-05"], "2026-10-05")).toBe(3);
  expect(weeklyStreak(["2026-09-21", "2026-09-28", "2026-10-05"], "2026-10-11")).toBe(3); // Sunday
});

test("the running week without activity does not break the streak", () => {
  expect(weeklyStreak(["2026-09-21", "2026-09-28"], "2026-10-07")).toBe(2);
});

test("one empty week per month is forgiven, not counted", () => {
  expect(weeklyStreak(["2026-09-07", "2026-09-21", "2026-09-28", "2026-10-05"], "2026-10-05")).toBe(4);
});

test("a second empty week in the same month ends the streak", () => {
  expect(weeklyStreak(["2026-09-07", "2026-09-28", "2026-10-05"], "2026-10-05")).toBe(2);
});

test("long inactivity resets to 0", () => {
  expect(weeklyStreak(["2026-09-07", "2026-09-14"], "2026-11-30")).toBe(0);
});

test("best streak survives a break; badges follow it", () => {
  const weeks = ["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"];
  expect(bestStreak(weeks)).toBe(4);
  const b = Object.fromEntries(earnedBadges({ weeks, goalDone: false, points: 49 }).map((x) => [x.key, x.earned]));
  expect(Object.fromEntries(Object.entries(b).filter(([key]) => ["first", "steady", "unstoppable", "goal", "points"].includes(key)))).toEqual({
    first: true,
    steady: true,
    unstoppable: false,
    goal: false,
    points: false,
  });
  expect(earnedBadges({ weeks: [], goalDone: true, points: 50 }).filter((x) => x.earned).map((x) => x.key)).toContain("goal");
  expect(earnedBadges({ weeks: [], goalDone: true, points: 50 }).filter((x) => x.earned).map((x) => x.key)).toContain("points");
});

test("new badges include earnedAt and progress", () => {
  const badges = earnedBadges({
    weeks: ["2026-09-07"],
    goalDone: false,
    points: 25,
    reviewGiven: true,
    challengeScore: 16,
    openSchool: true,
    personalGoalDone: true,
    countyRank: 1,
    zoneRank: 3,
    earnedAt: { reviewer: "2026-10-12T09:30:00.000Z" },
  });
  expect(badges.find((badge) => badge.key === "reviewer")).toMatchObject({
    earned: true,
    earnedAt: "2026-10-12T09:30:00.000Z",
  });
  expect(badges.find((badge) => badge.key === "challenger")?.progress).toBe(1);
  expect(badges.find((badge) => badge.key === "points")?.progress).toBe(0.5);
  expect(badges.find((badge) => badge.key === "county-first")?.earned).toBe(true);
  expect(badges.find((badge) => badge.key === "zone-first")?.earned).toBe(false);
});
