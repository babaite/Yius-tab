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
});
