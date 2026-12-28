import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
test("Training stays private, duplicates preserve completions and unassigned staff cannot complete", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
    await db.exec(
      await readFile(
        "supabase/migrations/20261228000100_training_center.sql",
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        "supabase/migrations/20261228000200_training_upload_limit.sql",
        "utf8",
      ),
    );
    assert.equal(
      (
        await db.query<{ file_size_limit: number | null }>(
          "select file_size_limit from storage.buckets where id='staff-training'",
        )
      ).rows[0].file_size_limit,
      null,
    );
    await db.exec(
      await readFile("supabase/migrations/20261228000300_training_10gb.sql", "utf8"),
    );
    const limit = await db.query<{ bytes: string }>(
      "select file_size_limit::text as bytes from storage.buckets where id='staff-training'",
    );
    assert.equal(limit.rows[0].bytes, "10000000000");
    assert.deepEqual(
      (await db.query("select public, allowed_mime_types from storage.buckets"))
        .rows,
      [{ public: false, allowed_mime_types: ["video/mp4"] }],
    );
    const video = crypto.randomUUID(),
      owner = crypto.randomUUID(),
      user = crypto.randomUUID();
    await db.exec("set role service_role");
    await db.query(
      "insert into training_videos(id,title,created_by) values($1,'Safety',$2)",
      [video, owner],
    );
    const assign = () =>
      db.query(
        "insert into training_assignments(video_id,user_id,assigned_by) values($1,$2,$3) on conflict do nothing",
        [video, user, owner],
      );
    await assign();
    const complete = (id: string) =>
      db.query(
        "update training_assignments set completed_at=now() where video_id=$1 and user_id=$2 and completed_at is null returning completed_at",
        [video, id],
      );
    assert.equal((await complete(owner)).rows.length, 0);
    assert.equal((await complete(user)).rows.length, 1);
    await assign();
    assert.equal((await complete(user)).rows.length, 0);
    for (const role of ["anon", "authenticated"]) {
      await db.exec("reset role; set role " + role);
      for (const table of ["training_videos", "training_assignments"])
        await assert.rejects(
          db.query("select * from " + table),
          /permission denied/,
        );
    }
  } finally {
    await db.close();
  }
});
