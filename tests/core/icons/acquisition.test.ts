import {describe,expect,it,vi} from 'vitest';
import {createIconAcquisition} from '../../../core/icons/acquisition.js';

describe('icon acquisition persistence',()=>{
 it('does not publish an in-memory record when storage fails',async()=>{
  const records=new Map(),onRecord=vi.fn(),store=vi.fn(async()=>{throw new DOMException('full','QuotaExceededError');});
  const service=createIconAcquisition({
   records,
   cached:async()=>null,
   store,
   discover:async()=>({items:[{glyph:'X',background:'#000',foreground:'#fff',url:'https://example.com/icon'}],newMisses:[],unknownSources:[],unknown:false}),
   download:vi.fn(),
   appStoreMatches:vi.fn(),
   thirdPartyURL:async()=>null,
   uiError:(key:any)=>Object.assign(new Error(key),{uiKey:key}),
   getSource:()=>'auto',
   onRecord,
   missCache:{isMiss:async()=>false,rememberMany:async()=>{}},
   now:()=>100
  });
  await expect(service.getRecord({id:'1',title:'Example',url:'https://example.com/'},false,'auto')).rejects.toMatchObject({stage:'storage'});
  expect(records.has('https://example.com/')).toBe(false);
  expect(onRecord).not.toHaveBeenCalled();
 });

 it('persists source-level backoff after an all-unknown attempt',async()=>{
  const records=new Map(),discover=vi.fn(async()=>({items:[],newMisses:[],unknownSources:[{kind:'icon',url:'https://example.com/favicon.ico'}],unknown:true}));
  const service=createIconAcquisition({records,cached:async()=>null,store:async()=>{},discover,download:vi.fn(),appStoreMatches:vi.fn(),thirdPartyURL:async()=>null,uiError:(key:any)=>Object.assign(new Error(key),{uiKey:key}),getSource:()=>'auto',onRecord:vi.fn(),missCache:{isMiss:async()=>false,rememberMany:async()=>{}},now:()=>1000});
  const bookmark={id:'1',title:'Example',url:'https://example.com/'};
  const first=await service.getRecord(bookmark,false,'auto');
  expect(first.siteFailures).toBe(1);
  expect(first.siteRetryAfter).toBe(16000);
  await service.getRecord(bookmark,false,'auto');
  expect(discover).toHaveBeenCalledOnce();
 });
});
