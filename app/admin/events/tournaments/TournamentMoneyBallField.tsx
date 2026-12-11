export function TournamentMoneyBallField({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm font-semibold text-zinc-300">
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)}
        className="mt-0.5 size-4 accent-yellow-400" />
      <span>
        MoneyBall Event <span className="font-black text-yellow-300">$$$</span>
        <span className="mt-1 block font-normal text-zinc-400">
          Published MoneyBall events appear on the MoneyBall Events page and the general tournament calendar.
        </span>
      </span>
    </label>
  );
}
