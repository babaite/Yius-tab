import {describe,expect,it} from 'vitest';
import {createCredentialVault} from '../../../core/net/credential-vault.js';

function memoryStore(){
 const values=new Map<string,unknown>(),storage={values,get:async(key:string)=>values.has(key)?{[key]:values.get(key)}:{},set:async(valuesToSet:Record<string,unknown>)=>{for(const [key,value]of Object.entries(valuesToSet))values.set(key,value);},remove:async key=>{values.delete(key);}};
 let key:unknown=null;
 return {storage,keyStore:{get:async()=>key,set:async value=>{key=value;},clear:async()=>{key=null;}}};
}

describe('credential vault',()=>{
 it('round-trips credentials without storing plaintext',async()=>{
  const {storage,keyStore}=memoryStore(),vault=createCredentialVault({storage:storage as any,keyStore:keyStore as any});
  await vault.save({username:'alice',password:'secret-value'});
  expect(JSON.stringify([...storage.values.values()])).not.toContain('alice');
  expect(JSON.stringify([...storage.values.values()])).not.toContain('secret-value');
  expect(await vault.load()).toEqual({username:'alice',password:'secret-value'});
 });

 it('clears the ciphertext and key together',async()=>{
  const {storage,keyStore}=memoryStore(),vault=createCredentialVault({storage:storage as any,keyStore:keyStore as any});
  await vault.save({username:'alice',password:'secret'});
  await vault.clear();
  expect(storage.values.size).toBe(0);
  expect(await vault.load()).toEqual({username:'',password:''});
 });
});
