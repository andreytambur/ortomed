import crypto from 'node:crypto';
import argon2 from 'argon2';
export const ROLES = Object.freeze(['admin','sales','branch','doctor']);
export const PERMISSIONS = Object.freeze({
 admin:['users:manage','sales:write','orders:write','stock:manage','cash:write','medical:manage','medical:payroll','reports:finance','bulletins:write','bulletins:read'],
 sales:['sales:write','orders:write','cash:write','bulletins:read'],
 branch:['sales:write','orders:write','cash:write'],
 doctor:['bulletins:read','medical:self']
});
export function can(user,permission,{branchId,doctorId}={}){
 if(!user?.is_active || !PERMISSIONS[user.role]?.includes(permission)) return false;
 if(user.role==='admin')return true;
 if(branchId && user.role==='branch' && user.branch_id!==branchId)return false;
 if(branchId && user.role==='sales' && user.branch_id && user.branch_id!==branchId)return false;
 if(doctorId && user.role==='doctor' && user.doctor_id!==doctorId)return false;
 return true;
}
export function emailOf(value){return typeof value==='string'?value.trim().toLowerCase():'';}
export function validEmail(value){return value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);}
export function validPassword(value){return typeof value==='string'&&value.length>=12&&value.length<=256;}
export function randomToken(){return crypto.randomBytes(32).toString('base64url');}
export function hashToken(raw){return crypto.createHash('sha256').update(raw).digest('hex');}
export function publicUser(row){return {id:row.id,email:row.email,name:row.name,role:row.role,branchId:row.branch_id,doctorId:row.doctor_id,active:row.is_active,createdAt:row.created_at};}
export const hashPassword=(password)=>argon2.hash(password,{type:argon2.argon2id,memoryCost:19456,timeCost:3,parallelism:1});
export const verifyPassword=(hash,password)=>argon2.verify(hash,password);
