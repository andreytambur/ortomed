import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeWarehouseRequest,normalizeWarehouseLines,fingerprint,normalizeLocation} from './warehouseValidation.js';
test('separate side variants and merge duplicates',()=>{
 const v=normalizeWarehouseLines([{sku:'ort-001',size:'m',side:'stang',quantity:2},{sku:'ORT-001',size:'M',side:'STANG',quantity:3},{sku:'ORT-001',size:'M',side:'DREPT',quantity:1}]);
 assert.equal(v.length,2);assert.equal(v.find(x=>x.side==='STANG').quantity,5);
});
test('rejects invalid quantities or missing side',()=>{
 assert.throws(()=>normalizeWarehouseLines([{sku:'A',size:'M',quantity:2}]));
 assert.throws(()=>normalizeWarehouseLines([{sku:'A',size:'M',side:'STANG',quantity:-1}]));
});
test('documents require correct locations',()=>{
 assert.throws(()=>normalizeWarehouseRequest({operation:'transfer',source:'CENTRAL',destination:'CENTRAL',lines:[{sku:'A',size:'M',side:'STANG',quantity:1}]}));
 assert.equal(normalizeWarehouseRequest({operation:'receipt',destination:'CENTRAL',lines:[{sku:'A',size:'M',side:'STANG',quantity:1}]}).operation,'receipt');
});
test('canonical fingerprint independent of line ordering',()=>{
 const a={operation:'sale',source:'CENTRAL',lines:[{sku:'A',size:'M',side:'STANG',quantity:2},{sku:'B',size:'M',side:'DREPT',quantity:1}]};
 const b={...a,lines:[...a.lines].reverse()};
 assert.equal(fingerprint(normalizeWarehouseRequest(a)),fingerprint(normalizeWarehouseRequest(b)));
});
test('locations cannot redefine CENTRAL',()=>assert.throws(()=>normalizeLocation({code:'CENTRAL',kind:'central',label:'Warehouse'})));
