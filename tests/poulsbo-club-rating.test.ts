import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { ratingClubForStaff, ratingClubsForStaff } from "../lib/data/club-rating-workspace";
import { proxy } from "../proxy";

test("Club Rating choices follow assigned facilities even when the staff member is not the owner", () => {
  assert.deepEqual(ratingClubsForStaff({ facilities: ["lynnwood"] }), ["lynnwood"]);
  assert.deepEqual(ratingClubsForStaff({ facilities: ["poulsbo"] }), ["poulsbo"]);
  assert.deepEqual(ratingClubsForStaff({ owner: false, facilities: ["poulsbo", "lynnwood"] }), ["lynnwood", "poulsbo"]);
  assert.deepEqual(ratingClubsForStaff({ owner: true, facilities: [] }), ["lynnwood", "poulsbo"]);
  assert.deepEqual(ratingClubsForStaff({ facilities: [] }), []);
  assert.equal(ratingClubForStaff({ facilities: ["poulsbo"] }, "lynnwood"), "poulsbo");
  assert.equal(ratingClubForStaff({ facilities: ["lynnwood"] }, "poulsbo"), "lynnwood");
  assert.equal(ratingClubForStaff({ facilities: ["lynnwood", "poulsbo"] }, "poulsbo"), "poulsbo");
  assert.equal(ratingClubForStaff({ owner: true }, "poulsbo"), "poulsbo");
  assert.equal(ratingClubForStaff({ owner: true }, "invalid"), "lynnwood");
});

test("Poulsbo qualification and renewal cannot alter a matching Lynnwood player", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.staff_users(user_id uuid primary key);
    create table public.club_rating_players(id uuid primary key, email text, club_rating numeric, period_deadline date);
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261208234820_poulsbo_club_rating.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261210191918_add_missed_club_rating_game.sql", import.meta.url), "utf8"));
  const migration = await readFile(new URL("../supabase/migrations/20261230194000_club_rating_session_emails.sql", import.meta.url), "utf8");
  await db.exec(migration.replace("array['public','pbk_poulsbo_rating']", "array['pbk_poulsbo_rating']"));
  const player = randomUUID();
  const email = "two-clubs@example.invalid";
  await db.query("insert into public.club_rating_players values ($1,$2,5.100,'2027-06-01')", [player,email]);
  await db.query("insert into pbk_poulsbo_rating.club_rating_players(id,pbk_player_id,full_name,email) values ($1,$2,'Two Clubs',$3)",
    [player,"preview-poulsbo",email]);
  const teammates = [player, randomUUID(), randomUUID(), randomUUID()];
  for (const id of teammates.slice(1)) {
    await db.query("insert into pbk_poulsbo_rating.club_rating_players(id,pbk_player_id,full_name) values ($1::uuid,$1::uuid::text,'Fixture')", [id]);
  }
  for (const [date, score] of [["2027-01-03",4],["2027-01-10",4],["2027-01-31",3],["2027-01-31",3]] as const) {
    const session = randomUUID();
    await db.query("insert into pbk_poulsbo_rating.club_rating_sessions(id,session_date) values ($1,$2)",[session,date]);
    for (const id of teammates) {
      await db.query("insert into pbk_poulsbo_rating.club_rating_session_players(session_id,club_rating_player_id,attendance_status) values ($1,$2,'attended')",[session,id]);
    }
    for (let game=1; game<=6; game++) {
      const video=randomUUID();
      for (const id of teammates) {
        await db.query(`insert into pbk_poulsbo_rating.club_rating_games(session_id,club_rating_player_id,video_id,game_number,session_date,rating_after,game_data)
          values ($1,$2,$3,$4,$5,$6,'{"source":"pb_vision"}')`,[session,id,video,game,date,score]);
      }
    }
    await db.query("select pbk_poulsbo_rating.complete_club_rating_session($1)",[session]);
  }
  const messages = await db.query<{message_body:string}>(`select message_body from pbk_poulsbo_rating.club_rating_notifications where club_rating_player_id=$1 and notification_type='renewal_extended'`,[player]);
  assert.equal(messages.rows.length,2);
  for(const row of messages.rows) {
    assert.match(row.message_body,/January 31, 2027/);
    assert.match(row.message_body,/always book another Club Rating session/);
  }
  const p = await db.query(`select club_rating::float8 as rating, qualification_date::text as qualified, period_deadline::text as deadline
    from pbk_poulsbo_rating.club_rating_players where id=$1`,[player]);
  assert.deepEqual(p.rows, [{ rating: 4, qualified: "2027-01-10", deadline: "2027-04-30" }]);
  const l = await db.query("select club_rating::float8 as rating,period_deadline::text as deadline from public.club_rating_players where id=$1",[player]);
  assert.deepEqual(l.rows, [{ rating: 5.1, deadline: "2027-06-01" }]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from pbk_poulsbo_rating.club_rating_players"), /permission denied/);
  await assert.rejects(db.query("select pbk_poulsbo_rating.complete_club_rating_session($1)",[randomUUID()]), /permission denied/);
});

test("Poulsbo staff land at the Hub and cannot enter Lynnwood tools", async (t) => {
  const project = "qllhlomelmzucvdevmzp";
  const env = { VERCEL_ENV: "production", PBK_STAFF_ACCESS_PRODUCTION_ENABLED: "true",
    PBK_STAFF_FACILITY_ACCESS_ENABLED: "true", PBK_POULSBO_RATING_ENABLED: "true",
    NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key" };
  const originals = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  const fetch = globalThis.fetch;
  Object.assign(process.env, env);
  t.after(() => {
    globalThis.fetch = fetch;
    for (const [key, value] of Object.entries(originals)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const user = randomUUID();
  const workspace = { staff: true, suspended: false, managed: true, owner: false, facilities: ["poulsbo"],
    permissions: { club_rating: "operate", publishing: "manage", leagues: "manage", players: "manage" } };
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    if (request.url.endsWith("/auth/v1/user")) {
      return Response.json({ id: user, aud: "authenticated", app_metadata: {}, user_metadata: {} });
    }
    assert.ok(request.url.endsWith("/rest/v1/rpc/current_staff_access_context"));
    return Response.json(workspace);
  };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const access = [part({ alg: "HS256", typ: "JWT" }), part({ sub: user, aud: "authenticated", exp: expiry }), "ZXhhbXBsZQ"].join(".");
  const session = part({ access_token: access, refresh_token: "fixture-refresh", expires_at: expiry });
  const hit = (path: string, method = "GET") => proxy(new NextRequest("https://leagues.zz2pickleball.com" + path, {
    method, headers: { cookie: `sb-${project}-auth-token=base64-${session}` },
  }));
  for (const path of ["/", "/api/staff-management/session"]) {
    assert.equal((await hit(path)).headers.get("x-middleware-next"), "1", path);
  }
  for (const path of ["/login?next=%2Fadmin", "/admin", "/admin/staff-management", "/admin/events/tournaments"]) {
    assert.match((await hit(path)).headers.get("location") ?? "", /\/$/, path);
  }
  assert.equal((await hit("/api/club-rating/sessions", "POST")).headers.get("x-middleware-next"), "1");
  assert.equal((await hit("/api/club-rating/send-announcements", "POST")).status, 403);
  for (const path of ["/api/tournaments", "/api/league-events", "/api/players", "/api/staff-management/access"]) {
    assert.equal((await hit(path)).status, 403, path);
  }

  const poulsboLogin = await hit("/login?location=poulsbo");
  assert.equal(new URL(poulsboLogin.headers.get("location")!).pathname, "/");
  assert.match(poulsboLogin.headers.get("set-cookie") ?? "", /pbk-rating-club=poulsbo/);
  assert.equal(new URL((await hit("/login?location=lynnwood")).headers.get("location")!).searchParams.get("location"), "lynnwood");

  workspace.facilities = ["lynnwood"];
  assert.equal((await hit("/")).headers.get("x-middleware-next"), "1");
  const denied = new URL((await hit("/login?location=poulsbo")).headers.get("location")!);
  assert.equal(denied.pathname, "/staff-access-unavailable");
  assert.equal(denied.searchParams.get("location"), "poulsbo");
  const lynnwoodLogin = await hit("/login?location=lynnwood");
  assert.equal(new URL(lynnwoodLogin.headers.get("location")!).pathname, "/");
  assert.match(lynnwoodLogin.headers.get("set-cookie") ?? "", /pbk-rating-club=lynnwood/);

  workspace.facilities.push("poulsbo");
  assert.match((await hit("/login?location=poulsbo")).headers.get("location") ?? "", /\/$/);
  workspace.permissions.club_rating = "none";
  assert.equal(new URL((await hit("/login?location=poulsbo")).headers.get("location")!).pathname, "/");
  workspace.facilities = ["poulsbo"];
  assert.equal((await hit("/api/club-rating/players")).status, 403);
  assert.equal((await hit("/")).headers.get("x-middleware-next"), "1");
  workspace.suspended = true;
  assert.equal((await hit("/api/staff-management/session")).status, 403);
});
