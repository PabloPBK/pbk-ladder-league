import { tournamentRegistration, type PublicTournament } from "../lib/tournament-contract";

export function TournamentRegistration({ event, linkClassName, labelClassName, preview = false }: {
  event: Pick<PublicTournament, "registration_status" | "registration_url">;
  linkClassName: string;
  labelClassName: string;
  preview?: boolean;
}) {
  const { label, url } = tournamentRegistration(event);
  if (url && !preview) {
    return <a href={url} target="_blank" rel="noopener noreferrer" className={linkClassName}>{label}</a>;
  }
  return <span className={labelClassName}>{label}</span>;
}
