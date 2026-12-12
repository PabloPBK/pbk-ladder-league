"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { staffUnreadPath, type StaffUnread } from "@/lib/data/staff-messaging";

const unreadChanged = "pbk-staff-unread-changed";
let pending: Promise<StaffUnread | null> | undefined;

function readUnread() {
  pending ??= fetch(staffUnreadPath, { cache: "no-store" })
    .then(response => response.ok ? response.json() as Promise<StaffUnread> : null)
    .catch(() => null)
    .finally(() => { pending = undefined; });
  return pending;
}

export function notifyStaffUnreadChanged() {
  window.dispatchEvent(new Event(unreadChanged));
}

export function useStaffUnread() {
  const pathname = usePathname();
  const [unread, setUnread] = useState<StaffUnread | null>(null);
  useEffect(() => {
    let current = true;
    function refresh() {
      void readUnread().then(result => { if (current) setUnread(result); });
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener(unreadChanged, refresh);
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener(unreadChanged, refresh);
    };
  }, [pathname]);
  return unread;
}
