// Authenticated, branch-scoped cashier shifts with cash sales and cash returns.
import {pool,audit} from './db.js';
import {can} from './security.js';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cash=(value,allowZero=true)=>{
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const s=String(value);
 if(!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(s))return null;
 const cents=Math.round(Number(s)*100);
 if(!Number.isSafeInteger(cents)||cents>(10**14-1)||(!allowZero&&cents===0))return null;
 return (cents/100).toFixed(2);
};
const note=(s,max=500)=>typeof s==='string'&&s.trim().length<=max?s.trim():null;
const bad=(res,error,status=400)=>res.status(status).json({error});
const shiftSelect=`SELECT s.id,s.branch_id AS "branchId",b.name AS "branchName",s.opened_by AS "openedBy",
  opener.name AS "openerName",s.opened_at AS "openedAt",s.opening_cash AS "openingCash",s.status,
  s.closed_by AS "closedBy",s.closed_at AS "closedAt",s.counted_cash AS "countedCash",
  s.expected_cash AS "expectedCash",s.difference_cash AS "differenceCash",s.closing_note AS "closingNote",
  COALESCE((SELECT sum(CASE WHEN m.kind='deposit' THEN m.amount ELSE -m.amount END)
   FROM om_cash_movements m WHERE m.shift_id=s.id),0)::numeric(14,2) AS "netMovements",
  COALESCE((SELECT sum(x.total) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='cash'),0)::numeric(14,2) AS "cashSales",
  COALESCE((SELECT sum(x.total) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='card'),0)::numeric(14,2) AS "cardSales",
  COALESCE((SELECT sum(x.total) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='bank'),0)::numeric(14,2) AS "bankSales",
  COALESCE((SELECT sum(r.amount) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='cash'),0)::numeric(14,2) AS "cashRefunds",
  COALESCE((SELECT sum(r.amount) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='card'),0)::numeric(14,2) AS "cardRefunds",
  COALESCE((SELECT sum(r.amount) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='bank'),0)::numeric(14,2) AS "bankRefunds"
 FROM om_cash_shifts s JOIN om_branches b ON b.id=s.branch_id
 JOIN auth_users opener ON opener.id=s.opened_by`;
export function registerCashShiftRoutes(app,authenticate){
 const allow=(req,res,next)=>can(req.user,'cash:write')?next():bad(res,'FORBIDDEN',403);
 const scopedBranch=(req,res)=>{
  if(req.user.role==='admin')return req.body?.branchId||req.query?.branchId||null;
  if(req.user.role==='doctor'||!req.user.branch_id){bad(res,'BRANCH_NOT_ASSIGNED',403);return false}
  const requested=req.body?.branchId||req.query?.branchId;
  if(requested && requested!==req.user.branch_id){bad(res,'FORBIDDEN_BRANCH',403);return false}
  return req.user.branch_id;
 };
 app.get('/api/cash/shifts',authenticate,allow,async(req,res,next)=>{
  try{
   const branchId=scopedBranch(req,res);if(branchId===false)return;
   if(req.user.role==='admin'&&branchId && branchId!=='central'&&!uuid.test(branchId))return bad(res,'INVALID_BRANCH');
   const params=branchId?[branchId]:[];
   const where=branchId?'WHERE s.branch_id=$1':'';
   const {rows}=await pool.query(`${shiftSelect} ${where} ORDER BY s.opened_at DESC LIMIT 80`,params);
   res.json({shifts:rows});
  }catch(e){next(e)}
 });
 app.post('/api/cash/shifts/open',authenticate,allow,async(req,res,next)=>{
  const branchId=scopedBranch(req,res);if(branchId===false)return;
  if(typeof branchId!=='string'||(branchId!=='central'&&!uuid.test(branchId)))return bad(res,'INVALID_BRANCH');
  const opening=cash(req.body?.openingCash);if(opening===null)return bad(res,'INVALID_AMOUNT');
  const client=await pool.connect();try{
   await client.query('BEGIN');
   const loc=await client.query('SELECT id FROM om_branches WHERE id=$1 AND is_active=true FOR SHARE',[branchId]);
   if(!loc.rows[0]){await client.query('ROLLBACK');return bad(res,'INVALID_BRANCH',409)}
   const {rows}=await client.query(`INSERT INTO om_cash_shifts(branch_id,opened_by,opening_cash)
    VALUES($1,$2,$3) RETURNING id`,[branchId,req.user.id,opening]);
   await audit(client,req.user.id,'CASH_SHIFT_OPENED',null,{shiftId:rows[0].id,branchId,openingCash:opening});
   await client.query('COMMIT');res.status(201).json({ok:true,id:rows[0].id});
  }catch(e){await client.query('ROLLBACK');if(e.code==='23505')return bad(res,'SHIFT_ALREADY_OPEN',409);next(e)}finally{client.release()}
 });
 app.post('/api/cash/shifts/:id/movements',authenticate,allow,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return bad(res,'INVALID_ID');
  if(!['deposit','withdrawal'].includes(req.body?.kind))return bad(res,'INVALID_MOVEMENT');
  const amount=cash(req.body?.amount,false),memo=note(req.body?.note);
  if(amount===null||memo===null||memo.length<3)return bad(res,'INVALID_MOVEMENT');
  const client=await pool.connect();try{
   await client.query('BEGIN');
   const {rows}=await client.query('SELECT id,branch_id,status,opening_cash FROM om_cash_shifts WHERE id=$1 FOR UPDATE',[req.params.id]);
   const shift=rows[0];if(!shift||shift.status!=='open'){await client.query('ROLLBACK');return bad(res,'NO_OPEN_SHIFT',409)}
   if(req.user.role!=='admin'&&req.user.branch_id!==shift.branch_id){await client.query('ROLLBACK');return bad(res,'FORBIDDEN_BRANCH',403)}
   if(req.body.kind==='withdrawal'){
    const balance=await client.query(`SELECT (s.opening_cash+COALESCE(sum(CASE WHEN m.kind='deposit' THEN m.amount ELSE -m.amount END),0)+(SELECT COALESCE(sum(x.total),0) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='cash')-(SELECT COALESCE(sum(r.amount),0) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='cash'))::numeric AS available
      FROM om_cash_shifts s LEFT JOIN om_cash_movements m ON m.shift_id=s.id WHERE s.id=$1 GROUP BY s.id`,[shift.id]);
    if(Number(balance.rows[0].available)<Number(amount)){await client.query('ROLLBACK');return bad(res,'INSUFFICIENT_CASH',409)}
   }
   await client.query(`INSERT INTO om_cash_movements(shift_id,branch_id,actor_id,kind,amount,note)
    VALUES($1,$2,$3,$4,$5,$6)`,[shift.id,shift.branch_id,req.user.id,req.body.kind,amount,memo]);
   await audit(client,req.user.id,'CASH_MOVEMENT',null,{shiftId:shift.id,branchId:shift.branch_id,kind:req.body.kind,amount});
   await client.query('COMMIT');res.status(201).json({ok:true});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
 app.post('/api/cash/shifts/:id/close',authenticate,allow,async(req,res,next)=>{
  if(!uuid.test(req.params.id))return bad(res,'INVALID_ID');
  const counted=cash(req.body?.countedCash),memo=note(req.body?.note);
  if(counted===null||memo===null)return bad(res,'INVALID_AMOUNT');
  const client=await pool.connect();try{
   await client.query('BEGIN');
   const {rows}=await client.query('SELECT * FROM om_cash_shifts WHERE id=$1 FOR UPDATE',[req.params.id]);
   const shift=rows[0];if(!shift||shift.status!=='open'){await client.query('ROLLBACK');return bad(res,'NO_OPEN_SHIFT',409)}
   if(req.user.role!=='admin'&&(req.user.branch_id!==shift.branch_id||req.user.id!==shift.opened_by)){
    await client.query('ROLLBACK');return bad(res,'SHIFT_CLOSE_NOT_ALLOWED',403)
   }
   const computed=await client.query(`SELECT (s.opening_cash+COALESCE(sum(CASE WHEN m.kind='deposit' THEN m.amount ELSE -m.amount END),0)+(SELECT COALESCE(sum(x.total),0) FROM om_sales x WHERE x.shift_id=s.id AND x.payment_method='cash')-(SELECT COALESCE(sum(r.amount),0) FROM om_returns r WHERE r.shift_id=s.id AND r.refund_method='cash'))::numeric(14,2) AS expected
      FROM om_cash_shifts s LEFT JOIN om_cash_movements m ON m.shift_id=s.id WHERE s.id=$1 GROUP BY s.id`,[shift.id]);
   const expected=computed.rows[0].expected;
   const {rows:closed}=await client.query(`UPDATE om_cash_shifts SET status='closed',closed_by=$2,closed_at=now(),
      counted_cash=$3,expected_cash=$4,difference_cash=($3::numeric-$4::numeric),closing_note=$5 WHERE id=$1
      RETURNING difference_cash`,[shift.id,req.user.id,counted,expected,memo]);
   await audit(client,req.user.id,'CASH_SHIFT_CLOSED',null,{shiftId:shift.id,branchId:shift.branch_id,countedCash:counted,expectedCash:expected,differenceCash:closed[0].difference_cash});
   await client.query('COMMIT');res.json({ok:true,differenceCash:closed[0].difference_cash});
  }catch(e){await client.query('ROLLBACK');next(e)}finally{client.release()}
 });
}
