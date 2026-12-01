import Link from "next/link";

type Destination = { title: string; description: string; href: string };

export function AccessLinks({ label, destinations }: { label: string; destinations: Destination[] }) {
  return (
    <nav aria-label={label} className="mx-auto grid max-w-xl gap-3">
      {destinations.map(({ title, description, href }) => (
        <Link key={href} href={href} prefetch={false} className="flex items-center justify-between gap-4 rounded-2xl border border-pbk-line bg-pbk-panel px-5 py-4 transition-colors hover:border-pbk-blue-light hover:bg-pbk-sidebar sm:px-6 sm:py-5">
          <span>
            <span className="block text-xl font-bold text-pbk-gold">{title}</span>
            <span className="mt-1 block text-sm text-pbk-muted">{description}</span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-2xl text-pbk-blue-light">→</span>
        </Link>
      ))}
    </nav>
  );
}
