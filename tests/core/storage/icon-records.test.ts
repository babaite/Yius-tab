import {beforeEach,describe,expect,it,vi} from 'vitest';
import {validIconRecord} from '../../../core/storage/icon-records.js';

describe('icon record validation',()=>{
 beforeEach(()=>{vi.resetModules();vi.unstubAllGlobals();});
 it('accepts records backed by real Blobs',()=>{
  expect(validIconRecord({items:[{blob:new Blob(['x'],{type:'image/png'}),width:32,height:32}]})).toBe(true);
 });

 it('rejects corrupt records and remote descriptors without Blobs',()=>{
  expect(validIconRecord({items:[{asset:'a'.repeat(64),width:32,height:32}]})).toBe(false);
  expect(validIconRecord({items:null})).toBe(false);
 });

 it('retries indexedDB.open after an open failure',async()=>{
  let attempt=0;
  const request=()=>{
   const value:any={};
   value.onerror=null;value.onsuccess=null;
   return value;
  };
  const first=request(),second=request();
  const db:any={
   objectStoreNames:{contains:()=>true},
   onversionchange:null,onclose:null,
   transaction:()=>({objectStore:()=>({get:()=>{const get:any={onerror:null,onsuccess:null,result:null};queueMicrotask(()=>get.onsuccess?.());return get;}})})
  };
  vi.stubGlobal('indexedDB',{open:vi.fn(()=>{
   attempt++;
   const value=attempt===1?first:second;
   queueMicrotask(()=>{if(attempt===1){value.error=new Error('open failed');value.onerror?.();}else{value.result=db;value.onsuccess?.();}});
   return value;
  })});
  const storage=await import('../../../core/storage/icon-records.js');
  await expect(storage.dbCached('one')).rejects.toThrow('open failed');
  await expect(storage.dbCached('two')).resolves.toBeNull();
  expect(attempt).toBe(2);
 });
});
