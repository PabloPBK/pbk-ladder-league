"use client";

import Link from "next/link";

export type WorkspaceBackLinkProps = { href: string; label: string; confirmation?: string };

export function WorkspaceBackLink({ href, label, confirmation }: WorkspaceBackLinkProps) {
  return (
    <Link href={href} prefetch={false}
      onNavigate={(event) => {
        if (confirmation && !window.confirm(confirmation)) event.preventDefault();
      }}
      className="mb-4 inline-flex min-h-9 w-fit items-center gap-2 rounded-md px-2 text-sm font-semibold text-pbk-blue-light hover:bg-pbk-sidebar hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold">
      <span aria-hidden="true">←</span> Back to {label}
    </Link>
  );
}
