import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
export const db=await PGlite.create();
const snapshot=JSON.parse(fs.readFileSync(process.env.POS_SCHEMA_SNAPSHOT||'schema-snapshot.json','utf8'));
await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema extensions;create schema storage;create schema net;set check_function_bodies=off;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'authenticated')$$;
create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;`);
for(const ddl of snapshot.sequences||[])await db.exec(ddl);
for(const ddl of snapshot.tables){if(ddl.startsWith('create table auth.users')){await db.exec('create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb)');continue}try{await db.exec(ddl)}catch(e){console.error('table',ddl.slice(0,180),e.message);throw e}}
for(const ddl of snapshot.functions)await db.exec(ddl);
for(const ddl of [...(snapshot.constraints||[])].sort((a,b)=>Number(a.includes("FOREIGN KEY"))-Number(b.includes("FOREIGN KEY")))){if(ddl.includes('REFERENCES auth.users'))continue;try{await db.exec(ddl)}catch(e){console.error('constraint',ddl,e.message);throw e}}
for(const ddl of snapshot.indexes||[])await db.exec(ddl);

for(const ddl of snapshot.views)await db.exec(ddl);
for(const ddl of snapshot.triggers){if(ddl.includes('trg_wa_enqueue'))continue;await db.exec(ddl)}
await db.exec('set check_function_bodies=on');
console.log('Loaded live schema (no customer or employee data).');
await db.exec(fs.readFileSync(new URL('../db/2026-12-29-pos-operations.sql',import.meta.url),'utf8'));
console.log('Migration applied locally.');
