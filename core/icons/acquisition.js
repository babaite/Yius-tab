import {ICON_ALGORITHM,retryDelay,siteRefreshDue,thirdPartyRefreshDue} from './policy.js';
import {ICON_STATE} from './transport.js';
import {createIconDiagnostic} from './diagnostics.js';

export function createIconAcquisition({records,cached,store,discover,download,appStoreMatches,thirdPartyURL,uiError,getSource,onRecord,onDiagnostic=()=>{},missCache,now=()=>Date.now()}){
 const jobs=new Map();
 const stateOf=error=>error?.iconState===ICON_STATE.MISS?ICON_STATE.MISS:ICON_STATE.UNKNOWN;
 const jobKey=(url,force,source)=>JSON.stringify([url,source,Boolean(force)]);

 async function getRecord(b,force=false,source=getSource(b)){
  const key=jobKey(b.url,force,source);
  if(jobs.has(key))return jobs.get(key);
  const work=(async()=>{
   let record=records.get(b.url)||await cached(b.url).catch(()=>null);
   if(record)records.set(b.url,record);
   const save=async patch=>{
    const next={items:[],time:0,...record,...records.get(b.url),...patch};
    try{record=await store(b.url,next)||{...next,preview:true};}catch(error){error.stage||='storage';onDiagnostic(createIconDiagnostic({stage:'storage',state:'unknown',source:b.url,error,now:now()}));throw error;}
    records.set(b.url,record);onRecord(b);
   };
   const knownMiss=async(kind,url)=>force?false:Boolean(await Promise.resolve(missCache?.isMiss(b.url,{kind,url})).catch(()=>false));
   const rememberMisses=async sources=>{if(missCache&&sources.length)await missCache.rememberMany(b.url,sources).catch(()=>{});};

   if(source==='app-store'){
    if(force||!record?.appStore?.blob||now()-(record.appStoreTime||0)>7*86400000||record?.appStoreRegions!==2){
     const matches=await appStoreMatches(b.url,b.title);
     if(!matches.length)throw uiError('noAppStoreIcon');
     const chosen=matches.find(item=>item.url===record?.appStore?.url)||matches[0],item=await download(chosen.url);
     await save({appStore:{...item,appName:chosen.name,type:'App Store'},appStoreTime:now(),appStoreMatches:matches,appStoreRegions:2});
    }
   }else if(source==='third-party'){
    const endpoint=await thirdPartyURL(b.url);
    if(thirdPartyRefreshDue(record,endpoint,force,now())){
     const missSource={kind:'third-party',url:endpoint};
     if(await knownMiss(missSource.kind,missSource.url))return record||{items:[],time:0};
     try{
      const item=await download(endpoint);if(!item.vector&&Math.min(item.width,item.height)<16)throw uiError('noThirdPartyIcon');item.type='third-party';
      await save({thirdParty:item,thirdPartyTime:now(),thirdPartyEndpoint:endpoint,thirdPartyFailures:0,thirdPartyRetryAfter:0,lastFailureState:null});
     }catch(error){
      if(stateOf(error)===ICON_STATE.MISS)await rememberMisses([missSource]);
      else {const failures=(record?.thirdPartyFailures||0)+1,retryAt=now()+retryDelay(failures);await save({thirdPartyFailures:failures,thirdPartyRetryAfter:retryAt,lastFailureState:'unknown',lastFailureAt:now,lastFailureSources:[missSource]}).catch(()=>{});onDiagnostic(createIconDiagnostic({stage:'third-party',source:endpoint,error,retryAt,attempt:failures,now:now()}));}
      throw error;
     }
    }
   }else if(source!=='upload'&&siteRefreshDue(record,force,now())){
    const discovered=await discover(b.url,{
     isMiss:(kind,url)=>knownMiss(kind,url),
     onUpdate:items=>{records.set(b.url,{...record,...records.get(b.url),items});onRecord(b);}
    });
    let items=discovered.items||[],unknown=Boolean(discovered.unknown),misses=[...(discovered.newMisses||[])],unknownSources=[...(discovered.unknownSources||[])],rejectedSources=[...(discovered.rejectedSources||[])];
    if(!items.length){
     let endpoint;
     try{endpoint=await thirdPartyURL(b.url);}catch{unknown=true;}
     if(endpoint){
      const missSource={kind:'third-party',url:endpoint};
      if(!await knownMiss(missSource.kind,missSource.url)){
       try{
        const item=await download(endpoint);if(!item.vector&&Math.min(item.width,item.height)<16)throw uiError('noThirdPartyIcon');item.type='third-party';items=[item];
       }catch(error){
        if(stateOf(error)===ICON_STATE.MISS)misses.push(missSource);else{unknown=true;unknownSources.push(missSource);}
       }
      }
     }
    }
    if(items.length)await save({items,time:now(),algorithm:ICON_ALGORITHM,unknownSources,rejectedSources,siteFailures:0,siteRetryAfter:0,lastFailureState:null,lastFailureAt:null,lastFailureSources:[]});
    else if(!unknown)await rememberMisses(misses);
    else {const failures=(record?.siteFailures||0)+1,retryAt=now()+retryDelay(failures);await save({siteFailures:failures,siteRetryAfter:retryAt,lastFailureState:'unknown',lastFailureAt:now,lastFailureSources:unknownSources});onDiagnostic(createIconDiagnostic({stage:'discover',state:'unknown',source:b.url,error:new Error(unknownSources.map(source=>source.kind).join(',')||'unknown'),retryAt,attempt:failures,now:now()}));}
   }
   return record||{items:[],time:0};
  })();
  jobs.set(key,work);
  try{return await work;}finally{if(jobs.get(key)===work)jobs.delete(key);}
 }
 async function whenIdle(url){await Promise.allSettled([...jobs].filter(([key])=>JSON.parse(key)[0]===url).map(([,work])=>work));}
 return {getRecord,whenIdle,retryAll(){},dispose(){}};
}
