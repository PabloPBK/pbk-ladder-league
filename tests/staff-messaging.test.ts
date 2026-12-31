import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { locationGroups, locationSelection, messageLocation, acknowledgmentRecipients, readBoardEmployeeDraft, readDraft, recipientModeFor, resolveMessageAudience, selectRecipientMode, type AudienceEmployee } from "../lib/data/staff-messaging";
import { ResendSubmissionError, retrieveStaffEmailStatus, submitStaffEmail } from "../lib/server/staff-messaging-resend";

const owner = "00000000-0000-4000-8000-000000000001";
const reader = "00000000-0000-4000-8000-000000000002";
const coworker = "00000000-0000-4000-8000-000000000003";
const shared = "00000000-0000-4000-8000-000000000004";
const secondStation = "00000000-0000-4000-8000-000000000005";
const draft = "00000000-0000-4000-8000-000000000010";
const privateDraft = "00000000-0000-4000-8000-000000000011";
const revision = "00000000-0000-4000-8000-000000000020";

test("staff communications scopes messages, freezes the preview, and safely tracks receipts, reminders and email jobs", async t => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create schema auth;
    create table auth.users (
      id uuid primary key, email text, raw_app_meta_data jsonb default '{}', email_confirmed_at timestamptz,
      invited_at timestamptz, banned_until timestamptz
    );
    create table public.staff_users (user_id uuid primary key, first_name text, last_name text, job_position text);
    create table public.staff_lifecycle_owner (owner_id uuid primary key);
    create table public.staff_account_suspensions (user_id uuid primary key);
    create table public.staff_facility_assignments (user_id uuid, facility_code text);
    create table public.communication_employees (
      id uuid primary key default gen_random_uuid(), staff_user_id uuid unique references auth.users(id),
      display_name text not null, preferred_email text unique not null, position text not null,
      facilities text[] not null, active boolean not null, email_notifications boolean not null
    );
    insert into auth.users(id,email,email_confirmed_at) values
      ('${owner}','owner@example.invalid',now()), ('${reader}','reader@example.invalid',now()),
      ('${coworker}','coworker@example.invalid',now()), ('${shared}','shared@example.invalid',now());
    insert into public.staff_users values
      ('${owner}','Operations','Owner','Manager'), ('${reader}','Ana','Employee','Coach'),
      ('${coworker}','Bo','Employee','Front Desk'), ('${shared}','Front Desk','Computer','Workstation');
    insert into public.staff_lifecycle_owner values ('${owner}');
    insert into public.staff_facility_assignments values
      ('${owner}','poulsbo'), ('${reader}','lynnwood'), ('${coworker}','poulsbo'), ('${shared}','lynnwood');
  `);
  for (const migration of ["20261212184145_sync_staff_communications_directory.sql", "20261212202713_staff_communications_messaging.sql"]) {
    await db.exec(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
  }
  await db.query("update communication_employees set email_notifications=true,preferred_email='preferred@example.invalid' where staff_user_id=$1", [reader]);
  const [employee, secondEmployee] = (await db.query<{ id: string }>(
    "select id from communication_employees where staff_user_id in ($1,$2) order by staff_user_id", [reader,coworker],
  )).rows.map(r => r.id);
  await db.query(`insert into public.communication_messages(id,revision,author_id,subject,body,priority,requires_acknowledgment,
    notify_by_email,audience_facilities,audience_positions,audience_employees)
    values ($1,$2,$3,'Schedule update','New rotation starts Monday.','important',true,true,ARRAY['lynnwood'],ARRAY['Front Desk'],ARRAY[$4]::uuid[]),
      ($5,$2,$3,'Private note','Only the selected employee may read this.','normal',false,false,'{}','{}',ARRAY[$4]::uuid[])`,
    [draft,revision,owner,employee,privateDraft]);
  const audience = (actor: string, id: string | null) => db.query<{ id: string; name: string }>(
    "select id,name from public.staff_communication_audience($1,$2)", [actor,id],
  ).then(result => result.rows);
  const send = (actor: string, id: string, recipients: string[], emailAvailable = true) => db.query(
    "select public.send_staff_communication($1,$2,$3,$4,$5) as count", [actor,id,revision,recipients,emailAvailable],
  ).then(result => result.rows);
  const inbox = (actor: string, id: string | null = null, archived = false) => db.query<{ subject: string; body: string | null }>(
    "select subject,body from public.staff_communication_inbox($1,$2,$3,0)", [actor,archived,id],
  ).then(result => result.rows);
  const receipt = (actor: string, id: string, operation: string) => db.query(
    "select public.update_staff_communication_receipt($1,$2,$3) as changed", [actor,id,operation],
  ).then(result => result.rows);
  const unread = (actor: string) => db.query("select public.staff_communication_unread($1) as result",[actor])
    .then(result => result.rows);
  const remind = () => db.query("select public.remind_staff_communication($1,$2,true) as count",[owner,draft])
    .then(result => result.rows);

  assert.deepEqual((await audience(owner,draft)).map(r => r.id), [employee,secondEmployee]);
  assert.equal((await audience(owner,null)).some(r => r.name === "Front Desk Computer"), false);
  await assert.rejects(audience(reader,draft), /owner required/);
  await assert.rejects(send(reader,draft,[employee,secondEmployee]), /owner required/);
  await assert.rejects(send(owner,draft,[employee]), /Recipients changed/);
  await assert.rejects(send(owner,draft,[employee,secondEmployee],false), /Email is unavailable/);
  assert.deepEqual(await inbox(reader), []);
  assert.deepEqual((await db.query("select * from public.communication_message_recipients")).rows, []);
  assert.deepEqual(await send(owner,draft,[employee,secondEmployee,employee]), [{ count: 2 }]);
  await assert.rejects(send(owner,draft,[employee,secondEmployee]), /Draft changed/);
  assert.deepEqual(await send(owner,privateDraft,[employee],false), [{ count: 1 }]);
  assert.deepEqual(await inbox(coworker,privateDraft), []);
  assert.deepEqual(await receipt(coworker,privateDraft,"acknowledge"), [{ changed: false }]);
  assert.deepEqual(await inbox(owner,draft), []);
  assert.deepEqual(await unread(shared), [{ result: { available: false, count: 0 } }]);
  assert.deepEqual(await unread(reader), [{ result: { available: true, count: 2 } }]);
  assert.deepEqual(await inbox(coworker), [{ subject: "Schedule update", body: null }]);
  assert.deepEqual(await inbox(coworker,draft), [{ subject: "Schedule update", body: "New rotation starts Monday." }]);
  assert.deepEqual(await receipt(reader,draft,"open"), [{ changed: true }]);
  assert.deepEqual(await receipt(coworker,draft,"open"), [{ changed: true }]);
  assert.deepEqual(await receipt(reader,draft,"acknowledge"), [{ changed: true }]);
  assert.deepEqual(await receipt(reader,privateDraft,"acknowledge"), [{ changed: false }]);
  assert.deepEqual(await unread(coworker), [{ result: { available: true, count: 0 } }]);

  assert.deepEqual(await remind(), [{ count: 1 }]);
  assert.deepEqual(await remind(), [{ count: 0 }]);
  assert.deepEqual(await unread(coworker), [{ result: { available: true, count: 1 } }]);
  assert.deepEqual(await receipt(coworker,draft,"archive"), [{ changed: true }]);
  assert.deepEqual(await inbox(coworker), []);
  assert.equal((await inbox(coworker,null,true)).length, 1);
  assert.deepEqual(await receipt(coworker,draft,"restore"), [{ changed: true }]);

  await t.test("the Lynnwood station protects private messages and records acknowledgments", async () => {
    await db.query("update auth.users set email='info@pickleballkingdomlynnwood.com' where id=$1", [shared]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261213182122_lynnwood_staff_message_station.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261214164205_employee_board_acknowledgment_alert.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261215180030_enable_second_lynnwood_message_station.sql", import.meta.url), "utf8"));
    await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,'fd2@pickleballkingdomlynnwood.com',now())", [secondStation]);
    await db.query("insert into public.staff_users values ($1,'Front Desk','2','Front Desk',true)", [secondStation]);
    await db.query("insert into public.communication_employees(staff_user_id,display_name,preferred_email,position,facilities,active,email_notifications) values ($1,'Front Desk 2','fd2@pickleballkingdomlynnwood.com','Front Desk',array['lynnwood'],true,false)", [secondStation]);
    const boardAlert = async (actor: string) => (await db.query<{ alert: { count: number; messageId: string | null } | null }>(
      "select public.staff_message_board_acknowledgments($1) as alert", [actor],
    )).rows[0].alert;
    const call = async <T,>(name: string, args: unknown[] = []) => (await db.query<{ value: T }>(
      "select public.staff_message_station_" + name + "(" + args.map((_, index) => "$" + (index + 1)).join(",") + ") as value",
      args,
    )).rows[0].value;
    type Home = {
      employees: { id: string; name: string; pinReady: boolean }[];
      announcements: { id: string; title: string }[];
    };
    type Opened = { message?: { body: string; acknowledged_at: string }; locked?: boolean; error?: string };

    assert.equal(await call("home", [reader]), null);
    assert.equal(await call("home", [secondStation]), null);
    await db.query("insert into staff_facility_assignments values ($1,'lynnwood')", [secondStation]);
    assert.equal((await audience(owner,null)).some(r => r.name === "Front Desk 2"), false);
    assert.deepEqual(await inbox(secondStation), []);
    assert.deepEqual(await call("home", [secondStation]), await call("home", [shared]));
    await db.query("insert into staff_account_suspensions values ($1)", [secondStation]);
    assert.equal(await call("home", [secondStation]), null);
    await db.query("delete from staff_account_suspensions where user_id=$1", [secondStation]);
    assert.equal(await call("pin", [shared, "654321"]), null);
    assert.equal(await call("pin", [coworker, "654321"]), null);
    assert.deepEqual(await call("pin", [reader, "123456"]), { configured: true });
    assert.deepEqual((await call<Home>("home", [shared])).employees,
      [{ id: reader, name: "Ana Employee", pinReady: true }]);
    assert.equal(await call("unlock", [reader, reader, "123456"]), null);
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal(await call("unlock", [shared, reader, "000000"]), null);
    }
    assert.equal(await call("unlock", [shared, reader, "123456"]), null);
    await db.exec("update staff_communications_private.station_attempts set window_start = now() - interval '16 minutes'");
    const token = await call<string>("unlock", [shared, reader, "123456"]);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.deepEqual(await call("message", [secondStation, token, privateDraft, false]), { locked: true });
    assert.equal(await call("unlock", [secondStation, reader, "654321"]), null);
    const secondToken = await call<string>("unlock", [secondStation, reader, "123456"]);
    assert.match(secondToken, /^[a-f0-9]{64}$/);
    assert.deepEqual(await call("message", [shared, secondToken, privateDraft, false]), { locked: true });
    assert.deepEqual(await call("message", [reader, token, privateDraft, false]), { locked: true });
    assert.deepEqual(await call("message", [shared, token, privateDraft, true]),
      { error: "This message does not require acknowledgment." });
    assert.equal((await call<Opened>("message", [shared, token, privateDraft, false])).message?.body,
      "Only the selected employee may read this.");
    assert.deepEqual((await call<Home>("home", [shared])).employees, []);
    await db.query("update communication_message_recipients set acknowledged_at=null where message_id=$1 and employee_id=$2", [draft, employee]);
    assert.deepEqual(await boardAlert(shared), { count: 0, messageId: null });
    await db.query("update communication_messages set audience_all=true where id in ($1,$2)", [draft, privateDraft]);
    assert.deepEqual(await boardAlert(shared), { count: 1, messageId: null });
    assert.deepEqual(await boardAlert(secondStation), { count: 1, messageId: null });
    assert.deepEqual(await boardAlert(reader), { count: 1, messageId: draft });
    assert.deepEqual(await boardAlert(owner), { count: 1, messageId: null });
    assert.equal(await boardAlert(privateDraft), null);
    assert.equal((await call<Home>("home", [shared])).employees.length, 1);
    assert.ok((await call<Opened>("message", [shared, token, draft, true])).message?.acknowledged_at);
    assert.deepEqual(await boardAlert(shared), { count: 0, messageId: null });
    assert.deepEqual(await boardAlert(reader), { count: 0, messageId: null });
    await db.query("update communication_messages set audience_all=false where id in ($1,$2)", [draft, privateDraft]);
    const acknowledgment = await db.query<{ acknowledged_at: Date | null }>(
      "select acknowledged_at from communication_message_recipients where message_id=$1 and employee_id=$2", [draft, employee],
    );
    assert.ok(acknowledgment.rows[0].acknowledged_at);
    await call("session", [shared, token, true]);
    assert.deepEqual(await call("message", [shared, token, draft, false]), { locked: true });
    await db.query("update communication_message_recipients set acknowledged_at=null where message_id=$1 and employee_id=$2", [draft, employee]);
    const expiringToken = await call<string>("unlock", [shared, reader, "123456"]);
    await db.exec("update staff_communications_private.station_sessions set expires_at = now() - interval '1 second'");
    assert.deepEqual(await call("message", [shared, expiringToken, draft, true]), { locked: true });
    await receipt(reader,draft,"acknowledge");

    await assert.rejects(call("announcement", [reader, "Board", "Staff-only publishing", null]), /owner required/);
    const [announcement] = await call<Home["announcements"]>("announcement", [owner, "Court setup", "Use courts 3 and 4.", null]);
    assert.equal((await call<Home>("home", [shared])).announcements[0].title, "Court setup");
    assert.deepEqual(await call("home", [secondStation]), await call("home", [shared]));
    await call("announcement", [owner, null, null, null, announcement.id]);
    assert.deepEqual((await call<Home>("home", [shared])).announcements, []);

    await db.exec(await readFile(new URL("../supabase/migrations/20261213184322_staff_can_post_lynnwood_announcements.sql", import.meta.url), "utf8"));
    type ManagedAnnouncement = Home["announcements"][number] & { can_remove: boolean };
    const [staffPost] = await call<ManagedAnnouncement[]>("announcement", [reader, "Open play", "Setup starts at 5.", null]);
    assert.equal(staffPost.can_remove, true);
    assert.equal((await call<Home>("home", [shared])).announcements[0].title, "Open play");
    assert.equal((await call<ManagedAnnouncement[]>("announcement", [coworker]))[0].can_remove, false);
    await assert.rejects(call("announcement", [coworker, null, null, null, staffPost.id]), /removal is unavailable/);
    await assert.rejects(call("announcement", [shared, "Blocked", "Shared account", null]), /individual staff account/);
    await db.query("insert into staff_account_suspensions values ($1)", [coworker]);
    await assert.rejects(call("announcement", [coworker, "Blocked", "Suspended account", null]), /individual staff account/);
    await db.query("delete from staff_account_suspensions where user_id=$1", [coworker]);
    assert.equal((await call<ManagedAnnouncement[]>("announcement", [owner]))[0].can_remove, true);
    assert.deepEqual(await call("announcement", [reader, null, null, null, staffPost.id]), []);
    const [secondPost] = await call<ManagedAnnouncement[]>("announcement", [coworker, "Court change", "Use court 4.", 1]);
    assert.deepEqual(await call("announcement", [owner, null, null, null, secondPost.id]), []);
    await db.exec("set role authenticated");
    await assert.rejects(call("home", [shared]), /permission denied/);
    await assert.rejects(call("announcement", [reader]), /permission denied/);
    await assert.rejects(boardAlert(reader), /permission denied/);
    await db.exec("reset role");
  });

  assert.deepEqual((await db.query(`select kind,recipient_email,submission_status,delivery_status
    from public.communication_email_deliveries`)).rows,
  [{ kind: "message", recipient_email: "preferred@example.invalid", submission_status: "pending", delivery_status: null }]);
  const firstClaim = await db.query("select id,can_send,attempts from public.claim_staff_communication_emails(5)");
  assert.equal(firstClaim.rows.length, 1);
  assert.deepEqual((await db.query("select * from public.claim_staff_communication_emails(5)")).rows, []);
  await db.query("update communication_email_deliveries set leased_until=now()-interval '5 minutes',first_attempt_at=now()-interval '24 hours'");
  assert.deepEqual((await db.query("select * from public.claim_staff_communication_emails(5)")).rows, []);
  assert.deepEqual((await db.query("select submission_status from public.communication_email_deliveries")).rows, [{ submission_status: "unconfirmed" }]);

  await t.test("live selection and the database sender resolve the same recipient IDs", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261212223908_staff_communications_recipient_modes.sql", import.meta.url), "utf8"));
    const active = (await db.query<AudienceEmployee>("select * from public.staff_communication_audience($1,null)", [owner])).rows;
    const filters = {
      audience_all: false, audience_facilities: ["lynnwood"] as ["lynnwood"], audience_positions: ["Front Desk"],
      audience_employees: [employee],
    };
    for (const mode of ["individual", "all", "facility", "position", "custom"] as const) {
      const selection = selectRecipientMode(mode, filters);
      const backend = (await db.query<{ id: string }>(
        "select e.id from staff_communications_private.audience(jsonb_populate_record(null::public.communication_messages, $1::jsonb)) e order by e.id",
        [JSON.stringify(selection)],
      )).rows.map(person => person.id);
      assert.deepEqual(resolveMessageAudience(active, selection).map(person => person.id).sort(), backend, mode);
    }
    for (const {label, codes} of locationGroups) {
      const selection = locationSelection(codes);
      const form = new FormData();
      form.set("subject", "New shifts");
      form.set("body", "Check the schedule");
      form.set("priority", "normal");
      form.set("recipient_mode", selection.audience_mode);
      form.set("employee", employee);
      for (const code of codes) form.append("facility", code);
      const saved = readDraft(form);
      assert.equal(messageLocation(saved), label);
      assert.equal(saved.audience_all, false);
      assert.equal(saved.post_to_lynnwood_board, false);
      assert.deepEqual(saved.audience_employees, []);
      const backend = (await db.query<{ id: string }>(
        "select e.id from staff_communications_private.audience(jsonb_populate_record(null::public.communication_messages, $1::jsonb)) e order by e.id",
        [JSON.stringify(saved)],
      )).rows.map(person => person.id);
      assert.deepEqual(resolveMessageAudience(active, selection).map(person => person.id).sort(), backend, label);
    }
    const single = selectRecipientMode("custom", { ...filters, audience_facilities: [], audience_positions: [] });
    await db.query("update public.communication_messages set audience_mode=$1 where id=$2", [single.audience_mode, draft]);
    assert.deepEqual((await db.query("select audience_mode from public.communication_messages where id=$1", [draft])).rows,
      [{ audience_mode: "custom" }]);
  });

  await db.exec("set role authenticated");
  await assert.rejects(inbox(reader,privateDraft), /permission denied/);
  await assert.rejects(db.query("select * from public.communication_messages"), /permission denied/);
  await db.exec("reset role");

  await t.test("an owner can delegate and revoke sending without sharing other authors' drafts", async () => {
    await db.exec(`
      create table public.staff_account_audit (
        actor_id uuid, target_id uuid, target_email text, action text check (action in ('grant')),
        previous_values jsonb, new_values jsonb
      );
    `);
    for (const migration of ["20261208194057_staff_module_permissions.sql", "20261212222751_delegate_staff_communications_sending.sql"]) {
      await db.exec(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
    }
    const senderAccess = (actor: string) => db.query(
      "select public.staff_communication_sender_access($1) as access", [actor],
    ).then(result => result.rows[0]);
    const savePermissions = (actor: string, target: string, overrides: string, expected: string | null) =>
      db.query("select public.save_staff_module_profile($1,$2,'full_admin',$3,$4)", [actor,target,overrides,expected]);
    const profileRevision = async (target: string) => (await db.query<{ revision: string }>(
      "select revision from public.staff_module_profiles where user_id=$1", [target],
    )).rows[0].revision;
    const makeDraft = (id: string, author: string) => db.query(
      "insert into public.communication_messages(id,revision,author_id,subject,body,priority,audience_employees) values ($1,$2,$3,'Delegation test','Draft body','normal',ARRAY[$4]::uuid[])",
      [id,revision,author,secondEmployee],
    );
    const ownerDraft = "00000000-0000-4000-8000-000000000031";
    const delegatedDraft = "00000000-0000-4000-8000-000000000032";
    const unsentDraft = "00000000-0000-4000-8000-000000000033";

    await savePermissions(owner, reader, "{}", null);
    assert.deepEqual(await senderAccess(owner), { access: "owner" });
    assert.deepEqual(await senderAccess(reader), { access: null });
    await assert.rejects(savePermissions(reader, reader, '{"communications":"manage"}', await profileRevision(reader)), /owner required/);
    await savePermissions(owner, reader, '{"communications":"manage"}', await profileRevision(reader));
    await savePermissions(owner, shared, '{"communications":"manage"}', null);
    assert.deepEqual(await senderAccess(reader), { access: "sender" });
    assert.deepEqual(await senderAccess(shared), { access: null });
    await makeDraft(ownerDraft,owner);
    await makeDraft(delegatedDraft,reader);
    await makeDraft(unsentDraft,reader);
    await db.exec(await readFile(new URL("../supabase/migrations/20261213184924_optional_lynnwood_board_message_post.sql", import.meta.url), "utf8"));
    const board = () => db.query<{ author_id: string; title: string; body: string; expires_at: Date | null }>(
      "select author_id,title,body,expires_at from staff_communications_private.station_announcements where retired_at is null",
    )
      .then(result => result.rows);
    await db.query("update communication_messages set post_to_lynnwood_board=true where id=$1", [delegatedDraft]);
    assert.deepEqual(await board(), []);
    assert.deepEqual(await audience(reader,ownerDraft), []);
    await assert.rejects(send(reader,ownerDraft,[secondEmployee]), /Draft changed/);
    await assert.rejects(send(reader,delegatedDraft,[employee],false), /Recipients changed/);
    assert.deepEqual(await send(owner,ownerDraft,[secondEmployee],false), [{ count: 1 }]);
    assert.deepEqual(await board(), []);
    assert.deepEqual(await send(reader,delegatedDraft,[secondEmployee],false), [{ count: 1 }]);
    await assert.rejects(send(reader,delegatedDraft,[secondEmployee],false), /Draft changed/);
    assert.deepEqual(await board(), [{ author_id: reader, title: "Delegation test", body: "Draft body", expires_at: null }]);
    assert.deepEqual((await db.query("select author_id,sender_name from public.communication_messages where id=$1",[delegatedDraft])).rows,
      [{ author_id: reader, sender_name: "Ana Employee" }]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261213193053_allow_board_only_staff_posts.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/migrations/20261214162959_staff_message_board_display_duration.sql", import.meta.url), "utf8"));
    const boardOnlyDraft = "00000000-0000-4000-8000-000000000034";
    const noDestinationDraft = "00000000-0000-4000-8000-000000000035";
    await makeDraft(boardOnlyDraft,reader);
    await makeDraft(noDestinationDraft,reader);
    await db.query(`update communication_messages set audience_employees='{}',
      post_to_lynnwood_board=(id=$1), notify_by_email=true, requires_acknowledgment=true
      where id in ($1,$2)`, [boardOnlyDraft,noDestinationDraft]);
    await db.query("update communication_messages set subject='Board only', lynnwood_board_display_days=7 where id=$1", [boardOnlyDraft]);
    await assert.rejects(send(reader,noDestinationDraft,[],false), /No message destination selected/);
    await assert.rejects(send(reader,boardOnlyDraft,[secondEmployee],false), /Recipients changed/);
    await db.query("update communication_messages set audience_employees=ARRAY[$2]::uuid[] where id=$1", [boardOnlyDraft, secondEmployee]);
    await assert.rejects(send(reader,boardOnlyDraft,[],false), /Recipients changed/);
    await db.query("update communication_messages set audience_employees='{}' where id=$1", [boardOnlyDraft]);
    assert.deepEqual(await send(reader,boardOnlyDraft,[],false), [{ count: 0 }]);
    await assert.rejects(send(reader,boardOnlyDraft,[],false), /Draft changed/);
    assert.deepEqual((await db.query(`select author_id, title, body,
      expires_at - posted_at = interval '7 days' as expires_in_seven_days
      from staff_communications_private.station_announcements where title='Board only'`)).rows,
    [{ author_id: reader, title: "Board only", body: "Draft body", expires_in_seven_days: true }]);
    await db.exec("update staff_communications_private.station_announcements set expires_at=now() where title='Board only'");
    const visibleBoard = await db.query<{ announcements: { title: string }[] }>(
      "select public.staff_message_station_announcement($1) as announcements", [reader],
    );
    assert.deepEqual(visibleBoard.rows[0].announcements.map(post => post.title), ["Delegation test"]);
    assert.deepEqual((await db.query("select employee_id from communication_message_recipients where message_id=$1", [boardOnlyDraft])).rows, []);
    assert.deepEqual((await db.query("select employee_id from communication_email_deliveries where message_id=$1", [boardOnlyDraft])).rows, []);
    assert.deepEqual((await db.query("select status,notify_by_email,requires_acknowledgment from communication_messages where id=$1", [boardOnlyDraft])).rows,
      [{ status: "sent", notify_by_email: false, requires_acknowledgment: false }]);
    await assert.rejects(db.query("select public.remind_staff_communication($1,$2,false)",[reader,draft]), /owner required/);
    await savePermissions(owner, reader, '{"communications":"none"}', await profileRevision(reader));
    assert.deepEqual(await senderAccess(reader), { access: null });
    await assert.rejects(send(reader,unsentDraft,[secondEmployee]), /sending permission required/);
    await db.exec("set role authenticated");
    await assert.rejects(senderAccess(owner), /permission denied/);
    await db.exec("reset role");
  });

  await t.test("both legacy front desk labels target one saved group", async () => {
    await db.query("update staff_users set job_position='Front Desk Only' where user_id=$1", [reader]);
    await db.query("update communication_employees set position='Front Desk Staff' where id=$1", [employee]);
    const legacyDraft = "00000000-0000-4000-8000-000000000040";
    await db.query(`insert into public.communication_messages(id,revision,author_id,subject,body,priority,audience_positions)
      values ($1,$2,$3,'Front desk update','Draft body','normal',ARRAY['Front Desk Staff','Front Desk Only','Front Desk'])`,
      [legacyDraft, revision, owner]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261213183735_unify_front_desk_staff_positions.sql", import.meta.url), "utf8"));
    assert.deepEqual((await db.query("select job_position from staff_users where user_id=$1", [reader])).rows, [{ job_position: "Front Desk" }]);
    const [saved] = (await db.query<{ audience_positions: string[]; revision: string }>(
      "select audience_positions, revision from communication_messages where id=$1", [legacyDraft],
    )).rows;
    assert.deepEqual(saved.audience_positions, ["Front Desk"]);
    assert.notEqual(saved.revision, revision);
    assert.deepEqual((await audience(owner, legacyDraft)).map(item => item.id).sort(), [employee, secondEmployee].sort());
  });
  await t.test("both workstations display only broadcast headlines in urgency order and share pending acknowledgment counts", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261215180938_station_all_staff_broadcasts.sql", import.meta.url), "utf8"));
    const urgent = "00000000-0000-4000-8000-000000000041";
    const normal = "00000000-0000-4000-8000-000000000042";
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,url,priority,audience_all)
      values ($1,$3,$4,'Urgent broadcast','Read in your inbox','https://example.invalid/private','urgent',true),
        ($2,$3,$4,'Normal broadcast','Read in your inbox',null,'normal',true)`,
      [urgent,normal,revision,owner]);
    const recipients = (await audience(owner,urgent)).map(({id}) => id);
    assert.ok(recipients.includes(employee) && recipients.includes(secondEmployee));
    assert.deepEqual(await send(owner,urgent,recipients,false), [{count:recipients.length}]);
    assert.deepEqual(await send(owner,normal,recipients,false), [{count:recipients.length}]);
    const broadcasts = async (actor: string) => (await db.query<{
      id: string; subject: string; priority: string; sent_at: Date; requires_acknowledgment: boolean; pending_acknowledgments: number;
    }>("select * from public.staff_message_station_broadcasts($1)", [actor])).rows;
    const first = await broadcasts(shared);
    assert.deepEqual(first, await broadcasts(secondStation));
    assert.deepEqual(first.map(({ sent_at, ...message }) => {
      assert.ok(sent_at);
      return message;
    }), [
      {id:urgent,subject:"Urgent broadcast",priority:"urgent",requires_acknowledgment:true,pending_acknowledgments:1},
      {id:normal,subject:"Normal broadcast",priority:"normal",requires_acknowledgment:true,pending_acknowledgments:1},
    ]);
    assert.deepEqual(await broadcasts(coworker), []);
    assert.deepEqual(await inbox(secondStation, urgent), []);
    assert.deepEqual(await receipt(reader,normal,"open"), [{changed:true}]);
    assert.deepEqual(await receipt(reader,normal,"acknowledge"), [{changed:true}]);
    assert.equal((await broadcasts(shared))[1].pending_acknowledgments, 0);
    const { rows: [{ token }] } = await db.query<{ token: string }>(
      "select public.staff_message_station_unlock($1,$2,'123456') as token", [secondStation,reader],
    );
    assert.match(token, /^[a-f0-9]{64}$/);
    await db.query("select public.staff_message_station_message($1,$2,$3,true)", [secondStation,token,urgent]);
    assert.equal((await broadcasts(shared))[0].pending_acknowledgments, 0);
    assert.equal((await broadcasts(secondStation))[0].pending_acknowledgments, 0);
    await db.query("update communication_messages set archived_at=now() where id=$1", [urgent]);
    assert.deepEqual((await broadcasts(secondStation)).map(message => message.id), [normal]);
    await db.exec("set role authenticated");
    await assert.rejects(broadcasts(shared), /permission denied/);
    await db.exec("reset role");
  });

  await t.test("board urgency is saved, sorted, and copied from messages posted to the board", async () => {
    await db.query("select public.staff_message_station_announcement($1,'Existing announcement','Existing body')", [owner]);
    await db.exec(await readFile(new URL("../supabase/migrations/20261215181502_employee_board_announcement_urgency.sql", import.meta.url), "utf8"));

    const post = async (actor: string, title: string, urgency: string) => db.query(
      "select public.staff_message_station_announcement_with_urgency($1,$2,'New board post',7,null,$3)",
      [actor,title,urgency],
    );
    await post(owner,"Urgent announcement","urgent");
    await post(reader,"Low urgency announcement","low");
    await assert.rejects(post(owner,"Invalid urgency","other"), /Invalid urgency/);
    await assert.rejects(post(secondStation,"Shared station cannot post","urgent"), /individual staff account/);
    const important = "00000000-0000-4000-8000-000000000043";
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,post_to_lynnwood_board)
      values ($1,$2,$3,'Important announcement','Posted from a message','important',true)`, [important,revision,owner]);
    assert.deepEqual(await send(owner,important,[],false), [{count:0}]);

    const expected = [
      ["Urgent announcement","urgent"], ["Important announcement","important"],
      ["Existing announcement","normal"], ["Low urgency announcement","low"],
    ];
    const board = (await db.query<{ result: { title: string; urgency: string }[] }>(
      "select public.staff_message_station_announcement($1) as result", [owner],
    )).rows[0].result;
    const checkedTitles = new Set(expected.map(([title]) => title));
    const levels = (posts: typeof board) => posts.filter(({title}) => checkedTitles.has(title))
      .map(({title,urgency}) => [title,urgency]);
    assert.deepEqual(levels(board), expected);
    for (const station of [shared, secondStation]) {
      const { rows: [{ home }] } = await db.query<{ home: { announcements: typeof board } }>(
        "select public.staff_message_station_home($1) as home", [station],
      );
      assert.deepEqual(levels(home.announcements), expected);
    }
    await db.exec("set role authenticated");
    await assert.rejects(post(owner,"No database access","urgent"), /permission denied/);
    await db.exec("reset role");
  });

  await t.test("a directed board draft requests acknowledgment and queues email only for the selected employee", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261215182150_communication_low_priority.sql", import.meta.url), "utf8"));
    const target = "00000000-0000-4000-8000-000000000044";
    const form = new FormData();
    form.set("title", "Private employee announcement");
    form.set("body", "Read the update and acknowledge it.");
    form.set("urgency", "low");
    form.set("recipient_mode", "individual");
    form.set("employee", employee);
    form.set("requires_acknowledgment", "on");
    const fields = readBoardEmployeeDraft(form);
    assert.equal(fields.priority, "low");
    assert.equal(fields.requires_acknowledgment, true);
    assert.equal(fields.notify_by_email, true);
    assert.equal(fields.post_to_lynnwood_board, false);
    assert.deepEqual(fields.audience_employees, [employee]);
    form.set("post_to_lynnwood_board", "on");
    form.set("duration", "7");
    assert.equal(readBoardEmployeeDraft(form).lynnwood_board_display_days, 7);
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,
      requires_acknowledgment,notify_by_email,post_to_lynnwood_board,audience_mode,audience_employees)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [target,revision,owner,fields.subject,fields.body,fields.priority,fields.requires_acknowledgment,
        fields.notify_by_email,fields.post_to_lynnwood_board,fields.audience_mode,fields.audience_employees]);
    assert.deepEqual((await audience(owner,target)).map(({id}) => id), [employee]);
    await assert.rejects(send(owner,target,[employee,secondEmployee]), /Recipients changed/);
    assert.deepEqual(await send(owner,target,[employee]), [{count:1}]);
    assert.deepEqual((await db.query("select recipient_email,submission_status from communication_email_deliveries where message_id=$1",[target])).rows,
      [{recipient_email:"preferred@example.invalid",submission_status:"pending"}]);
    assert.deepEqual(await inbox(coworker,target), []);
    assert.equal((await db.query("select id from public.staff_message_station_broadcasts($1) where id=$2",[shared,target])).rows.length,0);
    assert.equal((await db.query("select id from staff_communications_private.station_announcements where title=$1",[fields.subject])).rows.length,0);
    assert.deepEqual(await receipt(reader,target,"open"), [{changed:true}]);
    assert.deepEqual(await receipt(reader,target,"acknowledge"), [{changed:true}]);
  });

  await t.test("authors and owners can edit published content without replacing recipients or their receipts", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261215183247_edit_staff_communications.sql", import.meta.url), "utf8"));
    const announcements = async () => (await db.query<{ items: { id: string; revision: string; title: string; body: string; message_id: string | null; expires_at: string }[] }>(
      "select public.staff_message_station_announcement($1) as items", [owner],
    )).rows[0].items;
    await db.query("select public.staff_message_station_announcement($1,'Standalone post','Initial board text',7)", [reader]);
    const post = (await announcements()).find(item => item.title === "Standalone post");
    assert.ok(post);
    const editPost = (actor: string, expected: string) => db.query(
      "select public.edit_staff_board_announcement($1,$2,$3,'Updated board title','Updated board text','urgent')",
      [actor,post.id,expected],
    );
    await assert.rejects(editPost(coworker,post.revision), /editing is unavailable/);
    await assert.rejects(editPost(shared,post.revision), /individual staff account/);
    await editPost(reader,post.revision);
    await assert.rejects(editPost(owner,post.revision), /changed/);
    const revised = (await announcements()).find(item => item.id === post.id);
    assert.equal(revised?.title,"Updated board title");
    assert.equal(revised?.expires_at,post.expires_at);

    const sentId = "00000000-0000-4000-8000-000000000045";
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,
      requires_acknowledgment,notify_by_email,post_to_lynnwood_board,audience_employees)
      values ($1,$2,$3,'First version','Initial content','important',true,true,true,array[$4]::uuid[])`,
      [sentId,revision,owner,employee]);
    assert.deepEqual(await send(owner,sentId,[employee]),[{count:1}]);
    await receipt(reader,sentId,"open");
    await receipt(reader,sentId,"acknowledge");
    const receiptBefore = await db.query("select * from communication_message_recipients where message_id=$1",[sentId]);
    const emailsBefore = await db.query("select * from communication_email_deliveries where message_id=$1",[sentId]);
    const boardCopy = (await announcements()).find(item => item.message_id===sentId);
    assert.ok(boardCopy);
    await assert.rejects(db.query("select public.edit_staff_board_announcement($1,$2,$3,'Wrong path','Body','normal')",
      [owner,boardCopy.id,boardCopy.revision]), /editing is unavailable/);
    const editMessage = (actor: string, subject: string) => db.query(
      "select public.edit_staff_sent_message($1,$2,$3,$4,'Updated message body',null,'urgent')", [actor,sentId,revision,subject],
    );
    await assert.rejects(editMessage(reader,"Unauthorized change"), /sending permission required|editing is unavailable/);
    await assert.rejects(editMessage(owner,"x".repeat(121)), /check constraint/);
    assert.deepEqual(await inbox(reader,sentId), [{subject:"First version",body:"Initial content"}]);
    await editMessage(owner,"Updated message title");
    await assert.rejects(editMessage(owner,"Stale attempt"), /changed/);
    assert.deepEqual(await inbox(reader,sentId), [{subject:"Updated message title",body:"Updated message body"}]);
    assert.equal((await announcements()).find(item => item.id===boardCopy.id)?.title,"Updated message title");
    assert.deepEqual((await db.query("select * from communication_message_recipients where message_id=$1",[sentId])).rows,receiptBefore.rows);
    assert.deepEqual((await db.query("select * from communication_email_deliveries where message_id=$1",[sentId])).rows,emailsBefore.rows);
    assert.deepEqual((await db.query("select previous_content->>'subject' as subject from staff_communications_private.content_edits where message_id=$1",[sentId])).rows,[{subject:"First version"}]);
    await db.exec("set role authenticated");
    await assert.rejects(editMessage(owner,"Direct call"), /permission denied/);
    await db.exec("reset role");
  });

  await t.test("selected employees alone must acknowledge, including on the stations and in email reminders", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261215184137_select_staff_acknowledgment_recipients.sql", import.meta.url), "utf8"));
    const target = "00000000-0000-4000-8000-000000000046";
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,
      audience_all,acknowledgment_mode,acknowledgment_employees,notify_by_email)
      values ($1,$2,$3,'Selective acknowledgment','Read this notice','normal',true,'selected',array[$4]::uuid[],true)`,
      [target,revision,owner,employee]);
    const preview = await audience(owner,target);
    const previewIds = preview.map(({id}) => id);
    assert.ok(previewIds.includes(employee) && previewIds.includes(secondEmployee));
    await db.query("update communication_messages set acknowledgment_employees=array[$2]::uuid[] where id=$1",[target,shared]);
    await assert.rejects(send(owner,target,previewIds), /Choose acknowledgment employees/);
    await db.query("update communication_messages set acknowledgment_employees=array[$2]::uuid[] where id=$1",[target,employee]);
    assert.deepEqual(await send(owner,target,previewIds), [{count:previewIds.length}]);

    const needed = async (actor: string) => (await db.query<{ required: boolean }>(
      "select requires_acknowledgment as required from public.staff_communication_inbox($1,false,$2,0)", [actor,target],
    )).rows[0]?.required;
    assert.equal(await needed(reader), true);
    assert.equal(await needed(coworker), false);
    assert.deepEqual(await receipt(coworker,target,"open"),[{changed:true}]);
    assert.deepEqual(await receipt(coworker,target,"acknowledge"),[{changed:false}]);
    assert.deepEqual((await db.query("select public.remind_staff_communication($1,$2,false) as count",[owner,target])).rows,
      [{count:1}]);
    const pending = (await db.query<{ count: number }>(
      "select pending_acknowledgments as count from public.staff_message_station_broadcasts($1) where id=$2",[secondStation,target],
    )).rows[0].count;
    assert.equal(pending,1);
    const flags = (await db.query<{ required: boolean }>("select requires_acknowledgment as required from public.claim_staff_communication_emails(12) where message_id=$1",[target])).rows;
    assert.ok(flags.some(row => row.required));
    const edit = (mode: string, employees: string[]) => db.query(
      "select public.edit_staff_sent_message_with_acknowledgments($1,$2,$3,'Selective acknowledgment','Read this notice',null,'normal',$4,$5)",
      [owner,target,revision,mode,employees],
    );
    await assert.rejects(edit("selected",[shared]), /Choose acknowledgment employees/);
    await edit("selected",[secondEmployee]);
    assert.equal(await needed(reader),false);
    assert.equal(await needed(coworker),true);
    assert.deepEqual(await receipt(coworker,target,"acknowledge"),[{changed:true}]);
  });

  await t.test("three-choice messages record one response per recipient and stay pending on a PIN station", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261229214939_staff_message_response_options.sql", import.meta.url), "utf8"));
    await db.exec("alter role service_role bypassrls; set role service_role");
    await db.query(`insert into communication_messages(author_id,subject,body,priority,response_options)
      values ($1,'Service draft','Test','normal',array['A','B','C'])`,[owner]);
    await db.exec("reset role");
    const target = "00000000-0000-4000-8000-000000000047";
    const boardOnly = "00000000-0000-4000-8000-000000000048";
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,
      audience_employees,acknowledgment_mode,response_options) values
      ($1,$2,$3,'New Year RSVP','Choose one','normal',array[$4,$5]::uuid[],'all',array['Yes','No','Maybe'])`,
      [target,revision,owner,employee,secondEmployee]);
    await assert.rejects(db.query("update communication_messages set response_options=array['Yes','YES','No'] where id=$1", [target]), /check constraint/);
    await assert.rejects(db.query("update communication_messages set response_options=array['Yes',null,'No'] where id=$1", [target]), /check constraint/);
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,post_to_lynnwood_board,response_options)
      values ($1,$2,$3,'Board only','No recipient','normal',true,array['A','B','C'])`,[boardOnly,revision,owner]);
    await assert.rejects(send(owner,boardOnly,[]), /Response messages require at least one recipient/);
    assert.deepEqual(await send(owner,target,[employee,secondEmployee]),[{count:2}]);
    await assert.rejects(db.query("update communication_messages set response_options=array['Yes','No','Never'] where id=$1",[target]), /cannot change after sending/);

    type Reply = { response_options: string[]; response_choice:number | null; responded_at: Date | null; response_closed:boolean; acknowledged_at:Date|null };
    const personal = async (actor:string) => (await db.query<Reply>(
      "select response_options,response_choice,responded_at,response_closed,acknowledged_at from public.staff_communication_inbox_with_responses($1,false,$2,0)",[actor,target])).rows[0];
    const respond = (actor:string, choice:number) => db.query<{ saved:boolean }>("select public.respond_staff_communication($1,$2,$3) as saved",[actor,target,choice]).then(result=>result.rows[0].saved);
    assert.equal(await personal(owner), undefined);
    assert.deepEqual((await personal(reader)).response_options,["Yes","No","Maybe"]);
    assert.equal((await personal(reader)).response_choice,null);
    assert.equal(await respond(owner,1),false);
    assert.equal(await respond(reader,4),false);
    assert.deepEqual(await receipt(reader,target,"open"),[{changed:true}]);
    assert.deepEqual(await receipt(reader,target,"acknowledge"),[{changed:true}]);
    // Personal and station responses use the same recipient record.
    await db.query("select public.staff_message_station_pin($1,'123456')", [reader]);
    const token = (await db.query<{ token:string }>("select public.staff_message_station_unlock($1,$2,'123456') as token",[shared,reader])).rows[0].token;
    assert.match(token,/^[a-f0-9]{64}$/);
    const station = async (actor:string, choice:number|null) => (await db.query<{ result:{ locked?: boolean; error?:string; message?:Reply; messages?:{message_id:string;response_pending?:boolean}[] } }>(
      "select public.staff_message_station_message_with_response($1,$2,$3,false,$4) as result",[actor,token,target,choice])).rows[0].result;
    assert.deepEqual(await station(secondStation,1),{locked:true});
    const before = await station(shared,null);
    assert.equal(before.message?.response_choice,null);
    assert.ok(before.messages?.some(item=>item.message_id===target && item.response_pending));
    const after = await station(shared,3);
    assert.equal(after.message?.response_choice,3);
    assert.ok(after.message?.acknowledged_at);
    assert.ok(!after.messages?.some(item=>item.message_id===target));
    assert.equal((await personal(reader)).response_choice,3);
    assert.equal(await respond(reader,1),true);
    assert.equal((await personal(reader)).response_choice,1);
    assert.equal((await personal(coworker)).response_choice,null);
    assert.equal(await respond(coworker,2),true);
    assert.equal((await personal(coworker)).response_choice,2);
    assert.ok((await personal(coworker)).acknowledged_at);
    const first = (await personal(coworker)).responded_at;
    assert.equal(await respond(coworker,2),true);
    assert.deepEqual((await personal(coworker)).responded_at,first);
    await db.query("update communication_messages set archived_at=now() where id=$1",[target]);
    assert.equal(await respond(reader,2),false);
    assert.equal((await personal(reader)).response_closed,true);
    await db.exec("set role authenticated");
    await assert.rejects(respond(reader,2), /permission denied/);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select response_choice from communication_message_recipients where message_id=$1 order by response_choice",[target])).rows,[{response_choice:1},{response_choice:2}]);
  });

  await t.test("sent-message deletion withdraws it everywhere, cancels email work and preserves private receipts", async () => {
    await db.exec(await readFile(new URL("../supabase/migrations/20261229215626_delete_staff_sent_messages.sql", import.meta.url), "utf8"));
    const target = "00000000-0000-4000-8000-000000000049";
    const delegated = "00000000-0000-4000-8000-000000000050";
    const boardOnly = "00000000-0000-4000-8000-000000000051";
    await db.query("update staff_module_profiles set overrides=jsonb_build_object('communications','manage') where user_id=$1",[reader]);
    await db.query("update communication_employees set email_notifications=true where id in ($1,$2)",[employee,secondEmployee]);
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,
      audience_all,acknowledgment_mode,response_options,post_to_lynnwood_board,notify_by_email)
      values ($1,$2,$3,'Withdrawn RSVP','Choose one','important',true,'all',array['Yes','No','Maybe'],true,true)`,[target,revision,owner]);
    const recipients = (await audience(owner,target)).map(row=>row.id);
    await send(owner,target,recipients);
    await db.query("select public.respond_staff_communication($1,$2,1)",[reader,target]);
    const before = (await db.query("select * from communication_message_recipients where message_id=$1 order by employee_id",[target])).rows;
    await db.query("update communication_email_deliveries set submission_status='processing',attempts=1,lease_id=gen_random_uuid(),leased_until=now()+interval '2 minutes' where message_id=$1 and employee_id=$2",[target,employee]);
    const withdraw = (actor:string,id:string,expected=revision) => db.query("select public.delete_staff_sent_message($1,$2,$3)",[actor,id,expected]);
    await assert.rejects(withdraw(reader,target),/deletion is unavailable/);
    await assert.rejects(withdraw(coworker,target),/sending permission required|deletion is unavailable/);
    await assert.rejects(withdraw(owner,target,delegated),/changed/);
    await db.exec("set role authenticated");
    await assert.rejects(withdraw(owner,target),/permission denied/);
    await db.exec("reset role");
    assert.ok((await inbox(reader,target)).length);
    assert.ok((await db.query("select id from public.staff_message_station_broadcasts($1) where id=$2",[shared,target])).rows.length);
    assert.ok((await db.query("select message_id from staff_communications_private.station_announcements where message_id=$1 and retired_at is null",[target])).rows.length);
    await withdraw(owner,target);
    assert.deepEqual((await db.query("select status,deleted_by,deleted_at is not null as deleted from communication_messages where id=$1",[target])).rows,[{status:"deleted",deleted_by:owner,deleted:true}]);
    assert.deepEqual(await inbox(reader,target),[]);
    assert.deepEqual(await inbox(reader,target,true),[]);
    assert.deepEqual((await db.query("select * from public.staff_communication_inbox_with_responses($1,false,$2,0)",[reader,target])).rows,[]);
    assert.deepEqual((await db.query("select * from public.staff_message_station_broadcasts($1) where id=$2",[shared,target])).rows,[]);
    assert.deepEqual((await db.query("select * from staff_communications_private.station_pending where message_id=$1",[target])).rows,[]);
    assert.deepEqual((await db.query("select id from staff_communications_private.station_announcements where message_id=$1 and retired_at is null",[target])).rows,[]);
    assert.deepEqual(await receipt(reader,target,"open"),[{changed:false}]);
    assert.deepEqual((await db.query("select public.respond_staff_communication($1,$2,2) as saved",[reader,target])).rows,[{saved:false}]);
    await assert.rejects(db.query("select public.remind_staff_communication($1,$2,true)",[owner,target]),/cannot be reminded/);
    await assert.rejects(db.query("select public.edit_staff_sent_message($1,$2,$3,'Revived','Body',null,'normal')",[owner,target,revision]),/editing is unavailable/);
    assert.deepEqual((await db.query("select * from communication_message_recipients where message_id=$1 order by employee_id",[target])).rows,before);
    const deliveries = (await db.query<{submission_status:string;lease_id:string|null}>("select submission_status,lease_id from communication_email_deliveries where message_id=$1 order by employee_id",[target])).rows;
    assert.ok(deliveries.some(row=>row.submission_status==="unconfirmed"));
    assert.ok(deliveries.some(row=>row.submission_status==="skipped"));
    assert.ok(deliveries.every(row=>row.lease_id===null && ["unconfirmed","skipped"].includes(row.submission_status)));
    assert.deepEqual((await db.query("select id from public.claim_staff_communication_emails(12) where message_id=$1",[target])).rows,[]);
    // A delegated sender can delete their own message, including archived messages.
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,audience_employees)
      values ($1,$2,$3,'Sender test','Content','normal',array[$4]::uuid[])`,[delegated,revision,reader,secondEmployee]);
    await assert.rejects(withdraw(reader,delegated),/deletion is unavailable/);
    await send(reader,delegated,[secondEmployee]);
    await db.query("update communication_messages set archived_at=now() where id=$1",[delegated]);
    await withdraw(reader,delegated);
    assert.deepEqual(await inbox(coworker,delegated),[]);
    // Board-only messages can also be withdrawn, without affecting independent announcements.
    await db.query(`insert into communication_messages(id,revision,author_id,subject,body,priority,post_to_lynnwood_board)
      values ($1,$2,$3,'Board only withdrawal','Content','normal',true)`,[boardOnly,revision,owner]);
    await send(owner,boardOnly,[],false);
    await withdraw(owner,boardOnly);
    assert.deepEqual((await db.query("select id from staff_communications_private.station_announcements where message_id=$1 and retired_at is null",[boardOnly])).rows,[]);
    assert.ok((await db.query("select id from staff_communications_private.station_announcements where message_id is null and retired_at is null")).rows.length);
  });

});

test("draft validation deduplicates selections and rejects unsafe links", () => {
  const data = new FormData();
  data.set("subject","A subject");
  data.set("body","Message");
  data.set("priority","urgent");
  data.append("employee",reader);
  data.append("employee",reader);
  assert.deepEqual(readDraft(data).audience_employees,[reader]);
  data.set("recipient_mode","individual");
  data.set("audience_all","on");
  data.set("facility","lynnwood");
  data.set("position","Coach");
  const single = readDraft(data);
  assert.equal(single.audience_all,false);
  assert.equal(single.requires_acknowledgment,false);
  data.set("recipient_mode","all");
  assert.equal(readDraft(data).requires_acknowledgment,true);
  data.set("recipient_mode","individual");
  assert.deepEqual(single.audience_facilities,[]);
  assert.deepEqual(single.audience_positions,[]);
  assert.deepEqual(single.audience_employees,[reader]);
  assert.equal(single.post_to_lynnwood_board, false);
  data.set("post_to_lynnwood_board", "on");
  assert.equal(readDraft(data).post_to_lynnwood_board, true);
  assert.equal(readDraft(data).lynnwood_board_display_days, null);
  data.set("lynnwood_board_display_days", "1");
  assert.equal(readDraft(data).lynnwood_board_display_days, 1);
  data.set("lynnwood_board_display_days", "2");
  assert.throws(() => readDraft(data), /valid Employee Board display duration/);
  data.set("lynnwood_board_display_days", "7");
  assert.equal(readDraft(data).lynnwood_board_display_days, 7);
  data.set("body", "A".repeat(1201));
  assert.throws(() => readDraft(data), /1,200 characters/);
  data.delete("post_to_lynnwood_board");
  assert.equal(readDraft(data).body.length, 1201);
  assert.equal(readDraft(data).lynnwood_board_display_days, null);
  data.set("url","javascript:alert(1)");
  assert.throws(() => readDraft(data), /valid HTTP/);
});

test("acknowledgment selection is limited to recipient IDs and can override all-staff defaults", () => {
  const form = new FormData();
  form.set("subject","Notice");
  form.set("body","Please read.");
  form.set("priority","normal");
  form.set("recipient_mode","all");
  form.set("acknowledgment_mode","selected");
  form.append("acknowledgment_employee",reader);
  form.append("acknowledgment_employee",reader);
  const draft = readDraft(form);
  assert.equal(draft.requires_acknowledgment,true);
  assert.deepEqual(draft.acknowledgment_employees,[reader]);
  assert.deepEqual(acknowledgmentRecipients([{id:reader},{id:coworker}],draft),[{id:reader}]);
  form.set("acknowledgment_mode","none");
  assert.equal(readDraft(form).requires_acknowledgment,false);
  assert.deepEqual(readDraft(form).acknowledgment_employees,[]);
});

test("audience starts empty, resets on mode changes, and restores legacy or explicit saved modes", () => {
  const pablo: AudienceEmployee = { id: owner, name: "Pablo Granados", position: "General Manager", facilities: ["lynnwood", "poulsbo"], has_login: true, email_opted_in: true };
  const employee: AudienceEmployee = { id: reader, name: "Ana Employee", position: "Coach", facilities: ["lynnwood"], has_login: true, email_opted_in: false };
  const active = [pablo, employee];
  assert.deepEqual(resolveMessageAudience(active, locationSelection(["poulsbo"])), [pablo]);
  assert.deepEqual(resolveMessageAudience(active, locationSelection(["lynnwood"])), active);
  assert.deepEqual(resolveMessageAudience(active, locationSelection(["lynnwood", "poulsbo"])), active);
  const initial = selectRecipientMode(recipientModeFor());
  assert.deepEqual(resolveMessageAudience(active, initial), []);
  const saved = { ...initial, audience_employees: [pablo.id] };
  assert.deepEqual(resolveMessageAudience(active, saved), [pablo]);
  const switched = selectRecipientMode("facility");
  assert.deepEqual(resolveMessageAudience(active, switched), []);
  assert.deepEqual(switched.audience_facilities, []);
  const legacy = { ...saved, audience_mode: null, audience_facilities: ["lynnwood"] as ["lynnwood"] };
  assert.equal(recipientModeFor(legacy), "custom");
  const custom = selectRecipientMode("custom", { ...saved, audience_positions: ["General Manager"], audience_facilities: ["poulsbo"] });
  assert.deepEqual(resolveMessageAudience(active, custom), [pablo]);
  assert.equal(recipientModeFor({ ...saved, audience_mode: "custom" }), "custom");
});

test("Resend submits separately with a stable key and reports delivery only from a provider event", async () => {
  const input = { id: revision, recipient_email: "delivered@resend.dev", message_id: draft, subject: "Controlled test", kind: "message", requires_acknowledgment: true } as const;
  const submissions: RequestInit[] = [];
  const transport: typeof fetch = async (url, request) => {
    assert.equal(url,"https://api.resend.com/emails");
    submissions.push(request!);
    return Response.json({ id: privateDraft });
  };
  assert.equal(await submitStaffEmail("fixture", input, transport), privateDraft);
  assert.equal(await submitStaffEmail("fixture", input, transport), privateDraft);
  assert.deepEqual(submissions[0]?.headers, submissions[1]?.headers);
  const payload = JSON.parse(submissions[0]?.body as string);
  assert.deepEqual(payload.to, ["delivered@resend.dev"]);
  assert.match(payload.from, /noreply@mail\.pbknw\.com/);
  assert.match(payload.text, /https:\/\/pbknw\.com\/admin\/staff-communications\?message=/);
  const status = (last_event: string) => retrieveStaffEmailStatus("fixture",privateDraft,async () => Response.json({ last_event }));
  assert.equal(await status("sent"), null);
  assert.equal(await status("opened"), null);
  assert.equal(await status("delivered"), "delivered");
  assert.equal(await status("bounced"), "bounced");
  await assert.rejects(submitStaffEmail("fixture", input, async () => Response.json({}, { status: 429 })),
    (error: unknown) => error instanceof ResendSubmissionError && error.outcome === "retry");
});

test("optional response labels are trimmed and require exactly three distinct choices", () => {
  const form = new FormData();
  form.set("subject","RSVP"); form.set("body","Please respond"); form.set("priority","normal");
  assert.deepEqual(readDraft(form).response_options,[]);
  form.set("enable_responses","on");
  form.set("response_option_1"," Yes "); form.set("response_option_2","No"); form.set("response_option_3","Maybe");
  assert.deepEqual(readDraft(form).response_options,["Yes","No","Maybe"]);
  form.set("response_option_3","yes");
  assert.throws(()=>readDraft(form),/three different response choices/);
  form.set("response_option_3","");
  assert.throws(()=>readDraft(form),/three different response choices/);
  form.delete("enable_responses");
  assert.deepEqual(readDraft(form).response_options,[]);
});
