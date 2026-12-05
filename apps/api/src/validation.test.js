import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLines } from './validation.js';
test('combines duplicates by SKU and size',()=>assert.deepEqual(normalizeLines([{sku:' ort-001 ',size:'m',quantity:2},{sku:'ORT-001',size:'M',quantity:3}]),[{sku:'ORT-001',size:'M',quantity:5}]));
test('rejects malformed quantity',()=>assert.throws(()=>normalizeLines([{sku:'ORT-001',size:'M',quantity:-1}])));
test('rejects empty items',()=>assert.throws(()=>normalizeLines([])));
