import { isStaffPositionChoice, normalizedStaffPosition, staffPositions } from "@/lib/data/staff-positions";

export function StaffPositionSelect({ name, position, className }: {
  name: string; position?: string | null; className: string;
}) {
  const current = normalizedStaffPosition(position ?? "");
  return <select name={name} className={className} defaultValue={current}>
    <option value="">No position assigned</option>
    {staffPositions.map(value => <option key={value} value={value}>{value}</option>)}
    {!isStaffPositionChoice(current) && <option value={current}>{current}</option>}
  </select>;
}
