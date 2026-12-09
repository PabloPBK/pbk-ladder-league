export function TournamentCircuitField({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm font-semibold text-zinc-300">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-yellow-400" />
      <span>
        ZZ2 Tournament Circuit
        <span className="mt-1 block font-normal text-zinc-400">
          When published, this event appears on the Circuit page and general tournament calendar.
        </span>
      </span>
    </label>
  );
}
