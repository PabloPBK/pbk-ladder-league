import { publicWebUrl } from "./league-contract";

export const tournamentRegistrationLabels = {
  coming_soon: "Registration Coming Soon",
  open: "Register Now",
  closed: "Registration Closed",
  sold_out: "Sold Out",
} as const;

export type TournamentRegistrationStatus = keyof typeof tournamentRegistrationLabels;

export function isTournamentRegistrationStatus(value: unknown): value is TournamentRegistrationStatus {
  return typeof value === "string" && Object.hasOwn(tournamentRegistrationLabels, value);
}

export function tournamentRegistrationUrl(value: string | null) {
  if (!value || !/^https?:\/\//i.test(value)) return null;
  const href = publicWebUrl(value);
  if (!href) return null;
  const host = new URL(href).hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || /(?:^|\.)(?:localhost|example\.(?:com|net|org))$|\.(?:example|invalid|localhost|test)$/.test(host)) {
    return null;
  }
  return href;
}

export const tournamentDefaultTimeZone = "America/Los_Angeles";

export type PublicTournament = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_milp: boolean;
  is_zz2_circuit: boolean;
  is_moneyball: boolean;
  description: string | null;
  logo_url: string | null;
  registration_url: string | null;
  registration_status: TournamentRegistrationStatus;
  registration_platform: string | null;
  tournament_facilities: {
    name: string;
    city: string | null;
    state: string | null;
    address: string | null;
    time_zone: string;
  } | null;
};

export function tournamentRegistration(event: Pick<PublicTournament, "registration_status" | "registration_url">) {
  const url = tournamentRegistrationUrl(event.registration_url);
  const status = isTournamentRegistrationStatus(event.registration_status)
    ? event.registration_status
    : url ? "open" : "coming_soon";

  if (status === "open" && url) return { label: tournamentRegistrationLabels.open, url };
  return { label: tournamentRegistrationLabels[status === "open" ? "closed" : status], url: null };
}
