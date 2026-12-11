export function TournamentMiLPField({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm font-semibold text-zinc-300">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-yellow-400" />
      <span>
        PNW MiLP Circuit
        <span className="mt-1 block font-normal text-zinc-400">
          Published MiLP events appear on both the Tournaments and MiLP pages on ZZ2 Pickleball.
        </span>
      </span>
    </label>
  );
}
