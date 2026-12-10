import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { poulsboRatingEnabled } from "@/lib/data/club-rating-workspace";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { ClubRatingLayoutScope } from "./ClubRatingLayoutScope";
import { switchClubRatingWorkspace } from "./workspace-actions";

export default async function ClubRatingLayout({ children }: { children: ReactNode }) {
  if (!poulsboRatingEnabled()) return children;

  const workspace = await requireClubRatingWorkspace().catch(() => null);
  if (!workspace) redirect("/staff-access-unavailable");
  const isPoulsbo = workspace.club === "poulsbo";

  return (
    <ClubRatingLayoutScope isPoulsbo={isPoulsbo}>
      <header className="border-b border-pbk-line bg-pbk-panel px-5 py-3 text-sm text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <span className="font-semibold">{isPoulsbo ? "Poulsbo" : "Lynnwood"} Club Rating</span>
          {workspace.availableClubs.length > 1 ? (
            <form action={switchClubRatingWorkspace} className="flex items-center gap-2">
              <label htmlFor="rating-club" className="sr-only">Club Rating workspace</label>
              <select name="club" id="rating-club" key={workspace.club} defaultValue={workspace.club}
                className="rounded-lg border border-pbk-line bg-pbk-background px-3 py-2">
                <option value="lynnwood">Lynnwood</option>
                <option value="poulsbo">Poulsbo</option>
              </select>
              <button type="submit" className="rounded-lg bg-pbk-gold px-3 py-2 font-semibold text-pbk-ink">Switch club</button>
            </form>
          ) : null}
          {isPoulsbo && <div><SignOutButton /></div>}
        </div>
      </header>
      {children}
    </ClubRatingLayoutScope>
  );
}
