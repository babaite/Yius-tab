import {webURL,request,ICON_STATE} from './transport.js';
import {download} from './codec.js';
import {iconDeclarations} from './metadata.js';
import {officialIconURLs} from './official.js';

const IMAGE_ACCEPT='image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';
const HTML_ACCEPT='text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.5,*/*;q=0.1';
const INTERSTITIAL=/(?:captcha|cloudflare|challenge|access denied|verify (?:you are|that you are) human|robot check)/i;
function documentLike(contentType,text){
 const type=String(contentType||'').split(';')[0].toLowerCase(),head=text.trimStart().slice(0,512).toLowerCase();
 const markup=/^(?:<!doctype\s+html|<html\b|<head\b|<body\b)/.test(head);
 return markup&&(!type||['text/html','application/xhtml+xml','application/xml','text/xml','text/plain'].includes(type));
}
function referrerFor(pageURL,candidateURL){
 try{return new URL(pageURL).origin===new URL(candidateURL).origin?pageURL:undefined;}catch{return undefined;}
}
export function manifestIcons(value,base){
 if(!value||typeof value!=='object'||!Array.isArray(value.icons))return [];
 return value.icons.slice(0,64).filter((icon,index,all)=>icon&&typeof icon.src==='string'&&all.findIndex(item=>item?.src===icon.src)===index).map(icon=>({href:icon.src,base,sizes:String(icon.sizes||''),type:String(icon.type||'icon')}));
}

/**
 * @param {string} pageURL
 * @param {{onUpdate?:Function,isMiss?:(kind:string,url:string)=>boolean|Promise<boolean>,requestIcon?:Function,downloadIcon?:Function,parseIcons?:Function}} [options]
 */
export async function discover(pageURL,{onUpdate=()=>{},isMiss=async()=>false,requestIcon=request,downloadIcon=download,parseIcons=iconDeclarations}={}){
 const url=webURL(pageURL);
 if(!url)return {items:[],newMisses:[],unknown:false};
 const origin=new URL(url).origin,candidates=new Map(),found=new Map(),states=new Map(),newMisses=[],unknownSources=[],rejectedSources=[];let sequence=0;
 const sourceKey=(kind,value)=>kind+':'+value;
 const ranked=()=>[...found.values()].sort((a,b)=>b.quality-a.quality||b.priority-a.priority||a.sequence-b.sequence).slice(0,12).map(({quality,priority,sequence,...item})=>item);
 function add(kind,href,base,sizes='',type='icon',priority=2){
  const candidateURL=webURL(href,base);
  if(!candidateURL)return null;
  const nums=[...sizes.matchAll(/(\d+)x\d+/g)].map(match=>Number(match[1])),score=sizes==='any'?1024:Math.max(0,...nums);
  const old=candidates.get(sourceKey(kind,candidateURL));
  if(!old||priority>old.priority)candidates.set(sourceKey(kind,candidateURL),{kind,url:candidateURL,score,type,priority,sequence:sequence++});
  return candidates.get(sourceKey(kind,candidateURL));
 }
 async function load(candidate){
  if(!candidate)return;
  const key=sourceKey(candidate.kind,candidate.url);
  if(states.has(key))return;
  if(await Promise.resolve(isMiss(candidate.kind,candidate.url)).catch(()=>false)){states.set(key,ICON_STATE.MISS);return;}
  try{
   const item=await downloadIcon(candidate.url,{accept:IMAGE_ACCEPT,referrer:referrerFor(url,candidate.url)});
   states.set(key,ICON_STATE.HIT);
   if(item.vector||Math.min(item.width,item.height)>=16){
    found.set(key,{...item,type:candidate.type,quality:item.vector?1024:Math.min(512,item.width,item.height),priority:candidate.priority,sequence:candidate.sequence});
    onUpdate(ranked());
   }else rejectedSources.push({kind:candidate.kind,url:candidate.url,width:item.width,height:item.height,reason:'too-small'});
  }catch(error){
   const state=error?.iconState===ICON_STATE.MISS?ICON_STATE.MISS:ICON_STATE.UNKNOWN;
   states.set(key,state);
   if(state===ICON_STATE.MISS)newMisses.push({kind:candidate.kind,url:candidate.url});
   else unknownSources.push({kind:candidate.kind,url:candidate.url});
  }
 }

 const favicon=add('icon','/favicon.ico',origin,'','icon',1),pageFavicon=add('icon',new URL('favicon.ico',url).href,origin,'','icon',1),faviconTask=Promise.all([...new Set([favicon,pageFavicon].filter(Boolean))].map(load));
 for(const href of officialIconURLs(url))add('icon',href,origin,'512x512','Official',3);
 const metadataTask=(async()=>{
  const source={kind:'html',url},key=sourceKey(source.kind,source.url);
  if(await Promise.resolve(isMiss(source.kind,source.url)).catch(()=>false)){states.set(key,ICON_STATE.MISS);return;}
  const response=await requestIcon(url,{accept:HTML_ACCEPT,referrer:url});
  if(response.state!==ICON_STATE.HIT){
   states.set(key,response.state);
   if(response.state===ICON_STATE.MISS)newMisses.push(source);
   else unknownSources.push(source);
   return;
  }
  try{
   const text=await response.blob.text(),contentType=response.contentType||response.blob.type;
   if(!documentLike(contentType,text)||INTERSTITIAL.test(text.slice(0,4096))){states.set(key,ICON_STATE.UNKNOWN);unknownSources.push(source);return;}
   const metadata=parseIcons(text,response.url||url),links=metadata.links||[],manifests=metadata.manifests||[];
   for(const manifest of manifests.slice(0,2)){
    const manifestURL=webURL(manifest.href,metadata.base);if(!manifestURL)continue;
    const manifestSource={kind:'manifest',url:manifestURL};
    try{
     const manifestResponse=await requestIcon(manifestURL,{accept:'application/manifest+json,application/json;q=0.9,*/*;q=0.1',referrer:referrerFor(url,manifestURL)});
     if(manifestResponse.state!==ICON_STATE.HIT){if(manifestResponse.state===ICON_STATE.MISS)newMisses.push(manifestSource);else unknownSources.push(manifestSource);continue;}
     const value=JSON.parse(await manifestResponse.blob.text());
     for(const icon of manifestIcons(value,manifestResponse.url||manifestURL))add('icon',icon.href,icon.base,icon.sizes,icon.type,2);
    }catch{unknownSources.push(manifestSource);}
   }
   if(!links.length&&!manifests.length){states.set(key,ICON_STATE.MISS);newMisses.push(source);return;}
   states.set(key,ICON_STATE.HIT);
   for(const link of links)add('icon',link.href,metadata.base,link.sizes,link.rel.includes('apple-touch-icon')?'Apple Touch':'icon',2);
  }catch{states.set(key,ICON_STATE.UNKNOWN);unknownSources.push(source);}
 })();
 await Promise.all([faviconTask,metadataTask]);
 const declarations=[...candidates.values()].filter(candidate=>candidate.kind==='icon'&&candidate.url!==favicon?.url).sort((a,b)=>b.score-a.score||a.sequence-b.sequence).slice(0,12);
 await Promise.all(declarations.map(load));
 return {items:ranked(),newMisses,unknownSources,rejectedSources,unknown:unknownSources.length>0};
}
