import { randomUUID } from 'node:crypto';
import {normalizeWarehouseRequest,normalizeLocation,fingerprint} from './warehouseValidation.js';
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const VALID_KEY=/^[a-zA-Z0-9_-]{16,128}$/;
const isUniqueViolation=e=>e?.code==='ER_DUP_ENTRY';
async function oneDocument(c,id){
 const [row]=await c.execute('SELECT id,number,operation,status,source_code AS source,destination_code AS destination,note,created_at,received_at FROM warehouse_documents WHERE id=?',[id]);
 if(!row.length)throw err('Documentul nu există.',404);
 const [lines]=await c.execute('SELECT sku,size,side,quantity FROM warehouse_document_lines WHERE document_id=? ORDER BY sku,size,side',[id]);
 return {...row[0],lines};
}
async function applyDelta(c,loc,line,delta,reason,docId){
 if(delta>0){
  await c.execute(`INSERT INTO warehouse_balances(location_code,sku,size,side,on_hand)
  VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE on_hand=on_hand+?,updated_at=UTC_TIMESTAMP(3)`,[loc,line.sku,line.size,line.side,delta,delta]);
 }else{
  const [result]=await c.execute(`UPDATE warehouse_balances SET on_hand=on_hand+?,updated_at=UTC_TIMESTAMP(3)
   WHERE location_code=? AND sku=? AND size=? AND side=?
   AND on_hand-reserved >= ?`,[delta,loc,line.sku,line.size,line.side,-delta]);
  if(!result.affectedRows)throw err(`Stoc insuficient la ${loc}: ${line.sku} / ${line.size} / ${line.side}, necesar ${-delta}`,409);
 }
 await c.execute(`INSERT INTO warehouse_movements(document_id,location_code,sku,size,side,delta,reason)
 VALUES(?,?,?,?,?,?,?)`,[docId,loc,line.sku,line.size,line.side,delta,reason]);
}
async function ensureLocations(c,request){
 const codes=[...new Set([request.source,request.destination].filter(Boolean))].sort();
 for(const code of codes){
  const [r]=await c.execute('SELECT code FROM warehouse_locations WHERE code=?',[code]);
  if(!r.length)throw err(`Locație necunoscută: ${code}`,404);
 }
}
export function createWarehouseRouter({pool,tx,json,getBody}){
 return async function warehouseRouter(req,res,url){
  const path=url.pathname;
  if(req.method==='GET'&&path==='/api/v1/admin/warehouse/locations'){
   const [rows]=await pool.execute('SELECT code,label,kind FROM warehouse_locations ORDER BY kind,code');return json(res,200,{locations:rows});
  }
  if(req.method==='POST'&&path==='/api/v1/admin/warehouse/locations'){
   const location=normalizeLocation(await getBody(req));
   try{await pool.execute('INSERT INTO warehouse_locations(code,label,kind) VALUES(?,?,?)',[location.code,location.label,location.kind]);}
   catch(e){if(isUniqueViolation(e))throw err('Codul locației există deja.',409);throw e;}
   return json(res,201,{location});
  }
  if(req.method==='GET'&&path==='/api/v1/admin/warehouse/stock'){
   const loc=(url.searchParams.get('location')||'').trim().toUpperCase();
   const args=[];let where='';if(loc){if(!/^[A-Z0-9_]{2,32}$/.test(loc))throw err('Locație invalidă.');where='WHERE location_code=?';args.push(loc);}
   const [rows]=await pool.execute(`SELECT location_code,sku,size,side,on_hand,reserved,(on_hand-reserved) AS available FROM warehouse_balances ${where} ORDER BY location_code,sku,size,side LIMIT 2000`,args);
   return json(res,200,{stock:rows.map(row=>({...row,available:Number(row.available)}))});
  }
  if(req.method==='GET'&&path==='/api/v1/admin/warehouse/documents'){
   const status=url.searchParams.get('status');
   if(status&&!['in_transit','received','completed'].includes(status))throw err('Status invalid.');
   const args=status?[status]:[];
   const [rows]=await pool.execute(`SELECT id,number,operation,status,source_code AS source,destination_code AS destination,created_at,received_at FROM warehouse_documents ${status?'WHERE status=?':''} ORDER BY id DESC LIMIT 200`,args);
   return json(res,200,{documents:rows});
  }
  const detail=/^\/api\/v1\/admin\/warehouse\/documents\/(\d+)$/.exec(path);
  if(req.method==='GET'&&detail){const c=await pool.getConnection();try{return json(res,200,{document:await oneDocument(c,detail[1])});}finally{c.release();}}
  if(req.method==='POST'&&path==='/api/v1/admin/warehouse/documents'){
   const key=req.headers['idempotency-key'];if(typeof key!=='string'||!VALID_KEY.test(key))throw err('Idempotency-Key obligatoriu (16–128, a-z A-Z 0-9 _ -).');
   const request=normalizeWarehouseRequest(await getBody(req));const hash=fingerprint(request);
   const outcome=await tx(async c=>{
    const number=`${request.operation==='receipt'?'REC':request.operation==='sale'?'VNZ':'TR'}-${randomUUID().slice(0,12).toUpperCase()}`;
    const status=['transfer','return'].includes(request.operation)?'in_transit':'completed';
    await ensureLocations(c,request);
    let id;
    try {
     const [insert]=await c.execute(`INSERT INTO warehouse_documents(number,operation,status,source_code,destination_code,idempotency_key,request_fingerprint,note)
       VALUES(?,?,?,?,?,?,?,?)`,[number,request.operation,status,request.source,request.destination,key,hash,request.note]);
     id=String(insert.insertId);
    } catch (error) {
     if (!isUniqueViolation(error)) throw error;
     const [existing]=await c.execute('SELECT id,request_fingerprint FROM warehouse_documents WHERE idempotency_key=? FOR UPDATE',[key]);
     if (!existing.length) throw error;
     if (existing[0].request_fingerprint!==hash) throw err('Idempotency-Key deja utilizată pentru altă operațiune.',409);
     return {document:await oneDocument(c,existing[0].id),replayed:true};
    }
    for(const line of request.lines){
     await c.execute('INSERT INTO warehouse_document_lines(document_id,sku,size,side,quantity) VALUES(?,?,?,?,?)',[id,line.sku,line.size,line.side,line.quantity]);
     if(request.source)await applyDelta(c,request.source,line,-line.quantity,request.operation==='sale'?'sale':'dispatch',id);
     if(request.operation==='receipt')await applyDelta(c,request.destination,line,line.quantity,'receipt',id);
    }
    return {document:await oneDocument(c,id),replayed:false};
   });return json(res,outcome.replayed?200:201,outcome);
  }
  const confirm=/^\/api\/v1\/admin\/warehouse\/documents\/(\d+)\/receive$/.exec(path);
  if(req.method==='POST'&&confirm){
   const id=confirm[1];
   const doc=await tx(async c=>{
    const [q]=await c.execute('SELECT id,operation,status,destination_code FROM warehouse_documents WHERE id=? FOR UPDATE',[id]);
    if(!q.length)throw err('Documentul nu există.',404);
    const h=q[0];if(!['transfer','return'].includes(h.operation))throw err('Documentul nu necesită recepție.',409);
    if(h.status==='received')return oneDocument(c,id); // safe replay, no second credit
    if(h.status!=='in_transit')throw err('Documentul nu este în tranzit.',409);
    const [lines]=await c.execute('SELECT sku,size,side,quantity FROM warehouse_document_lines WHERE document_id=? ORDER BY sku,size,side',[id]);
    for(const line of lines)await applyDelta(c,h.destination_code,line,line.quantity,'arrival',id);
    await c.execute("UPDATE warehouse_documents SET status='received',received_at=UTC_TIMESTAMP(3) WHERE id=?",[id]);
    return oneDocument(c,id);
   });return json(res,200,{document:doc});
  }
  return false;
 };
}
