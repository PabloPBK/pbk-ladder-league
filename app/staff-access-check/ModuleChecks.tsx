"use client";

import { useState } from "react";
import { staffModules, staffPermissionLevels, type StaffModule, type StaffPermissionMap } from "@/lib/data/staff-module-access";

const methods = [
  { method: "GET", label: "View" },
  { method: "POST", label: "Operate" },
  { method: "PATCH", label: "Manage" },
] as const;

export function ModuleChecks({ permissions }: { permissions: StaffPermissionMap }) {
  const [results, setResults] = useState<Record<string, string>>({});
  async function test(module: StaffModule, method: typeof methods[number]["method"], label: string) {
    setResults((previous) => ({ ...previous, [module]: `Checking ${label}…` }));
    try {
      const response = await fetch(`/api/staff-management/modules/${module}`, { method, cache: "no-store" });
      const message = response.ok ? "allowed" : response.status === 403 ? "denied" : "unavailable";
      setResults((previous) => ({ ...previous, [module]: `${label} ${message}.` }));
    } catch {
      setResults((previous) => ({ ...previous, [module]: "Check unavailable." }));
    }
  }

  return (
    <ul className="grid gap-4 lg:grid-cols-3">
      {staffModules.map(({ id, label }) => (
        <li key={id} className="rounded-xl border border-pbk-line bg-pbk-panel p-4">
          <h2 className="font-bold">{label}</h2>
          <p className="mt-1 text-sm text-pbk-muted">{staffPermissionLevels.find((level) => level.id === permissions[id])?.label ?? "No Access"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {methods.map(({ method, label: operation }) => (
              <button key={method} type="button" aria-label={`Check ${operation} for ${label}`}
                onClick={() => void test(id, method, operation)}
                className="rounded-md border border-pbk-line px-3 py-1.5 text-sm font-semibold hover:border-pbk-gold">
                {operation}
              </button>
            ))}
          </div>
          {results[id] && <p role="status" className="mt-2 text-sm text-pbk-muted">{results[id]}</p>}
        </li>
      ))}
    </ul>
  );
}
