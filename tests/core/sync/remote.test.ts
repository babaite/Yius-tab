import {describe,expect,it,vi} from 'vitest';
import {createRemoteStore} from '../../../core/sync/remote.js';
import {ZERO_HASH,createChange,newULID} from '../../../core/sync/change-log.js';

describe('remote log writes',()=>{
 it('returns null instead of trusting an ETag read after a write without one',async()=>{
  const request=vi.fn(async()=>({ok:true,status:204,headers:new Headers()})),readTag=vi.fn(async()=>'"other-device"');
  const remote=createRemoteStore({request:request as any,bytes:async()=>new Uint8Array(),readTag,now:()=>100});
  const change=createChange({entity_id:newULID(10),operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'settings',iconTemplate:'https://icons.example/{domain}'},device_id:newULID(20),created_at:10});
  const log={format:'yius-tab-change-log',schema:2,log_id:newULID(1),created_at:1,documents:{settings:newULID(2),order:newULID(3)},changes:[change]};
  expect(await remote.writeLog({url:'https://dav.example/base/yius.json'} as any,log,'"before"')).toBeNull();
  expect(readTag).not.toHaveBeenCalled();
  expect((request.mock.calls[0] as any[])?.[3]?.headers['If-Match']).toBe('"before"');
 });

 it('rechecks when a GET response belongs to a different ETag',async()=>{
  const change=createChange({entity_id:newULID(10),operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'settings',iconTemplate:'https://icons.example/{domain}'},device_id:newULID(20),created_at:10});
  const log={format:'yius-tab-change-log',schema:2,log_id:newULID(1),created_at:1,documents:{settings:newULID(2),order:newULID(3)},changes:[change]};
  const response=new Response(JSON.stringify(log),{status:200,headers:{ETag:'"newer"'}});
  const remote=createRemoteStore({request:async()=>response,bytes:async(response:Response)=>new Uint8Array(await response.arrayBuffer()),readTag:async()=>'"before"',now:()=>100});
  await expect(remote.readLog({url:'https://dav.example/base/yius.json'} as any,'"before"')).rejects.toThrow('syncRace');
 });

 it('rejects the legacy snapshot format instead of migrating it',async()=>{
  const legacy={format:'yius-tab-sync',schema:1,data:{sites:{},order:[],iconTemplate:'https://icons.example/{domain}',records:{}}};
  const response=new Response(JSON.stringify(legacy),{status:200,headers:{ETag:'"legacy"'}});
  const remote=createRemoteStore({request:async()=>response,bytes:async(response:Response)=>new Uint8Array(await response.arrayBuffer()),readTag:async()=>'"legacy"',now:()=>100});
  await expect(remote.readLog({url:'https://dav.example/base/yius.json'} as any,'"legacy"')).rejects.toThrow('syncFormat');
 });

 it('retries instead of parsing a partial configuration response',async()=>{
  const remote=createRemoteStore({request:async()=>new Response('{"format":',{status:206,headers:{ETag:'"partial"'}}),bytes:async()=>new Uint8Array(),readTag:async()=>'"partial"',now:()=>100});
  await expect(remote.readLog({url:'https://dav.example/base/yius.json'} as any,'"partial"')).rejects.toThrow('syncRace');
 });

 it('reads a changed log with one GET when no prior ETag is supplied',async()=>{
  const change=createChange({entity_id:newULID(10),operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'settings',iconTemplate:'https://icons.example/{domain}'},device_id:newULID(20),created_at:10});
  const log={format:'yius-tab-change-log',schema:2,log_id:newULID(1),created_at:1,documents:{settings:newULID(2),order:newULID(3)},changes:[change]};
  const request=vi.fn(async()=>new Response(JSON.stringify(log),{status:200,headers:{ETag:'"one-get"'}})),readTag=vi.fn(async()=>'"fallback"');
  const remote=createRemoteStore({request:request as any,bytes:async(response:Response)=>new Uint8Array(await response.arrayBuffer()),readTag,now:()=>100});
  const result=await remote.readLog({url:'https://dav.example/base/yius.json'} as any);
  expect(request).toHaveBeenCalledOnce();
  expect(readTag).not.toHaveBeenCalled();
  expect(result.etag).toBe('"one-get"');
  expect(result.log).toEqual(log);
 });

 it('round-trips a gzip-encoded log when the provider preserves compressed bytes',async()=>{
  const change=createChange({entity_id:newULID(10),operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'settings',iconTemplate:'https://icons.example/{domain}'},device_id:newULID(20),created_at:10});
  const log={format:'yius-tab-change-log',schema:2,log_id:newULID(1),created_at:1,documents:{settings:newULID(2),order:newULID(3)},changes:[change]};
  const compressed=await new Response(new Blob([JSON.stringify(log)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const remote=createRemoteStore({request:async()=>new Response(compressed,{status:200,headers:{ETag:'"gzip"'}}),bytes:async(response:Response)=>new Uint8Array(await response.arrayBuffer()),readTag:async()=>'"gzip"',now:()=>100});
  expect((await remote.readLog({url:'https://dav.example/base/yius.json'} as any)).log).toEqual(log);
 });

 it('applies the byte limit while reading the decompressed stream',async()=>{
  const compressed=await new Response(new Blob(['{}']).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  let calls=0;
  const remote=createRemoteStore({
   request:async()=>new Response(compressed,{status:200,headers:{ETag:'"gzip"'}}),
   bytes:async(_response:Response,limit?:number)=>{
    calls++;
    if(calls===1)return new Uint8Array(compressed);
    expect(limit).toBe(12*1024*1024);
    throw new Error('syncTooLarge');
   },
   readTag:async()=>'"gzip"',
   now:()=>100
  });
  await expect(remote.readLog({url:'https://dav.example/base/yius.json'} as any)).rejects.toThrow('syncTooLarge');
 });
});
