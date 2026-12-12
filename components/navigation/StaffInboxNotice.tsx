"use client";

import Link from "next/link";
import { useStaffUnread } from "@/components/auth/useStaffUnread";
import { communicationsPath } from "@/lib/data/staff-communications";

export function StaffInboxNotice({ showWhenRead = false }: { showWhenRead?: boolean }) {
  const unread = useStaffUnread();
  if (!unread?.available || (!unread.count && !showWhenRead)) return null;
  return <Link href={communicationsPath} prefetch={false}
    className="mb-4 block rounded-xl border border-pbk-gold/60 bg-pbk-panel p-4 font-semibold text-pbk-gold hover:underline">
    {unread.count ? `You have ${unread.count} unread staff ${unread.count === 1 ? "message" : "messages"}` : "Open Staff Communications"}
  </Link>;
}
