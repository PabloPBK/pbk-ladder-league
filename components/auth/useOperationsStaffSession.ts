"use client";

import { useEffect, useState } from "react";
import type { OperationsStaffSession } from "@/lib/data/operations-navigation";
import { createClient } from "@/lib/supabase/client";

let pendingSession: { userId: string; request: Promise<OperationsStaffSession | null> } | undefined;

function readSession(userId: string) {
  if (pendingSession?.userId === userId) return pendingSession.request;
  // The hub and sidebar can mount together. Only share requests for the same account.
  const request = fetch("/api/staff-management/session", { cache: "no-store" })
    .then(response => response.ok ? response.json() as Promise<OperationsStaffSession> : null)
    .catch(() => null)
    .finally(() => { if (pendingSession?.request === request) pendingSession = undefined; });
  pendingSession = { userId, request };
  return request;
}

export function useOperationsStaffSession(enabled = true) {
  const [session, setSession] = useState<OperationsStaffSession | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let userId: string | null | undefined;
    let requestVersion = 0;
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, authSession) => {
      const nextUserId = authSession?.user.id ?? null;
      if (nextUserId === userId || !active) return;
      userId = nextUserId;
      const version = ++requestVersion;
      setSession(null);
      if (!nextUserId) {
        pendingSession = undefined;
        return;
      }
      void readSession(nextUserId).then(result => {
        if (active && version === requestVersion) setSession(result);
      });
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [enabled]);
  return enabled ? session : null;
}
