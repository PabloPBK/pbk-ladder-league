"use client";

import { useMemo, useState, useTransition } from "react";
import { circuitDuprId, circuitFormats, zz2Formats, conflictingCircuitDuprIds, divisionKey, previewCircuitTeams, type CircuitId, type CircuitPlayer, type CircuitReview, type CircuitTeam } from "@/lib/data/circuit-import";
import { publishCircuitResults, saveCircuitReview, searchCircuitPlayers, setCircuitPlayerGender } from "../actions";

const button = "rounded-md bg-pbk-gold px-3 py-2 text-sm font-bold text-pbk-ink disabled:opacity-50";
const field = "rounded border border-pbk-line bg-pbk-background px-2 py-2 text-sm text-white";

export function CircuitReviewEditor({ circuit, id, event, revision, teams, initial, directory, canEdit, canPublish }: {
  circuit: CircuitId; id: string; event: string; revision: number; teams: CircuitTeam[]; initial: CircuitReview;
  directory: CircuitPlayer[]; canEdit: boolean; canPublish: boolean;
}) {
  const isZz2 = circuit === "zz2";
  const formats = isZz2 ? zz2Formats : circuitFormats;
  const [review, setReview] = useState(initial);
  const [edited, setEdited] = useState(false);
  const [resolved, setResolved] = useState<CircuitPlayer[]>([]);
  const [target, setTarget] = useState<{ index: number; slot: number } | null>(null);
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<CircuitPlayer[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, startTransition] = useTransition();

  const players = new Map([...directory, ...resolved].map((player) => [player.id, player]));
  const conflicts = useMemo(() => conflictingCircuitDuprIds(teams), [teams]);
  const divisions = useMemo(() => {
    const groups = new Map<string, { name: string; indices: number[] }>();
    teams.forEach((team, index) => {
      const key = divisionKey(team.division);
      const group = groups.get(key) ?? { name: team.division, indices: [] };
      group.indices.push(index);
      groups.set(key, group);
    });
    return groups;
  }, [teams]);
  const preview = previewCircuitTeams(teams, review, circuit);
  const points = new Map(preview.results.map((result) => [result.index + ":" + result.slot, result]));
  const unverifiedTeams = teams.filter((_, index) => review[index]?.participated == null || ((!isZz2 || review[index].participated) && !review[index]?.format)).length;
  const unverifiedPlayers = teams.reduce((count, _, index) => count + (review[index]?.participated
    ? review[index].players.filter((player) => !player || !players.get(player)?.circuit_gender).length : 0), 0);
  const incomplete = isZz2 && teams.some((team, index) => review[index]?.participated &&
    (!(review[index].place ?? team.place) || (team.partial && !review[index].complete)));
  const duplicates = preview.results.some((result) => result.duplicate);

  function change(updater: (previous: CircuitReview) => CircuitReview) {
    setReview(updater);
    setEdited(true);
    setNotice("");
  }

  function run(task: () => Promise<void>) {
    setError("");
    setNotice("");
    startTransition(async () => {
      try {
        await task();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "Unable to save review.");
      }
    });
  }

  return (
    <div id="review-top" className="space-y-4">
      <section className="space-y-3 rounded-lg border border-pbk-line bg-pbk-panel p-4">
        <h2 className="text-lg font-bold">Player Verification and Points Preview</h2>
        <p className="text-sm text-pbk-muted">Confirm who played. Match roster slots to the shared player directory and verify each participating player’s championship classification.</p>
        <p className="text-sm">
          {unverifiedTeams} teams need format or participation review · {unverifiedPlayers} participating roster slots need verification
          {incomplete && " · Confirm full division coverage and enter missing placements"}
          {duplicates && " · Duplicate player entries need review"}
        </p>
        {error && <p role="alert" className="text-red-200">{error}</p>}
        {notice && <p role="status" className="text-emerald-200">{notice}</p>}
        <div className="flex flex-wrap gap-3">
          {canEdit && <button type="button" className={button} disabled={!edited || pending} onClick={() => run(async () => {
            await saveCircuitReview(circuit, event, id, revision, review);
            setEdited(false);
            setNotice("Draft saved.");
          })}>Save draft</button>}
          {canPublish && (
            <form action={publishCircuitResults}>
              <input type="hidden" name="import" value={id} />
              <input type="hidden" name="event" value={event} />
              <input type="hidden" name="circuit" value={circuit} />
              <input type="hidden" name="revision" value={revision} />
              <button className={button} disabled={pending || edited || !!unverifiedTeams || !!unverifiedPlayers || duplicates || incomplete}>
                Approve and publish results
              </button>
            </form>
          )}
        </div>
      </section>
      {target && (
        <section className="space-y-3 rounded-lg border border-pbk-blue-light bg-pbk-panel p-4">
          <h3 className="font-bold">Resolve {teams[target.index].players[target.slot].name}</h3>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => {
            event.preventDefault();
            run(async () => setMatches(await searchCircuitPlayers(search)));
          }}>
            <input aria-label="Player name or DUPR ID" className={field} value={search} onChange={(event) => setSearch(event.target.value)} />
            <button className={button} disabled={pending || search.trim().length < 2}>Search player directory</button>
            <button type="button" className={field} onClick={() => setTarget(null)}>Cancel</button>
          </form>
          {matches && <ul className="space-y-2">
            {matches.map((player) => (
              <li key={player.id}>
                <button type="button" className={field} onClick={() => {
                  const { index, slot } = target;
                  setResolved((current) => [...current.filter((item) => item.id !== player.id), player]);
                  change((current) => ({
                    ...current,
                    [index]: { ...current[index], players: current[index].players.map((item, at) => at === slot ? player.id : item) },
                  }));
                  setTarget(null);
                }}>{player.name} · {player.dupr_id || "No DUPR ID"} · {player.circuit_gender ?? "Unassigned"}</button>
              </li>
            ))}
            {!matches.length && <li>No matches. Add the player in the <a className="underline" href="/admin/programs/players" target="_blank" rel="noreferrer">shared Player Directory</a>, then search again.</li>}
          </ul>}
        </section>
      )}
      {[...divisions].map(([key, division]) => (
        <section className="space-y-3 rounded-lg border border-pbk-line bg-pbk-panel p-4" key={key}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-bold">{division.name}</h3>
            <span className="text-sm text-pbk-muted">{preview.sizes.get(key) ?? 0} participating of {division.indices.length} teams</span>
            <label className="flex items-center gap-2 text-sm">
              Format
              <select
                className={field} disabled={!canEdit || pending}
                value={review[division.indices[0]]?.format ?? ""}
                onChange={(event) => {
                  const format = formats.find((value) => value === event.currentTarget.value) ?? null;
                  change((current) => ({
                    ...current,
                    ...Object.fromEntries(division.indices.map((index) => [index, { ...current[index], format }])),
                  }));
                }}
              >
                <option value="">Unverified</option>
                {formats.map((format) => <option key={format}>{format}</option>)}
              </select>
            </label>
            {canEdit && <button type="button" className={field} disabled={pending}
              onClick={() => change((current) => ({
                ...current,
                ...Object.fromEntries(division.indices.map((index) => [index, { ...current[index], participated: true }])),
              }))}>Confirm all teams played</button>}
          </div>
          {isZz2 && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" disabled={!canEdit || pending}
              checked={division.indices.every((index) => review[index]?.complete)}
              onChange={(event) => {
                const complete = event.currentTarget.checked;
                change((current) => ({ ...current, ...Object.fromEntries(division.indices.map((index) => [index, { ...current[index], complete }])) }));
              }} />
            This draft includes every eligible team in this division
          </label>}
          {division.indices.map((index) => (
            <div className="rounded-lg border border-pbk-line p-3" key={index}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h4 className="font-semibold">{teams[index].team}{!isZz2 && " · Place " + teams[index].place}</h4>
                {isZz2 && <label className="flex items-center gap-2 text-sm">Placement
                  <input type="number" min={1} max={500} step={1} className={field + " w-20"} disabled={!canEdit || pending}
                    value={(review[index]?.place ?? teams[index].place) || ""}
                    onChange={(event) => {
                      const place = Number(event.currentTarget.value);
                      change((current) => ({ ...current, [index]: { ...current[index], place } }));
                    }} />
                </label>}
                <label className="flex items-center gap-2 text-sm">
                  Participation
                  <select className={field} disabled={!canEdit || pending}
                    value={review[index]?.participated == null ? "" : String(review[index].participated)}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      change((current) => ({ ...current, [index]: { ...current[index], participated: value === "" ? null : value === "true" } }));
                    }}>
                    <option value="">Unverified</option>
                    <option value="true">Played</option>
                    <option value="false">No-show or pre-play withdrawal</option>
                  </select>
                </label>
              </div>
              <ul className="divide-y divide-pbk-line">
                {teams[index].players.map((source, slot) => {
                  const match = review[index]?.players[slot];
                  const player = match ? players.get(match) : undefined;
                  const scoring = points.get(index + ":" + slot);
                  return (
                    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 py-2 text-sm" key={slot}>
                      <span className="min-w-52 font-medium">{source.name} · {source.dupr || "Missing DUPR ID"}
                        {source.dupr && !circuitDuprId(source.dupr) && <span className="ml-2 text-amber-300">Invalid ID</span>}
                        {conflicts.has(source.dupr) && <span className="ml-2 text-amber-300">Conflicting names for this ID</span>}
                      </span>
                      <span className={player ? "text-pbk-muted" : "text-amber-300"}>
                        {player ? "Matched to " + player.name : "Unmatched or conflicting DUPR ID"}
                      </span>
                      {canEdit && <button type="button" className="text-pbk-blue-light underline" disabled={pending} onClick={() => {
                        setTarget({ index, slot });
                        setSearch(source.name);
                        setMatches(null);
                        document.getElementById("review-top")?.scrollIntoView();
                      }}>Resolve player</button>}
                      {player && (
                        <label className="flex items-center gap-2">Championship gender
                          <select className={field} value={player.circuit_gender ?? ""} disabled={!canEdit || pending || edited}
                            onChange={(changeEvent) => {
                              const gender = changeEvent.currentTarget.value === "men" ? "men" : changeEvent.currentTarget.value === "women" ? "women" : null;
                              run(async () => {
                                await setCircuitPlayerGender(circuit, event, id, revision, player.id, gender);
                                setResolved((current) => [...current.filter((item) => item.id !== player.id), { ...player, circuit_gender: gender }]);
                                setNotice("Player classification saved to the shared directory.");
                              });
                            }}>
                            <option value="">Unassigned</option>
                            <option value="men">Men</option>
                            <option value="women">Women</option>
                          </select>
                        </label>
                      )}
                      {scoring && <span className={scoring.duplicate ? "text-red-300" : "text-pbk-gold"}>{scoring.duplicate ? "Duplicate in division" : scoring.points + " pts · " + (scoring.counted ? "Counted" : "Excluded by best result")}</span>}
                      {review[index]?.participated === false && <span className="text-pbk-muted">0 pts · Did not play</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
