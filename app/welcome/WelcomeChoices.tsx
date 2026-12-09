import Link from "next/link";

type Choice = {
  title: string;
  description?: string;
  href: string;
  primary?: boolean;
};

export function WelcomeChoices({ label, choices }: { label: string; choices: Choice[] }) {
  return (
    <nav aria-label={label} className="grid gap-4 sm:grid-cols-2">
      {choices.map(({ title, description, href, primary }) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          className={`flex min-h-28 items-center justify-between gap-4 rounded-2xl border p-6 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pbk-gold sm:p-7 ${
            primary
              ? "border-pbk-gold bg-pbk-gold text-pbk-ink hover:bg-pbk-gold-hover"
              : "border-pbk-line bg-pbk-panel hover:border-pbk-blue-light hover:bg-pbk-sidebar"
          }`}
        >
          <span>
            <span className="block text-xl font-black sm:text-2xl">{title}</span>
            {description && <span className={`mt-1 block text-sm ${primary ? "" : "text-pbk-muted"}`}>{description}</span>}
          </span>
          <span aria-hidden="true" className={`shrink-0 text-2xl ${primary ? "" : "text-pbk-blue-light"}`}>→</span>
        </Link>
      ))}
    </nav>
  );
}
