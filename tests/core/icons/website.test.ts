import {describe,expect,it,vi} from 'vitest';
import {discover,manifestIcons} from '../../../core/icons/website.js';
import {ICON_STATE} from '../../../core/icons/transport.js';

const pageURL='https://www.google.com/';
const requestIcon=vi.fn(async(url:string)=>{
 if(url===pageURL)return {state:ICON_STATE.HIT,status:200,url,contentType:'text/html; charset=utf-8',blob:new Blob(['<!doctype html><html><head></head><body>ok</body></html>'],{type:'text/html'})};
 if(url.endsWith('/manifest.webmanifest'))return {state:ICON_STATE.HIT,status:200,url,contentType:'application/manifest+json',blob:new Blob([JSON.stringify({icons:[{src:'manifest-128.png',sizes:'128x128',type:'image/png'}]})],{type:'application/manifest+json'})};
 return {state:ICON_STATE.MISS,status:404,url,contentType:'',blob:new Blob([])};
});
const downloadIcon=vi.fn(async(url:string)=>{
 if(url.includes('manifest-128.png'))return {url,width:128,height:128,vector:false,blob:new Blob(['manifest'],{type:'image/png'})};
 if(url.includes('gstatic.com'))return {url,width:192,height:192,vector:true,blob:new Blob(['<svg/>'],{type:'image/svg+xml'})};
 const error:any=new Error('not found');error.iconState=ICON_STATE.MISS;throw error;
});
const parseIcons=vi.fn(()=>({base:pageURL,links:[],manifests:[{rel:['manifest'],href:'/manifest.webmanifest',sizes:''}]}));

describe('icon discovery',()=>{
 it('adds official and manifest candidates before third-party fallback',async()=>{
  const result=await discover(pageURL,{requestIcon:requestIcon as any,downloadIcon:downloadIcon as any,parseIcons:parseIcons as any});
  expect(result.items[0]).toMatchObject({vector:true});
  expect(result.items.some(item=>item.url.includes('gstatic.com'))).toBe(true);
  expect(result.items.some(item=>item.url.includes('manifest-128.png'))).toBe(true);
  expect(result.newMisses.some(item=>item.kind==='html')).toBe(false);
 });

 it('does not cache an anti-bot page as an HTML miss',async()=>{
  const blocked=vi.fn(async(url:string)=>({state:ICON_STATE.HIT,status:200,url,contentType:'text/html',blob:new Blob(['<html><body>Verify you are human. Cloudflare challenge</body></html>'],{type:'text/html'})}));
  const result=await discover(pageURL,{requestIcon:blocked as any,downloadIcon:downloadIcon as any,parseIcons:parseIcons as any});
  expect(result.newMisses.some(item=>item.kind==='html')).toBe(false);
  expect(result.unknownSources?.some(item=>item.kind==='html')).toBe(true);
 });

 it('normalizes and de-duplicates manifest icons',()=>{
  expect(manifestIcons({icons:[{src:'a.png',sizes:'32x32'},{src:'a.png',sizes:'64x64'}]},pageURL)).toEqual([{href:'a.png',base:pageURL,sizes:'32x32',type:'icon'}]);
 });

 it('accepts a synchronous miss predicate without calling .catch on a boolean',async()=>{
  const result=await discover(pageURL,{requestIcon:requestIcon as any,downloadIcon:downloadIcon as any,parseIcons:parseIcons as any,isMiss:()=>false});
  expect(result.items.length).toBeGreaterThan(0);
 });
});
