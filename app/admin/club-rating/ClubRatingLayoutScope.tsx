"use client";

import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { AppLayout } from "@/components/layout/AppLayout";

const PoulsboWorkspace = createContext(false);

export function ClubRatingLayoutScope({ isPoulsbo, children }: { isPoulsbo: boolean; children: ReactNode }) {
  return <PoulsboWorkspace.Provider value={isPoulsbo}>{children}</PoulsboWorkspace.Provider>;
}

export function ClubRatingAppLayout({ showNavigation = true, ...props }: ComponentProps<typeof AppLayout>) {
  const isPoulsbo = useContext(PoulsboWorkspace);
  return <AppLayout {...props} showNavigation={showNavigation && !isPoulsbo} showStaffInbox={isPoulsbo} />;
}
