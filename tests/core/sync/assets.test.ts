import {describe,expect,it,vi} from 'vitest';
import {createAssetService} from '../../../core/sync/assets.js';
import {hashBlob} from '../../../sync/model.js';

describe('sync asset ordering',()=>{
 it('downloads and verifies referenced assets before publishing them',async()=>{
  const blob=new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),asset=await hashBlob(blob),order:string[]=[],blobs=new Map(),meta:any={};
  const request=vi.fn(async(_config:any,method:string)=>{
   order.push(method);return method==='GET'?{ok:true,status:200,body:new Blob([new Uint8Array([1,2,3])]).stream()}:{ok:true,status:201};
  });
  const service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request:request as any,bytes:async()=>new Uint8Array([1,2,3]),cache:{get:async()=>null,put:async()=>{}},now:()=>100,blobs,recentUploads:new Map()});
  const data:any={records:{'https://example.com/':{items:[{asset,bytes:3,mime:'image/png',width:1,height:1}]}},sites:{},order:[],iconTemplate:'https://icons.example/{domain}'};
  await service.acquireAssets({url:'https://dav.example/file.json'} as any,data,new Set(),meta);
  expect(order).toEqual(['GET','PUT']);
  expect(meta.assets).toContain(asset);
 });

 it('marks upload failures with a machine-readable stage',async()=>{
  const blob=new Blob(['x'],{type:'image/png'}),asset=await hashBlob(blob),service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request:(async(_config:any,method:string)=>method==='PUT'?{ok:false,status:500}:{ok:true,status:200}) as any,bytes:async()=>new Uint8Array(),cache:{get:async()=>null,put:async()=>{}},now:()=>100,blobs:new Map([[asset,blob]]),recentUploads:new Map()});
  const data:any={records:{'https://example.com/':{items:[{asset,bytes:1,mime:'image/png',width:1,height:1}]}},sites:{},order:[],iconTemplate:'https://icons.example/{domain}'};
  await expect(service.acquireAssets({url:'https://dav.example/file.json'} as any,data,new Set(),{})).rejects.toMatchObject({stage:'asset-upload'});
 });

 it('only garbage-collects old unreferenced assets',async()=>{
  const old='a'.repeat(64),recent='b'.repeat(64),referenced='c'.repeat(64),deleted:string[]=[];
  const service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request:async(_config:any,method:string,url:string)=>{if(method==='DELETE')deleted.push(url);return {ok:true,status:204};},bytes:async()=>new Uint8Array(),cache:{get:async()=>null,put:async()=>{}},now:()=>40*86400000,blobs:new Map(),recentUploads:new Map()});
  const meta:any={assets:[old,recent,referenced],garbage:{[old]:1,[recent]:39*86400000,[referenced]:1}};
  expect(await service.collectGarbage({url:'https://dav.example/file.json'} as any,meta,new Set([referenced]))).toEqual([old]);
  expect(deleted).toHaveLength(1);
 });

 it('throttles garbage collection after a recent attempt',async()=>{
  const request=vi.fn(async()=>({ok:true,status:204}));
  const service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request,bytes:async()=>new Uint8Array(),cache:{get:async()=>null,put:async()=>{}},now:()=>100,blobs:new Map(),recentUploads:new Map()});
  const meta:any={garbage:{['a'.repeat(64)]:1},lastGcAttemptAt:50};
  expect(await service.collectGarbage({url:'https://dav.example/file.json'} as any,meta,new Set())).toEqual([]);
  expect(request).not.toHaveBeenCalled();
 });

 it('skips downloads for assets already known to the remote during a local-only change',async()=>{
  const asset='a'.repeat(64),request=vi.fn(async()=>new Response('',{status:204})),blob=new Blob(['x'],{type:'image/png'});
  const service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request:request as any,bytes:async()=>new Uint8Array(),cache:{get:async()=>null,put:async()=>{}},now:()=>100,blobs:new Map([[asset,blob]]),recentUploads:new Map()});
  const data:any={records:{'https://example.com/':{items:[{asset,bytes:1,mime:'image/png',width:1,height:1}]}},sites:{},order:[],iconTemplate:'https://icons.example/{domain}'};
  await service.acquireAssets({url:'https://dav.example/file.json'} as any,data,new Set([asset]),{});
  expect(request).not.toHaveBeenCalled();
 });

 it('downloads a known remote asset when this device does not have its blob',async()=>{
  const payload=new Uint8Array([1,2,3]),blob=new Blob([payload],{type:'image/png'}),asset=await hashBlob(blob),calls:string[]=[];
  const request=vi.fn(async(_config:any,method:string)=>{calls.push(method);return method==='GET'?{ok:true,status:200}:{ok:true,status:201};});
  const blobs=new Map(),meta:any={},cache={get:async()=>null,put:async()=>{}};
  const service=createAssetService({api:{storage:{local:{get:async()=>({})}}},request:request as any,bytes:async()=>payload,cache,now:()=>100,blobs,recentUploads:new Map()});
  const data:any={records:{'https://example.com/':{items:[{asset,bytes:3,mime:'image/png',width:1,height:1}]}},sites:{},order:[],iconTemplate:'https://icons.example/{domain}'};
  await service.acquireAssets({url:'https://dav.example/file.json'} as any,data,new Set([asset]),meta);
  expect(calls).toEqual(['GET']);
  expect([...new Uint8Array(await blobs.get(asset).arrayBuffer())]).toEqual([1,2,3]);
 });
});
