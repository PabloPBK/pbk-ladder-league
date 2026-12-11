"use client";

import { useEffect, useState } from "react";
import type { OperationsStaffSession } from "@/lib/data/operations-navigation";

let pendingSession: Promise<OperationsStaffSession | null> | undefined;

function readSession() {
  // The hub cards and sidebar may request the same session when they mount together.
  pendingSession ??= fetch("/api/staff-management/session", { cache: "no-store" })
    .then((response) => response.ok ? response.json() as Promise<OperationsStaffSession> : null)
    .catch(() => null)
    .finally(() => { pendingSession = undefined; });
  return pendingSession;
}

export function useOperationsStaffSession(enabled = true) {
  const [session, setSession] = useState<OperationsStaffSession | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void readSession().then((result) => { if (current) setSession(result); });
    return () => { current = false; };
  }, [enabled]);
  return enabled ? session : null;
}
