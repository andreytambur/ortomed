import 'dotenv/config';
import {pool,audit} from './db.js';
import {emailOf,validEmail,validPassword,hashPassword} from './security.js';
const email=emailOf(process.env.BOOTSTRAP_ADMIN_EMAIL);
const name=(process.env.BOOTSTRAP_ADMIN_NAME||'Administrator ORTOMED').trim();
const password=process.env.BOOTSTRAP_ADMIN_PASSWORD;
if(!validEmail(email)||!validPassword(password)||name.length<2){
 console.error('Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and BOOTSTRAP_ADMIN_PASSWORD (12+ characters).');process.exit(1);
}
try{
 const hashed=await hashPassword(password);
 const created=await pool.query(`INSERT INTO auth_users(email,name,password_hash,role) VALUES($1,$2,$3,'admin') ON CONFLICT(email) DO NOTHING RETURNING id`,[email,name,hashed]);
 if(created.rowCount){await audit(pool,created.rows[0].id,'ADMIN_BOOTSTRAPPED',created.rows[0].id);console.log('Admin created:',email)}
 else console.log('User already exists; no changes made:',email);
}catch(err){console.error('Bootstrap failed:',err.message);process.exitCode=1}
finally{await pool.end()}
