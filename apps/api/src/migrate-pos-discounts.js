// Explicit ORTOMED POS-discounts database migration. No implicit startup migrations.
import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {pool} from './db.js';
try{
 const sql=await readFile(new URL('../sql/027_pos_discounts.sql',import.meta.url),'utf8');
 await pool.query(sql);
 const checks=await pool.query(`SELECT
  EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='om_sales' AND column_name='discount_total') AS sale_columns,
  EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='om_sale_items' AND column_name='discount_amount') AS line_columns`);
 if(!checks.rows[0].sale_columns||!checks.rows[0].line_columns)throw new Error('Migration columns are missing');
 console.log('ORTOMED POS discount migration: OK');
}catch(e){console.error('ORTOMED POS discount migration FAILED:',e.message);process.exitCode=1}
finally{await pool.end()}
