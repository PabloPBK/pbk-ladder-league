import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { EMAIL_TYPES, pacificDate, personalizeEmail, validateEmailCopy } from "../lib/data/pb101-email";
import { getPB101EmailTemplate } from "../lib/server/pb101-email-templates";

test("the approved journey retains its days and template copy, with validated personalization", () => {
  assert.deepEqual(EMAIL_TYPES.map(({ day }) => day), [0, 2, 4, 6, 9]);
  for (const { day } of EMAIL_TYPES) {
    const copy = getPB101EmailTemplate(day, { firstName: "{{firstName}}" });
    assert.doesNotThrow(() => validateEmailCopy({ subject: copy.subject, body: copy.text }));
    const personalized = personalizeEmail({ subject: copy.subject, body: copy.text }, "Jules", "2026-12-31");
    assert.deepEqual(personalized, {
      subject: getPB101EmailTemplate(day, { firstName: "Jules" }).subject,
      body: getPB101EmailTemplate(day, { firstName: "Jules" }).text,
    });
  }
  assert.throws(() => validateEmailCopy({ subject: "Welcome\nBcc: someone", body: "Hello" }));
  assert.throws(() => validateEmailCopy({ subject: "Welcome", body: "Hi {{first_name}}" }));
  assert.throws(() => validateEmailCopy({ subject: "Welcome", body: "Hi {{firstName}" }));
  assert.equal(pacificDate(new Date("2026-12-02T04:00:00Z")), "2026-12-01");
});

test("database claims, retries, and membership cancellation fail closed", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.pb101_guests (
        id uuid primary key default gen_random_uuid(), first_name text not null,
        last_name text not null, email text not null, email_consent_at timestamptz,
        email_opted_out boolean not null default false, status text not null default 'active',
        membership_decision text
      );
      create table public.pb101_email_log (
        id uuid primary key default gen_random_uuid(), guest_id uuid not null references public.pb101_guests,
        email_type text not null, recipient_email text not null, subject text, scheduled_at timestamptz not null,
        status text not null default 'pending', sent_at timestamptz, provider_message_id text,
        error_message text, created_at timestamptz not null default now(), unique (guest_id,email_type)
      );
      create table public.pb101_google_oauth (id integer primary key, updated_at timestamptz not null);
      create function public.claim_pb101_email(p_email_id uuid) returns setof public.pb101_email_log
        language sql as 'select * from public.pb101_email_log where id = p_email_id';
    `);
    const migrations = await readdir("supabase/migrations");
    const migration = migrations.find((name) => name.endsWith("pb101_email_automation.sql"));
    assert.ok(migration);
    await db.exec(await readFile(`supabase/migrations/${migration}`, "utf8"));
    await db.exec(`
      insert into public.pb101_guests(first_name,last_name,email,email_consent_at)
        values ('Jules','Sample','jules@example.com',now()), ('Ari','Sample','ari@example.com',now()),
          ('Sam','Sample','sam@example.com',null);
      insert into public.pb101_email_log(guest_id,email_type,recipient_email,scheduled_at,created_at)
        select id,k,email,case k when 'day_2' then now()+interval '20 minutes'
          when 'day_9' then now()-interval '1 day' else now() end,
          case k when 'day_4' then now()-interval '10 minutes' else now() end
        from public.pb101_guests cross join unnest(array['welcome','day_2','day_4','day_6','day_9']) k;
    `);
    const claim = (type: string, email = "jules@example.com") => db.query(
      "select (public.claim_pb101_email((select id from public.pb101_email_log where email_type=$1 and recipient_email=$2))).id",
      [type, email],
    );
    const value = async (sql: string, parameters: unknown[] = []) =>
      Object.values((await db.query(sql, parameters)).rows[0] as Record<string, unknown>)[0];
    const reserve = (type: string, email = "jules@example.com") => value(
      "select public.pb101_reserve_email_submission((select id from public.pb101_email_log where email_type=$1 and recipient_email=$2))",
      [type, email],
    );

    assert.equal((await claim("welcome")).rows.length, 0);
    assert.equal(await value("select public.pb101_set_email_automation(true, gen_random_uuid())"), false);
    assert.equal(await value("select has_function_privilege('authenticated','public.claim_pb101_email(uuid)','EXECUTE')"), false);
    assert.equal(await value("select has_table_privilege('anon','public.pb101_email_templates','SELECT')"), false);

    await db.exec("update public.pb101_email_automation set enabled_at=now()-interval '1 minute'");
    assert.equal((await claim("day_2")).rows.length, 0);
    assert.equal((await claim("day_4")).rows.length, 0);
    assert.equal((await claim("day_9")).rows.length, 0);
    const claims = await Promise.all([claim("welcome"), claim("welcome")]);
    assert.equal(claims[0].rows.length + claims[1].rows.length, 1);
    assert.deepEqual(await Promise.all([reserve("welcome"), reserve("welcome")]), [true, false]);
    assert.equal((await claim("welcome", "sam@example.com")).rows.length, 1);
    assert.equal(await reserve("welcome", "sam@example.com"), false);

    await db.exec(`
      update public.pb101_email_log set status='sent',sent_at=now(),provider_message_id='test-provider-id'
        where email_type='welcome' and recipient_email='jules@example.com';
      update public.pb101_email_log set status='failed',retry_safe=true,error_message='Rate limited'
        where email_type='day_6' and recipient_email='ari@example.com';
      update public.pb101_email_log set status='failed',retry_safe=false,error_message='Uncertain'
        where email_type='day_2' and recipient_email='ari@example.com';
    `);
    const retry = (type: string) => value(
      "select public.pb101_retry_failed_email((select id from public.pb101_email_log where email_type=$1 and recipient_email='ari@example.com'))",
      [type],
    );
    assert.equal(await retry("day_2"), false);
    assert.equal(await retry("day_6"), true);
    assert.equal(await retry("day_6"), false);
    await db.exec(`
      update public.pb101_guests set membership_decision='converted' where email='jules@example.com';
      update public.pb101_guests set membership_decision='declined' where email='ari@example.com';
    `);
    assert.equal(await value("select count(*)::integer from public.pb101_email_log where status='pending' and recipient_email in ('jules@example.com','ari@example.com')"), 0);
    assert.equal(await value("select provider_message_id from public.pb101_email_log where status='sent'"), "test-provider-id");
    const counts = await value("select public.pb101_email_counts()") as Record<string, number>;
    assert.equal(counts.cancelled, 8);
    assert.equal(counts.sent, 1);
    assert.equal(counts.failed, 1);
    const history = await db.query("select status,error_message from public.pb101_email_list(true,'ari sample',null,'cancelled',null,null,0)");
    assert.equal(history.rows.length, 4);
    assert.match(JSON.stringify(history.rows), /Guest declined membership/);
  } finally {
    await db.close();
  }
});

test("registration scheduling respects consent and DST, and Gmail reports definitive versus uncertain outcomes", async (t) => {
  const key = Buffer.alloc(32, 5);
  const iv = Buffer.alloc(12, 1);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const content = Buffer.concat([cipher.update("test refresh token", "utf8"), cipher.final()]);
  const encrypted = ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), content.toString("base64url")].join(":");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
  process.env.LEAGUE_SUPABASE_SECRET_KEY = "test-only";
  process.env.GOOGLE_CLIENT_ID = "test-only";
  process.env.GOOGLE_CLIENT_SECRET = "test-only";
  process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = key.toString("hex");
  let consent = false;
  let sentStatus = 200;
  let schedule: { email_type: string; scheduled_at: string }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/pb101_guests")) {
      return Response.json({
        id: "fixture", email: "jules@example.com", trial_start_date: "2026-10-31",
        status: "active", email_opted_out: false, email_consent_at: consent ? "2026-10-31" : null,
      });
    }
    if (url.pathname.endsWith("/pb101_email_log")) {
      schedule = JSON.parse(String(options?.body));
      return Response.json(schedule);
    }
    if (url.pathname.endsWith("/pb101_google_oauth")) {
      return Response.json([{ sender_email: "pablo@pickleballkingdomlynnwood.com", refresh_token: encrypted }]);
    }
    if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "fixture-access" });
    if (url.hostname === "openidconnect.googleapis.com") {
      return Response.json({ email: "pablo@pickleballkingdomlynnwood.com", email_verified: true });
    }
    if (url.hostname === "gmail.googleapis.com") {
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer fixture-access");
      return Response.json(sentStatus === 200 ? { id: "fixture-message" } : {}, { status: sentStatus });
    }
    throw new Error(`Unexpected request: ${url.hostname}${url.pathname}`);
  });

  const { schedulePB101Emails } = await import("../lib/server/pb101-email-scheduler");
  const { sendPB101Email, verifyPB101Gmail, PB101GmailError } = await import("../lib/server/pb101-gmail");
  assert.equal(await schedulePB101Emails("fixture"), 0);
  consent = true;
  assert.equal(await schedulePB101Emails("fixture"), 5);
  assert.deepEqual(schedule.map(({ scheduled_at }) => scheduled_at), [
    "2026-10-31T17:00:00.000Z", "2026-11-02T18:00:00.000Z", "2026-11-04T18:00:00.000Z",
    "2026-11-06T18:00:00.000Z", "2026-11-09T18:00:00.000Z",
  ]);
  const token = await verifyPB101Gmail();
  const send = () => sendPB101Email({ to: "jules@example.com", subject: "Fixture", text: "Test" }, token);
  assert.equal(await send(), "fixture-message");
  sentStatus = 429;
  await assert.rejects(send, (error) => error instanceof PB101GmailError && error.safeToRetry);
  sentStatus = 503;
  await assert.rejects(send, (error) => error instanceof PB101GmailError && !error.safeToRetry && error.uncertain);
});
