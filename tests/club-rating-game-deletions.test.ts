import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("open game removal is atomic and audited; completed games remain locked", async () => {
  const db = new PGlite();
  const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema pbk_poulsbo_rating;");
    for (const schema of ["public", "pbk_poulsbo_rating"]) {
      await db.exec(`create table ${schema}.club_rating_sessions (id uuid primary key, status text not null, players_per_game integer not null);
        create table ${schema}.club_rating_games (id uuid primary key default gen_random_uuid(), session_id uuid not null,
          video_id uuid not null, club_rating_player_id uuid not null, game_number integer not null, rating_after numeric, game_data jsonb not null);
        grant usage on schema ${schema} to service_role;
        grant select, update on ${schema}.club_rating_sessions to service_role;
        grant select, delete on ${schema}.club_rating_games to service_role;
        insert into ${schema}.club_rating_sessions values ('${id(1)}','in_progress',4), ('${id(2)}','completed',4), ('${id(3)}','scheduled',1);
        insert into ${schema}.club_rating_games (session_id,video_id,club_rating_player_id,game_number,rating_after,game_data)
        select '${id(1)}'::uuid,'${id(4)}'::uuid,gen_random_uuid(),1,3.5,'{"source":"pb_vision"}'::jsonb from generate_series(1,4)
        union all select '${id(1)}','${id(5)}',gen_random_uuid(),2,3.5,'{"source":"pb_vision"}' from generate_series(1,4)
        union all select '${id(2)}','${id(6)}',gen_random_uuid(),1,3.5,'{"source":"pb_vision"}' from generate_series(1,4)
        union all select '${id(3)}','${id(7)}',gen_random_uuid(),1,3.5,'{"source":"pb_vision"}';`);
    }
    const dir = join(import.meta.dirname, "../supabase/migrations");
    const migration = (await readdir(dir)).find(n => n.endsWith("_club_rating_game_deletions.sql"));
    assert.ok(migration);
    await db.exec(await readFile(join(dir,migration),"utf8"));
    for (const schema of ["public","pbk_poulsbo_rating"]) {
      const invoke = async (session:number, video:number) => db.query<{ result:{scoresRemoved:number} }>(
        `select ${schema}.delete_open_club_rating_game($1,$2,$3,$4) as result`, [id(session),id(video),"Duplicate entry",id(8)]);
      await db.exec("set role service_role");
      assert.equal((await invoke(1,4)).rows[0].result.scoresRemoved,4);
      assert.equal((await invoke(3,7)).rows[0].result.scoresRemoved,1);
      await assert.rejects(invoke(2,6), /Only open rating sessions/);
      await assert.rejects(invoke(1,4), /Game not found/);
      await db.exec("reset role");
      const games = await db.query<{ n:number }>(`select count(*)::integer n from ${schema}.club_rating_games`);
      assert.equal(games.rows[0].n,8);
      const audit = await db.query<{ original_games:unknown[]; deletion_reason:string }>(`select original_games,deletion_reason from ${schema}.club_rating_game_deletions where video_id=$1`,[id(4)]);
      assert.equal(audit.rows[0].original_games.length,4);
      assert.equal(audit.rows[0].deletion_reason,"Duplicate entry");
      const permissions = await db.query<{ allowed:boolean; audit:boolean }>(
        "select has_function_privilege('authenticated',$1,'EXECUTE') as allowed, has_table_privilege('authenticated',$2,'SELECT') as audit",
        [`${schema}.delete_open_club_rating_game(uuid,uuid,text,uuid)`,`${schema}.club_rating_game_deletions`]);
      assert.deepEqual(permissions.rows[0],{allowed:false,audit:false});
    }
  } finally { await db.close(); }
});
