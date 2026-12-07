import {webURL,request,ICON_STATE} from './transport.js';
import {download} from './codec.js';
import {iconDeclarations} from './metadata.js';

export async function discover(pageURL,{onUpdate=()=>{},isMiss=async()=>false}={}){
 const url=webURL(pageURL);
 if(!url)return {items:[],newMisses:[],unknown:false};
 const origin=new URL(url).origin,candidates=new Map(),found=new Map(),states=new Map(),newMisses=[],unknownSources=[];let sequence=0;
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
  if(await isMiss(candidate.kind,candidate.url).catch(()=>false)){states.set(key,ICON_STATE.MISS);return;}
  try{
   const item=await download(candidate.url);
   states.set(key,ICON_STATE.HIT);
   if(item.vector||Math.min(item.width,item.height)>=16){
    found.set(key,{...item,type:candidate.type,quality:item.vector?1024:Math.min(512,item.width,item.height),priority:candidate.priority,sequence:candidate.sequence});
    onUpdate(ranked());
   }
  }catch(error){
   const state=error?.iconState===ICON_STATE.MISS?ICON_STATE.MISS:ICON_STATE.UNKNOWN;
   states.set(key,state);
   if(state===ICON_STATE.MISS)newMisses.push({kind:candidate.kind,url:candidate.url});
   else unknownSources.push({kind:candidate.kind,url:candidate.url});
  }
 }

 const favicon=add('icon','/favicon.ico',origin,'','icon',1);
 const faviconTask=load(favicon);
 const metadataTask=(async()=>{
  const source={kind:'html',url},key=sourceKey(source.kind,source.url);
  if(await isMiss(source.kind,source.url).catch(()=>false)){states.set(key,ICON_STATE.MISS);return;}
  const response=await request(url);
  if(response.state!==ICON_STATE.HIT){
   states.set(key,response.state);
   if(response.state===ICON_STATE.MISS)newMisses.push(source);
   else unknownSources.push(source);
   return;
  }
  try{
   const metadata=iconDeclarations(await response.blob.text(),response.url||url),links=metadata.links.filter(link=>link.rel.some(rel=>['icon','apple-touch-icon','apple-touch-icon-precomposed'].includes(rel)));
   if(!links.length){states.set(key,ICON_STATE.MISS);newMisses.push(source);return;}
   states.set(key,ICON_STATE.HIT);
   for(const link of links)add('icon',link.href,metadata.base,link.sizes,link.rel.includes('apple-touch-icon')?'Apple Touch':'icon',2);
  }catch{states.set(key,ICON_STATE.UNKNOWN);unknownSources.push(source);}
 })();
 await Promise.all([faviconTask,metadataTask]);
 const declarations=[...candidates.values()].filter(candidate=>candidate.kind==='icon'&&candidate.url!==favicon?.url).sort((a,b)=>b.score-a.score||a.sequence-b.sequence).slice(0,12);
 await Promise.all(declarations.map(load));
 return {items:ranked(),newMisses,unknownSources,unknown:unknownSources.length>0};
}
