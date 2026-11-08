import assert from 'node:assert/strict';
import {createIconAcquisition} from '../core/icons/acquisition.js';
import {createMissCache,ICON_CACHE_VERSION,ICON_MISS_PREFIX,ICON_MISS_TTL,missCacheKey} from '../core/icons/miss-cache.js';
import {ICON_STATE,ICON_TIMEOUT_MS,request} from '../core/icons/transport.js';

const url='https://example.com/favicon.ico';
assert.equal(ICON_TIMEOUT_MS,2500);

{
 let signal;
 const result=await request(url,{fetcher:async(_url,options)=>{signal=options.signal;return new Response(new Uint8Array([1,2,3]),{status:200});}});
 assert.equal(result.state,ICON_STATE.HIT);
 assert.ok(signal instanceof AbortSignal);
 assert.equal(signal.aborted,false);
}

{
 const result=await request(url,{fetcher:async()=>new Response('',{status:404})});
 assert.equal(result.state,ICON_STATE.MISS);
}

{
 const result=await request(url,{fetcher:async()=>new Response('',{status:200})});
 assert.equal(result.state,ICON_STATE.MISS);
}

for(const status of [429,500]){
 const result=await request(url,{fetcher:async()=>new Response('',{status})});
 assert.equal(result.state,ICON_STATE.UNKNOWN);
 assert.equal(result.status,status);
}

{
 const result=await request(url,{timeout:5,fetcher:async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))});
 assert.equal(result.state,ICON_STATE.UNKNOWN);
}

{
 const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array([1]));controller.error(new Error('body interrupted'));}});
 const result=await request(url,{fetcher:async()=>new Response(stream,{status:200})});
 assert.equal(result.state,ICON_STATE.UNKNOWN);
}

{
 let clock=1000;
 const values=new Map();
 const cache=createMissCache({read:async key=>values.get(key),write:async(key,value)=>values.set(key,value),now:()=>clock});
 const source={kind:'icon',url};
 await cache.remember('https://example.com/',source);
 const key=missCacheKey('https://example.com/',source);
 assert.ok(key.startsWith(ICON_MISS_PREFIX));
 assert.ok(key.includes('example.com'));
 assert.equal(key.endsWith(':'+ICON_CACHE_VERSION),true);
 assert.equal(await cache.isMiss('https://example.com/',source),true);
 clock+=ICON_MISS_TTL+1;
 assert.equal(await cache.isMiss('https://example.com/',source),false);
}

{
 const writes=[],misses=[];
 let call=0;
 const discover=async()=>{
  call++;
  if(call===1)return {items:[],newMisses:[],unknownSources:[{kind:'icon',url}],unknown:true};
  return {items:[{url,blob:new Blob(['icon']),width:64,height:64,vector:false,background:'#ffffff'}],newMisses:[],unknownSources:[],unknown:false};
 };
 const missCache={isMiss:async()=>false,rememberMany:async()=>{}};
 const service=createIconAcquisition({records:new Map(),cached:async()=>null,store:async(_key,value)=>writes.push(value),discover,download:async()=>{throw new Error('unexpected third-party');},appStoreMatches:async()=>[],thirdPartyURL:async()=>null,uiError:key=>new Error(key),getSource:()=>'auto',onRecord:()=>{},missCache});
 const browser={url:'https://example.com/',title:'Example'};
 await service.getRecord(browser,true,'auto');
 assert.equal(writes.length,0);
 const record=await service.getRecord(browser,true,'auto');
 assert.equal(writes.length,1);
 assert.equal(record.items.length,1);
}

{
 const missing={kind:'icon',url};
 const remembered=[];
 const service=createIconAcquisition({records:new Map(),cached:async()=>null,store:async()=>assert.fail('miss must not persist a site record'),discover:async()=>({items:[],newMisses:[missing],unknownSources:[],unknown:false}),download:async()=>{},appStoreMatches:async()=>[],thirdPartyURL:async()=>null,uiError:key=>new Error(key),getSource:()=>'auto',onRecord:()=>{},missCache:{isMiss:async()=>false,rememberMany:async(_pageURL,sources)=>remembered.push(...sources)}});
 await service.getRecord({url:'https://example.com/',title:'Example'},false,'auto');
 assert.deepEqual(remembered,[missing]);
}

console.log('icon loader tests passed');
