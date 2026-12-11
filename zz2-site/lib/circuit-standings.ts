export type CircuitStanding = {
  rank: number;
  name: string;
  gender: "men" | "women";
  tournaments: number;
  points: number;
  gold: number;
  silver: number;
  bronze: number;
  results: { tournament: string; date: string; division: string; format: string; place: number; points: number; counted: boolean }[];
};

export type CircuitStandings = { season: number; current_cents: number; last_updated: string | null; standings: CircuitStanding[] };

export function circuitMoney(cents: number) {
  return new Intl.NumberFormat("en-US", {
    currency: "USD", style: "currency", minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export const getMilpStandings = () => getCircuitStandings(
  process.env.MILP_STANDINGS_FEED_URL ?? "https://pbknw.com/api/public/zz2/milp-standings",
);
export const getZz2Standings = () => getCircuitStandings(
  process.env.ZZ2_STANDINGS_FEED_URL ?? "https://pbknw.com/api/public/zz2/circuit-standings",
);

async function getCircuitStandings(url: string): Promise<CircuitStandings | null> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) return null;
    const data: CircuitStandings = await response.json();
    return Number.isInteger(data.current_cents) && Array.isArray(data.standings) ? data : null;
  } catch {
    return null;
  }
}
