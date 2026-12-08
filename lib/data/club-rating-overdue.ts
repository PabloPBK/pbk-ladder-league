type RenewalPlayer = {
  player_id: string;
  rating_status: string | null;
  games_remaining: number | null;
  period_deadline: string | null;
};

export type PodPlayRenewalTask = {
  club_rating_player_id: string;
  action_type: string;
  status: string;
  completed_at: string | null;
};

export function localCalendarDate(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function isClubRatingOverdue(player: RenewalPlayer, today = localCalendarDate()) {
  return player.rating_status?.toLowerCase() === "qualified" &&
    (player.games_remaining ?? 0) > 0 &&
    !!player.period_deadline &&
    player.period_deadline.slice(0, 10) < today;
}

export function playersWithPodPlayRatingsRemoved(tasks: readonly PodPlayRenewalTask[]) {
  const removals = new Map<string, string>();
  const restorations = new Map<string, string>();
  for (const task of tasks) {
    if (task.status !== "completed") continue;
    const dates = task.action_type === "rating_removal" ? removals
      : task.action_type === "rating_restoration" ? restorations : null;
    if (!dates) continue;
    const id = task.club_rating_player_id;
    const completedAt = task.completed_at ?? "";
    const previous = dates.get(id);
    if (previous === undefined || completedAt > previous) dates.set(id, completedAt);
  }

  return new Set(Array.from(removals).filter(([id, date]) => {
    const restoredAt = restorations.get(id);
    return restoredAt === undefined || date > restoredAt;
  }).map(([id]) => id));
}

export function countOverdueClubRatings(
  players: readonly RenewalPlayer[],
  tasks: readonly PodPlayRenewalTask[],
  today = localCalendarDate(),
) {
  const removed = playersWithPodPlayRatingsRemoved(tasks);
  const counts = { awaitingRemoval: 0, removed: 0 };
  for (const player of players) {
    if (!isClubRatingOverdue(player, today)) continue;
    if (removed.has(player.player_id)) counts.removed++;
    else counts.awaitingRemoval++;
  }
  return counts;
}
