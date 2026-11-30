const DATABASE='yius-tab-credentials',STORE='keys',KEY_ID='cloud-v1',STORAGE_KEY='cloudCredentials';
const encoder=new TextEncoder(),decoder=new TextDecoder();

function bytes64(bytes){
 let raw='';for(const byte of bytes)raw+=String.fromCharCode(byte);return btoa(raw);
}
function from64(value){
 const raw=atob(value),bytes=new Uint8Array(raw.length);for(let index=0;index<raw.length;index++)bytes[index]=raw.charCodeAt(index);return bytes;
}
function indexedKeyStore(indexedDB){
 let database;
 function open(){
  if(database)return Promise.resolve(database);
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open(DATABASE,1);
   request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
   request.onsuccess=()=>{database=request.result;resolve(database);};request.onerror=()=>reject(request.error);
  });
 }
 async function run(mode,action){const db=await open();return new Promise((resolve,reject)=>{const transaction=db.transaction(STORE,mode),request=action(transaction.objectStore(STORE));request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
 return {get:()=>run('readonly',store=>store.get(KEY_ID)),set:key=>run('readwrite',store=>store.put(key,KEY_ID)),clear:()=>run('readwrite',store=>store.delete(KEY_ID))};
}

export function createCredentialVault({storage=globalThis.chrome?.storage?.local,indexedDB=globalThis.indexedDB,crypto=globalThis.crypto,keyStore=null}={}){
 let volatileKey=null;
 const keys=keyStore||(indexedDB?indexedKeyStore(indexedDB):{get:async()=>volatileKey,set:async key=>{volatileKey=key;},clear:async()=>{volatileKey=null;}});
 async function key(){
  let value=await keys.get();
  if(!value){value=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await keys.set(value);}
  return value;
 }
 async function save(credentials={}){
  const username=typeof credentials.username==='string'?credentials.username:'',password=typeof credentials.password==='string'?credentials.password:'';
  if(username.length>1024||password.length>4096)throw new Error('syncCredentials');
  if(!username&&!password){await clear();return;}
  const iv=crypto.getRandomValues(new Uint8Array(12)),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),encoder.encode(JSON.stringify({username,password})));
  await storage.set({[STORAGE_KEY]:{version:1,iv:bytes64(iv),ciphertext:bytes64(new Uint8Array(ciphertext))}});
 }
 async function load(){
  const saved=(await storage.get(STORAGE_KEY))?.[STORAGE_KEY];
  if(!saved)return {username:'',password:''};
  if(saved.version!==1||typeof saved.iv!=='string'||typeof saved.ciphertext!=='string'||saved.iv.length>128||saved.ciphertext.length>65536)throw new Error('syncCredentials');
  try{
   const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(saved.iv)},await key(),from64(saved.ciphertext));
   const value=JSON.parse(decoder.decode(plaintext));
   if(typeof value.username!=='string'||typeof value.password!=='string')throw new Error();
   return {username:value.username,password:value.password};
  }catch{throw new Error('syncCredentials');}
 }
 async function clear(){await storage.remove(STORAGE_KEY);await keys.clear();}
 return {save,load,clear};
}

export const credentialVault=createCredentialVault();
