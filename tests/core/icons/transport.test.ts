import {describe,expect,it,vi} from 'vitest';
import {ICON_STATE,request} from '../../../core/icons/transport.js';

describe('icon transport',()=>{
 it('sends image Accept and controlled referrer without credentials',async()=>{
  const fetcher=vi.fn(async()=>new Response(new Uint8Array([1,2,3]),{status:200,headers:{'content-type':'image/png'}}));
  const result=await request('https://example.com/icon.png',{accept:'image/*',referrer:'https://example.com/',fetcher:fetcher as any});
  expect(result.state).toBe(ICON_STATE.HIT);
  expect(result.blob?.type).toBe('image/png');
  expect((fetcher.mock.calls[0] as any[])?.[1]).toMatchObject({credentials:'omit',referrer:'https://example.com/',headers:{Accept:'image/*'}});
 });

 it('classifies 404 as miss and 403 as unknown',async()=>{
  const miss=await request('https://example.com/a',{fetcher:(async()=>new Response(null,{status:404})) as any});
  const forbidden=await request('https://example.com/a',{fetcher:(async()=>new Response('denied',{status:403})) as any});
  expect(miss.state).toBe(ICON_STATE.MISS);
  expect(forbidden.state).toBe(ICON_STATE.UNKNOWN);
 });
});
