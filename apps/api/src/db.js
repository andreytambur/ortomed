import 'dotenv/config';
import pg from 'pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing');
export const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,max:10,connectionTimeoutMillis:5000});
export async function audit(client,actorId,action,targetId=null,details={}) {
 await client.query('INSERT INTO auth_events(actor_id,action,target_id,details) VALUES($1,$2,$3,$4::jsonb)',[actorId,action,targetId,JSON.stringify(details)]);
}
