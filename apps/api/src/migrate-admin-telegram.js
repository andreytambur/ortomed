// ORTOMED: explicit, idempotent admin Telegram migration. Run before starting new API/bot.
import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {pool} from './db.js';
const path=new URL('../migrations/20261224_admin_order_telegram.sql',import.meta.url);
try{
 const sql=await readFile(path,'utf8');
 await pool.query(sql);
 console.log('ORTOMED admin Telegram migration: OK');
}catch(e){console.error('Migration failed:',e.message);process.exitCode=1}
finally{await pool.end()}
