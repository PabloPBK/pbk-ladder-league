"use client";

import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { canShowOperationsShortcut } from "@/lib/data/operations-navigation";

export default function Tools() {
  const session = useOperationsStaffSession();
  const tools = [
    { href: "/admin/poulsbo-operations/schedule", title: "Edit today’s schedule", detail: "Set times, activities and court assignments for Poulsbo." },
    { href: "/admin/poulsbo-operations/announcements", title: "Public announcements", detail: "Post or clear a message on the Poulsbo guest schedule." },
  ];
  return (
    <AppLayout title="Poulsbo Facility Operations" backLink={{ href: "/", label: "Operations Hub" }}
      description="Changes here apply only to Pickleball Kingdom Poulsbo.">
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        {tools.filter(tool => canShowOperationsShortcut(session, tool.href)).map(tool => (
          <Link key={tool.href} href={tool.href} className="rounded-xl border border-pbk-line bg-pbk-panel p-6 hover:border-pbk-gold">
            <h2 className="text-lg font-bold text-pbk-gold">{tool.title}</h2>
            <p className="mt-2 text-sm text-pbk-muted">{tool.detail}</p>
          </Link>
        ))}
      </div>
      <Link className="mt-6 inline-block text-pbk-blue-light hover:underline" href="https://pbknw.com/welcome/poulsbo/guest">View Poulsbo public schedule →</Link>
    </AppLayout>
  );
}
