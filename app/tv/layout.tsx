import type { ReactNode } from "react";

export default function TVLayout({ children }: { children: ReactNode }) {
  return <div className="pbk-operations contents">{children}</div>;
}
