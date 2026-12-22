import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const folder = fileURLToPath(new URL("./migrations/", import.meta.url));

/** The parts of a Supabase project that the migrations rely on. */
const supabase = `
  create publication supabase_realtime;
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  grant usage on schema auth, public to anon, authenticated;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

/** A real Postgres in memory, with every migration applied. */
export async function createTestDatabase() {
  const pg = new PGlite();
  await pg.exec(supabase);
  for (const file of readdirSync(folder).sort()) await pg.exec(readFileSync(folder + file, "utf8"));

  return {
    pg,
    async addUser(email: string): Promise<string> {
      const { rows } = await pg.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]);
      return rows[0].id;
    },
    /** Runs SQL the way a browser would: as this person, or as a stranger when null. */
    async as<T>(userId: string | null, sql: string, values: unknown[] = []): Promise<T[]> {
      return pg.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
        await tx.exec(`set local role ${userId ? "authenticated" : "anon"}`);
        return (await tx.query<T>(sql, values)).rows;
      });
    },
  };
}
