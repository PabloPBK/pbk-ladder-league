import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { currentRenewalText, ratingEmailStatus } from "../lib/data/club-rating-email";
import { RatingEmailSubmissionError, retrieveRatingEmail, submitRatingEmail } from "../lib/server/club-rating-resend";

const player = "00000000-0000-4000-8000-000000000001";
const staff = "00000000-0000-4000-8000-000000000002";
const old = "00000000-0000-4000-8000-000000000003";
const fresh = "00000000-0000-4000-8000-000000000004";
const nonRenewal = "00000000-0000-4000-8000-000000000005";
const provider = "00000000-0000-4000-8000-000000000006";

test("Club Rating sends the existing text through Resend with a scoped idempotency key and delivery lookup", async () => {
  const info = { id: fresh, subject: "Original subject", message_body: "Original template", recipient_email: "delivered@resend.dev" };
  const id = await submitRatingEmail("mock-token", info, async (input, init) => {
    assert.equal(input, "https://api.resend.com/emails");
    const request = new Request(input, init);
    assert.equal(request.headers.get("Idempotency-Key"), "club-rating/" + fresh);
    assert.deepEqual(await request.json(), {
      from: "Pickleball Kingdom – Club Ratings <ratings@mail.pbknw.com>",
      to: ["delivered@resend.dev"], subject: "Original subject", text: "Original template",
    });
    return Response.json({ id: provider });
  });
  assert.equal(id, provider);
  await assert.rejects(submitRatingEmail("mock-token", info, async () => {
    throw new Error("ambiguous connection reset");
  }), (error: unknown) => error instanceof RatingEmailSubmissionError && error.status === "unconfirmed");
  await assert.rejects(submitRatingEmail("mock-token", info, async () =>
    Response.json({ name: "suppressed", message: "Account suppression" }, { status: 422 }),
  ), (error: unknown) => error instanceof RatingEmailSubmissionError && error.status === "suppressed");
  assert.deepEqual(await retrieveRatingEmail("mock-token",provider,async () =>
    Response.json({ last_event: "bounced", bounce: { message: "Unknown mailbox" } })),
  { status:"bounced",provider_event:"bounced",failure_reason:"Unknown mailbox" });
  assert.deepEqual(["sent","delivered","delivery_delayed","bounced","failed","suppressed","complained"].map(ratingEmailStatus),
    ["sent","delivered","delayed","bounced","failed","suppressed","complained"]);
  assert.equal(currentRenewalText("Next mandatory renewal: 2026-10-01", "2027-01-03"), "Next mandatory renewal: 2027-01-03");
});

test("live migration SQL gates the backlog, stages each club's renewal once, and restricts retries", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create schema pbk_poulsbo_rating;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${staff}');
    create table public.club_rating_players(id uuid primary key,email text,email_opted_out boolean);
    create table public.club_rating_notifications(id uuid primary key,club_rating_player_id uuid,notification_type text,
      recipient_email text,subject text,message_body text,delivery_status text default 'pending',
      last_error text,sent_at timestamptz,created_at timestamptz,automatic_renewal_delivery boolean);
    create table public.club_rating_announcement_emails(like public.club_rating_notifications including all);
    create table pbk_poulsbo_rating.club_rating_players(like public.club_rating_players including all);
    create table pbk_poulsbo_rating.club_rating_notifications(like public.club_rating_notifications including all);
    create table pbk_poulsbo_rating.club_rating_announcement_emails(like public.club_rating_announcement_emails including all);
    insert into public.club_rating_players values ('${player}','lynnwood@example.org',false);
    insert into pbk_poulsbo_rating.club_rating_players values ('${player}','poulsbo@example.org',false);
    insert into public.club_rating_notifications(id, club_rating_player_id, notification_type, recipient_email,subject,message_body,created_at,automatic_renewal_delivery)
      values ('${old}','${player}','renewal_extended','lynnwood@example.org','Old','Old text','2026-12-01',true),
        ('${fresh}','${player}','renewal_extended','lynnwood@example.org','Renewal','Existing text','2026-12-16',true),
        ('${nonRenewal}','${player}','first_session','lynnwood@example.org','First session','Existing text','2026-12-16',false);
    insert into pbk_poulsbo_rating.club_rating_notifications select id,club_rating_player_id,notification_type,
      'poulsbo@example.org',subject,message_body,delivery_status,last_error,sent_at,created_at,automatic_renewal_delivery from public.club_rating_notifications;
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261215185120_club_rating_resend_delivery.sql", import.meta.url), "utf8"));
  const stage = (club: string,id: string,renewal: boolean) => db.query(
    "select public.stage_club_rating_resend($1,'notification',$2,$3) as staged",[club,id,renewal],
  ).then(r=>r.rows[0]);
  assert.deepEqual(await stage("lynnwood",fresh,true),{staged:false});
  await db.exec("update public.club_rating_email_cutover set enabled_after='2026-12-15'");
  assert.deepEqual(await stage("lynnwood",old,true),{staged:false});
  assert.deepEqual(await stage("poulsbo",nonRenewal,true),{staged:false});
  assert.deepEqual(await stage("lynnwood",fresh,true),{staged:true});
  assert.deepEqual(await stage("lynnwood",fresh,true),{staged:false});
  assert.deepEqual(await stage("poulsbo",fresh,true),{staged:true});
  const rows = (await db.query<{ id: string; club: string }>("select id,club from public.club_rating_email_deliveries order by club")).rows;
  const [l,p] = rows.map(row=>row.id);
  await db.exec("update public.club_rating_email_deliveries set status='sending'");
  assert.deepEqual((await db.query("select public.finish_club_rating_resend($1,'sent',$2,null) as finished",[l,provider])).rows,[{finished:true}]);
  assert.deepEqual((await db.query("select public.finish_club_rating_resend($1,'failed',null,'Bad address') as finished",[p])).rows,[{finished:true}]);
  const retry = (club: string,id: string,email: string) => db.query(
    "select public.retry_club_rating_resend($1,$2,$3,$4,$5) as id",[club,player,id,staff,email],
  );
  await assert.rejects(retry("lynnwood",p,"new@example.org"),/retry is unavailable/);
  await assert.rejects(retry("lynnwood",l,"new@example.org"),/cannot be retried/);
  await db.exec("update pbk_poulsbo_rating.club_rating_players set email_opted_out=true");
  await assert.rejects(retry("poulsbo",p,"new@example.org"),/opted out/);
  await db.exec("update pbk_poulsbo_rating.club_rating_players set email_opted_out=false");
  await db.query("update public.club_rating_email_deliveries set status='bounced' where id=$1",[p]);
  await assert.rejects(retry("poulsbo",p,"poulsbo@example.org"),/blocked/);
  const testRetry = await retry("poulsbo",p,"new@example.org");
  await assert.rejects(retry("poulsbo",p,"new@example.org"),/cannot be retried/);
  assert.deepEqual((await db.query("select email from pbk_poulsbo_rating.club_rating_players")).rows,[{email:"new@example.org"}]);
  assert.deepEqual((await db.query("select email from public.club_rating_players")).rows,[{email:"lynnwood@example.org"}]);
  assert.equal(testRetry.rows.length,1);
  await db.exec("set role authenticated");
  await assert.rejects(retry("poulsbo",p,"new@example.org"),/permission denied/);
  await db.exec("reset role");
});

test("queues one reminder per current renewal deadline for eligible players at each club", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create schema pbk_poulsbo_rating;
    create table auth.users(id uuid primary key);
    create table public.club_rating_players(
      id uuid primary key, email text, email_opted_out boolean, period_deadline date, rating_status text
    );
    create table pbk_poulsbo_rating.club_rating_players(like public.club_rating_players including all);
    create function public.test_rating_today() returns date language sql
      as $$ select (now() at time zone 'America/Los_Angeles')::date $$;
    insert into public.club_rating_players values
      ('${player}', 'lynnwood@example.org', false, public.test_rating_today() + 7, 'qualified'),
      ('${old}', 'opted-out@example.org', true, public.test_rating_today() + 7, 'qualified'),
      ('${fresh}', 'overdue@example.org', false, public.test_rating_today() - 1, 'qualified'),
      ('${nonRenewal}', 'provisional@example.org', false, public.test_rating_today(), 'provisional');
    insert into pbk_poulsbo_rating.club_rating_players values
      ('${player}', 'poulsbo@example.org', false, public.test_rating_today() + 1, 'qualified'),
      ('${old}', 'future@example.org', false, public.test_rating_today() + 8, 'qualified'),
      ('${fresh}', 'email missing', false, public.test_rating_today() + 7, 'qualified');
  `);
  for (const migration of ["20261215185120_club_rating_resend_delivery.sql", "20261216183500_club_rating_renewal_reminders.sql"]) {
    await db.exec(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
  }
  const queue = () => db.query<{ count: number }>("select public.queue_club_rating_renewal_reminders() as count")
    .then(result => result.rows[0].count);
  assert.equal(await queue(), 0);
  await db.exec("update public.club_rating_email_cutover set enabled_after=now()");
  assert.equal(await queue(), 2);
  assert.equal(await queue(), 0);
  const delivery = await db.query<{ club: string; recipient_email: string; message_body: string }>(
    "select club, recipient_email, message_body from public.club_rating_email_deliveries order by club");
  assert.equal(delivery.rows[0].recipient_email, "lynnwood@example.org");
  assert.match(delivery.rows[0].message_body, /Pickleball Kingdom Lynnwood/);
  assert.equal(delivery.rows[1].recipient_email, "poulsbo@example.org");
  assert.match(delivery.rows[1].message_body, /Pickleball Kingdom Poulsbo/);
  await db.exec("update public.club_rating_players set period_deadline=public.test_rating_today()+6 where id='" + player + "'");
  assert.equal(await queue(), 1);
  await db.exec("set role anon");
  await assert.rejects(queue(), /permission denied/);
});
