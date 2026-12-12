"use client";

import type { BeforeSendEvent } from "@vercel/analytics/next";

export function redactAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  try {
    const url = new URL(event.url);
    // Password reset and managed TV links can contain credentials in the URL.
    url.search = "";
    url.hash = "";
    return { ...event, url: url.href };
  } catch {
    return null;
  }
}
