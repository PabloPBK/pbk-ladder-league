import assert from "node:assert/strict";
import test from "node:test";
import { countOverdueClubRatings, type PodPlayRenewalTask } from "../lib/data/club-rating-overdue";

const completedTask = (id: string, action: string, completedAt: string): PodPlayRenewalTask => ({
  club_rating_player_id: id, action_type: action, status: "completed", completed_at: completedAt,
});

test("the renewal count separates overdue players whose PodPlay ratings were already removed", () => {
  const players = ["removed", "stillActive", "restored", "renewed", "dueToday"].map((id) => ({
    player_id: id, rating_status: "qualified", games_remaining: 6,
    period_deadline: id === "renewed" ? "2027-02-19" : id === "dueToday" ? "2026-12-08" : "2026-11-21",
  }));
  const tasks = [
    completedTask("removed", "rating_removal", "2026-11-22"),
    completedTask("removed", "rating_update", "2026-12-01"),
    { ...completedTask("removed", "rating_restoration", "2026-12-02"), status: "pending" },
    completedTask("restored", "rating_removal", "2026-11-22"),
    completedTask("restored", "rating_restoration", "2026-11-28"),
    completedTask("renewed", "rating_removal", "2026-11-22"),
  ];

  assert.deepEqual(countOverdueClubRatings(players, tasks, "2026-12-08"), { awaitingRemoval: 2, removed: 1 });
});
