import {MAX_ICON_ITEMS} from '../../sync/model.js';

let database,opening;
export function validIconRecord(value){
 if(!value||typeof value!=='object'||!Array.isArray(value.items)||value.items.length>MAX_ICON_ITEMS)return false;
 const validItem=item=>item&&typeof item==='object'&&((typeof item.glyph==='string'&&item.glyph.length>0)||(item.blob instanceof Blob&&Number.isFinite(item.width)&&item.width>0&&Number.isFinite(item.height)&&item.height>0));
 return value.items.every(validItem)&&['upload','thirdParty','appStore'].every(key=>value[key]==null||validItem(value[key]));
}
function open(){
 if(database)return Promise.resolve(database);
 if(opening)return opening;
 const work=new Promise((resolve,reject)=>{
  let settled=false;
  const timeout=setTimeout(()=>{if(!settled){settled=true;reject(new Error('indexedDBTimeout'));}},5000);
  let request;
  try{request=indexedDB.open('bliphome-icons',2);}catch(error){clearTimeout(timeout);reject(error);return;}
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('icons'))db.createObjectStore('icons');if(!db.objectStoreNames.contains('logo-misses'))db.createObjectStore('logo-misses');};
  request.onblocked=()=>{if(!settled){settled=true;clearTimeout(timeout);reject(new Error('indexedDBBlocked'));}};
  request.onsuccess=()=>{clearTimeout(timeout);if(settled)return;settled=true;database=request.result;database.onversionchange=()=>{database.close();database=null;opening=null;};if('onclose'in database)database.onclose=()=>{database=null;opening=null;};resolve(database);};
  request.onerror=()=>{clearTimeout(timeout);if(!settled){settled=true;reject(request.error||new Error('indexedDBOpenFailed'));}};
 });
 opening=work.then(db=>db,error=>{opening=null;throw error;});
 return opening;
}
export async function dbCached(key){const db=await open();return new Promise((resolve,reject)=>{const r=db.transaction('icons').objectStore('icons').get(key);r.onsuccess=()=>resolve(validIconRecord(r.result)?r.result:null);r.onerror=()=>reject(r.error);});}
export async function dbStore(key,value){const preview={...value,preview:true};await dbWriteRecords([{key,value:preview}],false);return preview;}
export async function dbCommit(key,value){const committed={...value,preview:false};await dbWriteRecords([{key,value:committed}],false);return committed;}
export async function dbReadRecords(){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('icons'),out=[],r=tx.objectStore('icons').openCursor();r.onsuccess=()=>{const c=r.result;if(c){if(validIconRecord(c.value))out.push({key:c.key,value:c.value});c.continue();}};tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error);});}
export async function dbWriteRecords(entries){
 for(const entry of entries)if(!validIconRecord(entry.value))throw Object.assign(new Error('invalidIconRecord'),{stage:'storage'});
 const db=await open();
 try{await new Promise((resolve,reject)=>{const tx=db.transaction('icons','readwrite');for(const entry of entries)tx.objectStore('icons').put(entry.value,entry.key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
 catch(error){error.stage='storage';throw error;}
}
export async function dbReadMiss(key){const db=await open();return new Promise((resolve,reject)=>{const r=db.transaction('logo-misses').objectStore('logo-misses').get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function dbStoreMiss(key,value){const db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('logo-misses','readwrite');tx.objectStore('logo-misses').put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
export async function dbPruneMisses(now=Date.now()){const db=await open();await new Promise((resolve,reject)=>{const tx=db.transaction('logo-misses','readwrite'),store=tx.objectStore('logo-misses'),cursor=store.openCursor();cursor.onsuccess=()=>{const current=cursor.result;if(!current)return;if(!(current.value?.expiresAt>now))current.delete();current.continue();};tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}
