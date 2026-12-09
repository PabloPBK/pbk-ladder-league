import { type TournamentRegistrationStatus } from "@/zz2-site/lib/tournament-contract";

const choices: { value: TournamentRegistrationStatus; label: string }[] = [
  { value: "coming_soon", label: "Coming Soon" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "sold_out", label: "Sold Out" },
];

export function TournamentRegistrationStatusField({ value, onChange, className }: {
  value: TournamentRegistrationStatus;
  onChange: (status: TournamentRegistrationStatus) => void;
  className: string;
}) {
  return (
    <label className="block space-y-2 text-sm font-semibold text-zinc-300">
      <span>Registration Status</span>
      <select className={className} value={value} onChange={event => onChange(event.target.value as TournamentRegistrationStatus)}>
        {choices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
