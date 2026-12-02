import type { ReactNode } from "react";
import Link from "next/link";
import { NavIcon } from "@/components/navigation/programs";

export function ProgramOverview({ title, eyebrow, children }: { title: string; eyebrow?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-5 sm:p-6">
      {eyebrow && <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-blue-300">{eyebrow}</p>}
      <h2 className="text-2xl font-bold text-white">{title}</h2>
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-zinc-300">{children}</p>
    </section>
  );
}

export function ProgramCardGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

export function ProgramCard({
  title,
  description,
  href,
  icon,
  status,
  action,
  prefetch,
  children,
}: {
  title: string;
  description?: string;
  href?: string;
  icon?: string;
  status?: "Available" | "Coming soon";
  action?: string;
  prefetch?: boolean;
  children?: ReactNode;
}) {
  const content = (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="flex items-center gap-3 text-lg font-bold text-white">
          {icon && <span className="text-pbk-gold"><NavIcon name={icon} /></span>}
          {title}
        </h3>
        {status && (
          <span className={status === "Available"
            ? "rounded-full border border-green-800 bg-green-950 px-3 py-1 text-xs font-medium text-green-300"
            : "rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-400"}>
            {status}
          </span>
        )}
      </div>
      {description && <p className="mt-3 text-sm leading-relaxed text-zinc-400">{description}</p>}
      {children}
      {href && (
        <span className="mt-auto block pt-5 text-sm font-semibold text-blue-400">
          {action ?? `Open ${title}`} <span aria-hidden="true">→</span>
        </span>
      )}
    </>
  );
  const className = "flex h-full min-w-0 flex-col rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6";

  return href ? (
    <Link href={href} prefetch={prefetch} className={`${className} transition-colors hover:border-blue-500/50 hover:bg-zinc-800`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
