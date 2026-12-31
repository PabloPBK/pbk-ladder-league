"use client";

import { useActionState, useState } from "react";
import { memberAnnouncementsMaxLength } from "@/lib/data/member-schedule";
import { saveMemberAnnouncements } from "./actions";

export function AnnouncementForm({ announcement, facility }: { announcement: string; facility: "lynnwood" | "poulsbo" }) {
  const [value, setValue] = useState(announcement);
  const [state, action, pending] = useActionState(saveMemberAnnouncements.bind(null, facility), { saved: announcement });

  return (
    <form action={action} className="space-y-4 rounded-2xl border border-pbk-line bg-pbk-panel p-5 sm:p-6">
      <label className="block text-sm font-semibold" htmlFor="announcement">Announcements</label>
      <textarea id="announcement" name="announcement" rows={7} maxLength={memberAnnouncementsMaxLength}
        value={value} onChange={(event) => setValue(event.currentTarget.value)} disabled={pending}
        aria-describedby="announcement-help" className="block w-full rounded-lg border border-pbk-line bg-pbk-background px-3 py-2 text-white" />
      <p id="announcement-help" className="text-sm text-pbk-muted">
        This message stays visible until you update it. To remove it, clear this box and save.
      </p>
      <button type="submit" disabled={pending} className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:opacity-60">
        {pending ? "Saving…" : "Save Announcements"}
      </button>
      {state.message && <p role="status" className="text-sm text-green-200">{state.message}</p>}
      {state.error && <p role="alert" className="text-sm text-red-200">{state.error}</p>}
    </form>
  );
}
