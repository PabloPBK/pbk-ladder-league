"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import logo from "../../../zz2-site/public/ZZ2 Pura Vida Pickleball Logo.png";
import {
  circuitTvPages, circuitTvQr, circuitTvRefreshSeconds, circuitTvRotationMs, zz2CircuitUrl,
  type CircuitTvEvent,
} from "@/lib/data/zz2-circuit-tv";
import styles from "./display.module.css";

const dates = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const day = (date: string) => new Date(date + "T00:00:00Z");
const circuitCode = circuitTvQr(zz2CircuitUrl);

function Qr({ url, label, data }: { url: string; label: string; data: NonNullable<ReturnType<typeof circuitTvQr>> }) {
  return <a className={styles.qrLink} href={url} aria-label={label}>
    <svg aria-hidden="true" viewBox={`0 0 ${data.size} ${data.size}`} shapeRendering="crispEdges">
      <rect width={data.size} height={data.size} fill="#fff" />
      <path d={data.path} fill="#000" />
    </svg>
  </a>;
}

function TournamentLogo({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return <div className={styles.eventLogo}>
    <Image src={src && !failed ? src : logo} alt="" fill sizes="(max-width: 1280px) 145px, 220px"
      loading="eager" onError={() => setFailed(true)} />
  </div>;
}

function Card({ event }: { event: CircuitTvEvent }) {
  const { name, start_date, end_date, tournament_facilities: facility, registration } = event;
  const code = useMemo(() => registration ? circuitTvQr(registration) : null, [registration]);
  const location = [facility?.city, facility?.state].filter(Boolean).join(", ") || facility?.address;

  return <article className={styles.card}>
    <TournamentLogo key={event.logo_url ?? "zz2"} src={event.logo_url} />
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

export function CircuitTvDisplay({ snapshot, now }: {
  snapshot: { events: CircuitTvEvent[]; refreshedAt: number } | null;
  now: number;
}) {
  const router = useRouter();
  const [screen, setScreen] = useState({ tick: 0, now });
  const checkedStale = useRef<number | null>(null);
  const refreshedAt = snapshot?.refreshedAt ?? 0;
  const dayMs = circuitTvRefreshSeconds * 1000;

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
    if (!refreshedAt || now - refreshedAt < dayMs || checkedStale.current === refreshedAt) return;
    const timer = window.setTimeout(() => {
      checkedStale.current = refreshedAt;
      router.refresh();
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [dayMs, now, refreshedAt, router]);

  const pages = circuitTvPages(snapshot?.events ?? [], new Date(Math.max(now, screen.now)));
  const activePage = screen.tick % Math.max(1, pages.length);

  return <main className={styles.stage}>
    <div className={styles.canvas}>
      <div className={styles.display}>
        <aside className={styles.info} aria-label="ZZ2 Circuit information">
          <div className={styles.brand}><Image src={logo} alt="ZZ2 Pickleball" fill sizes="300px" loading="eager" /></div>
          <div className={styles.prize}>
            <p className={styles.amount}>$4,000</p>
            <p>Championship prize pool</p>
          </div>
          <p className={styles.tagline}>PLAY. EARN POINTS. WIN.</p>
          <p className={styles.intro}>Your road to the championship starts here.</p>
          <div className={styles.circuitQr}>
            {circuitCode && <Qr url={zz2CircuitUrl} label="Learn about the ZZ2 Tournament Circuit" data={circuitCode} />}
            <p className={styles.scan}>Scan for Circuit info</p>
          </div>
          <p className={styles.learn}>Scan to learn about the ZZ2 Tournament Circuit, championship points, official rules, standings, upcoming tournaments and cash prizes.</p>
        </aside>
        <section className={styles.events} aria-label="Upcoming circuit tournaments">
          <header className={styles.header}>
            <h1>ZZ2 Tournament Circuit</h1>
            <p>Upcoming tournaments</p>
          </header>
          <div className={styles.schedule}>
            {pages.length ? pages.map((page, index) => (
              <div key={index} className={styles.cards} hidden={index !== activePage}>
                {page.map((event) => <Card event={event} key={event.id} />)}
              </div>
            )) : <p className={styles.empty}>{snapshot ? "No upcoming Circuit tournaments." : "Tournament schedule temporarily unavailable."}</p>}
          </div>
          {pages.length > 1 && <p className={styles.page}>Page {activePage + 1} of {pages.length}</p>}
        </section>
      </div>
    </div>
  </main>;
}
