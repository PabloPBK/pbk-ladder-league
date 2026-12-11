"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import logo from "../../zz2-site/public/ZZ2 Pura Vida Pickleball Logo.png";
import type { TvCircuit } from "@/lib/data/tv-assignment";
import {
  circuitTvPlaylist, circuitTvQr, circuitTvRefreshSeconds, circuitTvRotationMs, circuitTvUrls,
  type CircuitTvEvent, type CircuitTvSchedule,
} from "@/lib/data/circuit-tv";
import styles from "./circuit-display.module.css";

const dates = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const day = (date: string) => new Date(date + "T00:00:00Z");
const circuitCodes = {
  zz2: circuitTvQr(circuitTvUrls.zz2),
  milp: circuitTvQr(circuitTvUrls.milp),
  moneyball: circuitTvQr(circuitTvUrls.moneyball),
};
const content = {
  zz2: {
    title: "ZZ2 Tournament Circuit",
    tagline: "PLAY. EARN POINTS. WIN.",
    intro: "Your road to the championship starts here.",
    scan: "Scan for Circuit info",
    details: "Scan to learn about the ZZ2 Tournament Circuit, championship points, official rules, standings, upcoming tournaments and cash prizes.",
  },
  milp: {
    title: "PNW MiLP Circuit",
    tagline: "ROAD TO REGIONALS",
    intro: "Earn individual Circuit points at MiLP team tournaments.",
    scan: "Scan for MiLP Circuit info",
    details: "Scan for the MiLP Circuit schedule, championship points, rules, standings and prize pool.",
  },
  moneyball: {
    title: "MoneyBall Events",
    tagline: "Find your next tournament",
    intro: "Explore upcoming MoneyBall pickleball events.",
    scan: "Scan for MoneyBall events",
    details: "See event details, dates, and registration on ZZ2 Pickleball.",
  },
};

function Qr({ url, label, data }: { url: string; label: string; data: NonNullable<ReturnType<typeof circuitTvQr>> }) {
  return <a className={styles.qrLink} href={url} aria-label={label}>
    <svg aria-hidden="true" viewBox={`0 0 ${data.size} ${data.size}`} shapeRendering="crispEdges">
      <rect width={data.size} height={data.size} fill="#fff" />
      <path d={data.path} fill="#000" />
    </svg>
  </a>;
}

function TournamentLogo({ src, circuit }: { src: string | null; circuit: TvCircuit }) {
  const [failed, setFailed] = useState(false);
  return <div className={styles.eventLogo}>
    {(!src || failed) && circuit === "milp" ? <span className={styles.eventWordmark}>MiLP</span>
      : <Image src={src && !failed ? src : logo} alt="" fill sizes="(max-width: 1280px) 145px, 220px"
        loading="eager" onError={() => setFailed(true)} />}
  </div>;
}

function Card({ event, circuit }: { event: CircuitTvEvent; circuit: TvCircuit }) {
  const { name, start_date, end_date, tournament_facilities: facility, registration } = event;
  const code = useMemo(() => registration ? circuitTvQr(registration) : null, [registration]);
  const location = [facility?.city, facility?.state].filter(Boolean).join(", ") || facility?.address;

  return <article className={styles.card}>
    <TournamentLogo key={event.logo_url ?? "zz2"} src={event.logo_url} circuit={circuit} />
    <div className={styles.eventDetails}>
      <p className={styles.date}>{dates.formatRange(day(start_date), day(end_date))}</p>
      <h3>{name}</h3>
      {facility && <p className={styles.facility}>{facility.name}</p>}
      {location && <p className={styles.location}>{location}</p>}
    </div>
    {registration && code ? <div className={styles.register}>
      <Qr url={registration} label={`Register for ${name}`} data={code} />
      <p>Scan to register</p>
    </div> : <p className={styles.comingSoon}>Registration Coming Soon</p>}
  </article>;
}

function CircuitInfo({ schedule, active }: { schedule: CircuitTvSchedule; active: boolean }) {
  const { circuit, prize } = schedule;
  const copy = content[circuit];
  const code = circuitCodes[circuit];

  return <aside className={styles.info} aria-label={copy.title + " information"} hidden={!active}>
    {circuit !== "milp"
      ? <div className={styles.brand}><Image src={logo} alt="ZZ2 Pickleball" fill sizes="300px" loading="eager" /></div>
      : <p className={styles.milpWordmark}>PNW <strong>MiLP</strong></p>}
    {circuit === "moneyball"
      ? <p className={styles.amount} aria-label="MoneyBall">$$$</p>
      : <div className={styles.prize}>
        {prize ? <p className={styles.amount}>{prize}</p> : <p className={styles.prizeUnavailable}>See Circuit site</p>}
        <p>Championship prize pool</p>
      </div>}
    <p className={styles.tagline}>{copy.tagline}</p>
    <p className={styles.intro}>{copy.intro}</p>
    <div className={styles.circuitQr}>
      {code && <Qr url={circuitTvUrls[circuit]} label={`Learn about the ${copy.title}`} data={code} />}
      <p className={styles.scan}>{copy.scan}</p>
    </div>
    <p className={styles.learn}>{copy.details}</p>
  </aside>;
}

export function CircuitTvDisplay({ schedules, now }: { schedules: CircuitTvSchedule[]; now: number }) {
  const router = useRouter();
  const [screen, setScreen] = useState({ tick: 0, now });
  const checkedStale = useRef<string | null>(null);
  const dayMs = circuitTvRefreshSeconds * 1000;
  const stale = schedules.flatMap(({ snapshot }) =>
    snapshot && now - snapshot.refreshedAt >= dayMs ? [snapshot.refreshedAt] : []).join(",");

  useEffect(() => {
    // Expire past tournaments and rotate pages without a network request.
    const timer = window.setInterval(() => setScreen(({ tick }) => ({ tick: tick + 1, now: Date.now() })), circuitTvRotationMs);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), dayMs);
    return () => window.clearInterval(timer);
  }, [dayMs, router]);

  useEffect(() => {
    // A stale first read starts the shared background refresh. Check once for its replacement.
    if (!stale || checkedStale.current === stale) return;
    const timer = window.setTimeout(() => {
      checkedStale.current = stale;
      router.refresh();
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [router, stale]);

  const playlist = circuitTvPlaylist(schedules, new Date(Math.max(now, screen.now)));
  const pageNumber = screen.tick % playlist.length;
  const activePage = playlist[pageNumber];
  const { circuit } = activePage.schedule;

  return <main className={styles.stage} data-circuit={circuit}>
    <div className={styles.canvas}>
      <div className={styles.display}>
        {schedules.map((schedule) => <CircuitInfo key={schedule.circuit} schedule={schedule} active={schedule.circuit === circuit} />)}
        <section className={styles.events} aria-label="Upcoming tournaments">
          <header className={styles.header}>
            <h1>{content[circuit].title}</h1>
            <p>{circuit === "milp" ? "Road to Regionals · Upcoming tournaments" : "Upcoming tournaments"}</p>
          </header>
          <div className={styles.schedule}>
            {[...new Set(playlist)].map((page) => (
              <div key={page.schedule.circuit + page.index} className={styles.cards} hidden={page !== activePage}>
                {page.events.length ? page.events.map((event) => <Card event={event} circuit={page.schedule.circuit} key={event.id} />)
                  : <p className={styles.empty}>{page.schedule.snapshot
                    ? (page.schedule.circuit === "moneyball" ? "No upcoming MoneyBall events." : "No upcoming Circuit tournaments.")
                    : "Tournament schedule temporarily unavailable."}</p>}
              </div>
            ))}
          </div>
          {playlist.length > 1 && <p className={styles.page}>Page {pageNumber + 1} of {playlist.length}</p>}
        </section>
      </div>
    </div>
  </main>;
}
