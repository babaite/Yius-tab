import {describe,expect,it,vi} from 'vitest';
import {createIconAcquisition} from '../../../core/icons/acquisition.js';
import {discover} from '../../../core/icons/website.js';
import {ICON_STATE} from '../../../core/icons/transport.js';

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

 it('runs the real website discovery with asynchronous miss lookups',async()=>{
  const page='https://example.com/',pageURL='https://example.com/page',iconURL='https://example.com/icon.png';
  const requestIcon=vi.fn(async(url:string)=>url===pageURL
   ?{state:ICON_STATE.HIT,status:200,url,contentType:'text/html',blob:new Blob(['<!doctype html><html><head></head></html>'],{type:'text/html'})}
   :{state:ICON_STATE.MISS,status:404,url,blob:new Blob([])});
  const downloadIcon=vi.fn(async(url:string)=>{
   if(url===iconURL)return {url,width:128,height:128,vector:true,blob:new Blob(['<svg/>'],{type:'image/svg+xml'})};
   const error:any=new Error('not found');error.iconState=ICON_STATE.MISS;throw error;
  });
  const service=createIconAcquisition({
   records:new Map(),
   cached:async()=>null,
   store:async()=>{},
   discover:(url:string,options:any)=>discover(url,{...options,requestIcon:requestIcon as any,downloadIcon:downloadIcon as any,parseIcons:()=>({base:page,links:[{rel:['icon'],href:iconURL,sizes:'128x128'}],manifests:[]})}),
   download:vi.fn(),
   appStoreMatches:vi.fn(),
   thirdPartyURL:async()=>null,
   uiError:(key:any)=>Object.assign(new Error(key),{uiKey:key}),
   getSource:()=>'auto',
   onRecord:vi.fn(),
   missCache:{isMiss:async()=>false,rememberMany:async()=>{}},
   now:()=>100
  });
  const result=await service.getRecord({id:'1',title:'Example',url:pageURL},false,'auto');
  expect(result.items?.some(item=>item.url===iconURL)).toBe(true);
 });

 it('coalesces repeated fetches for the same site and source',async()=>{
  let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;}),store=vi.fn(async(_key,value)=>({...value,preview:true})),discover=vi.fn(async()=>{await gate;return {items:[{glyph:'E',background:'#000',foreground:'#fff',url:'https://example.com/icon'}],newMisses:[],unknownSources:[],unknown:false};});
  const service=createIconAcquisition({records:new Map(),cached:async()=>null,store,discover,download:vi.fn(),appStoreMatches:vi.fn(),thirdPartyURL:async()=>null,uiError:(key:any)=>Object.assign(new Error(key),{uiKey:key}),getSource:()=>'auto',onRecord:vi.fn(),missCache:{isMiss:async()=>false,rememberMany:async()=>{}},now:()=>100});
  const bookmark={id:'1',title:'Example',url:'https://example.com/'};
  const first=service.getRecord(bookmark,true,'auto'),second=service.getRecord(bookmark,true,'auto');
  release();
  const [one,two]=await Promise.all([first,second]);
  expect(discover).toHaveBeenCalledOnce();
  expect(store).toHaveBeenCalledOnce();
  expect(two).toBe(one);
  expect(one.preview).toBe(true);
 });
});
