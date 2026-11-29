import {describe,expect,it} from 'vitest';
import {createWebDAV} from '../../../core/net/webdav.js';

describe('WebDAV provider optimization',()=>{
 it('skips redundant compatibility writes on Jianguoyun after preparing folders',async()=>{
  const config={enabled:true,url:'https://dav.jianguoyun.com/dav/YiusTab/yius-tab.json',username:'',password:''};
  const methods:string[]=[];
  const api={storage:{local:{get:async()=>({settings:{cloud:config}})}}};
  const fetcher=async(_url:string,{method}:{method:string})=>{methods.push(method);return new Response('',{status:405});};
  const dav=createWebDAV({api:api as any,fetcher:fetcher as any,isOnline:()=>true,sleep:async()=>{},random:()=>0});
  const meta:any={};
  await dav.probe(config,meta,'configuration-key');
  expect(methods).toEqual(['MKCOL','MKCOL']);
  expect(meta.probed).toBeTruthy();
 });

 it('bypasses cached partial responses for every WebDAV request',async()=>{
  const config={enabled:true,url:'https://dav.example/sync.json',username:'',password:''};
  let options:any;
  const api={storage:{local:{get:async()=>({settings:{cloud:config}})}}};
  const fetcher=async(_url:string,next:any)=>{options=next;return new Response('{}',{status:200});};
  const dav=createWebDAV({api:api as any,fetcher:fetcher as any,isOnline:()=>true,sleep:async()=>{},random:()=>0});
  await dav.request(config,'GET',config.url);
  expect(options.cache).toBe('no-store');
  expect(options.headers['Cache-Control']).toBe('no-cache');
 });

 it('reads an unchanged version with one HEAD request when the provider supplies an ETag',async()=>{
  const config={enabled:true,url:'https://dav.example/sync.json',username:'',password:''};
  const methods:string[]=[];
  const api={storage:{local:{get:async()=>({settings:{cloud:config}})}}};
  const fetcher=async(_url:string,{method}:{method:string})=>{methods.push(method);return new Response(null,{status:200,headers:{ETag:'"head"'}});};
  const dav=createWebDAV({api:api as any,fetcher:fetcher as any,isOnline:()=>true,sleep:async()=>{},random:()=>0});
  expect(await dav.headTag(config)).toBe('"head"');
  expect(methods).toEqual(['HEAD']);
 });

 it('uses one range GET for Jianguoyun because HEAD omits its ETag',async()=>{
  const config={enabled:true,url:'https://dav.jianguoyun.com/dav/YiusTab/yius-tab.json',username:'',password:''};
  const methods:string[]=[];
  const api={storage:{local:{get:async()=>({settings:{cloud:config}})}}};
  const fetcher=async(_url:string,{method,headers}:{method:string;headers:Record<string,string>})=>{methods.push(method);expect(headers.Range).toBe('bytes=0-0');return new Response('x',{status:206,headers:{ETag:'"range"'}});};
  const dav=createWebDAV({api:api as any,fetcher:fetcher as any,isOnline:()=>true,sleep:async()=>{},random:()=>0});
  expect(await dav.headTag(config)).toBe('"range"');
  expect(methods).toEqual(['GET']);
 });
});
