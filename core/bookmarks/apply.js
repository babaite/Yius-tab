import {failure} from '../errors.js';
import {clone} from '../errors.js';
import {equal,findFolder,webURL} from '../../sync/model.js';
import {isFolderMarker,ensureManagedFolder} from '../../sync/folder.js';
export function createSnapshotApplier({api,writeRecords,now,blobs,getGeneration,setApplying,expectMutation=()=>{}}){
 async function apply(data,local,meta,runGeneration,runId){
  if(getGeneration()!==runGeneration)throw failure('syncLocalChanged');
  const saved=await api.storage.local.get(['prefs','order','settings','managedFolderId']);const currentSites=(findFolder(await api.bookmarks.getTree(),saved.managedFolderId)?.children||[]).filter(b=>webURL(b.url)&&!isFolderMarker(b));
  if(!equal(currentSites.map(({id,title,url})=>({id,title,url})),local.sites.map(({id,title,url})=>({id,title,url}))))throw failure('syncLocalChanged');
  if(!equal(saved.order||[],local.rawOrder)||!equal(saved.prefs||{},local.rawPrefs))throw failure('syncLocalChanged');

  setApplying(true);
  let journal={format:'yius-tab-apply-journal',schema:1,run_id:runId,status:'applying',started_at:now(),updated_at:now(),mapping:{...local.mapping},planned_sites:Object.entries(data.sites).map(([id,site])=>({id,title:site.title,url:site.url})),planned_records:Object.keys(data.records),completed:[]};
  const saveJournal=()=>api.storage.local.set({syncApplyJournal:{...journal,updated_at:now()}});
  try{
   await saveJournal();
   const folder=local.folder||await ensureManagedFolder(api);
   const idMap={},reverse=new Map();for(const [id,uuid]of Object.entries(local.mapping).sort(([a],[b])=>Number(!!meta.idMap?.[b])-Number(!!meta.idMap?.[a])))if(!reverse.has(uuid))reverse.set(uuid,id);
   for(const [uuid,site]of Object.entries(data.sites)){
    let id=reverse.get(uuid);
    if(!id){const added=await api.bookmarks.create({parentId:folder.id,title:site.title,url:site.url});id=added.id;expectMutation(id);journal.mapping[id]=uuid;}
    else {const old=local.sites.find(s=>s.id===id),live=(await api.bookmarks.get?.(id))?.[0];if(live&&(live.title!==old.title||live.url!==old.url))throw failure('syncLocalChanged');if(old.title!==site.title||old.url!==site.url){expectMutation(id);await api.bookmarks.update(id,{title:site.title,url:site.url});}}
    idMap[id]=uuid;await saveJournal();
   }
   journal.completed.push('bookmarks');await saveJournal();
   for(const site of local.sites)if((!data.sites[local.mapping[site.id]]&&meta.base?.sites[local.mapping[site.id]])||(data.sites[local.mapping[site.id]]&&!idMap[site.id])){
    const live=(await api.bookmarks.get?.(site.id))?.[0];if(live&&(live.title!==site.title||live.url!==site.url))throw failure('syncLocalChanged');
    expectMutation(site.id);await api.bookmarks.remove(site.id);delete journal.mapping[site.id];await saveJournal();
   }
   const entries=[];for(const [url,record]of Object.entries(data.records)){

    if(!local.cacheMissing&&equal(local.data.records[url],record))continue;
    const value={items:[],time:record.time,algorithm:record.algorithm||0,siteFailures:0,siteRetryAfter:0};
    const decode=item=>{if(item.glyph)return {...item};const {asset,bytes,mime,...rest}=item,blob=blobs.get(asset);if(!blob)throw failure('syncAsset','missing-blob:'+asset);return {...rest,blob};};value.items=record.items.map(decode);
    for(const slot of ['upload','thirdParty','appStore'])if(record[slot])value[slot]=decode(record[slot]);
    if(value.appStore)value.appStoreTime=now();
    if(value.thirdParty){value.thirdPartyTime=now();value.thirdPartyEndpoint=value.thirdParty.url;value.thirdPartyRetryAfter=0;}
    entries.push({key:url,value});
   }if(entries.length)await writeRecords(entries);
   journal.completed.push('records');await saveJournal();
   const fresh=await api.storage.local.get(['prefs','order','settings']);const prefs={...fresh.prefs},uuidToID=new Map(Object.entries(idMap).map(([id,uuid])=>[uuid,id]));
   for(const [id,uuid]of Object.entries(idMap)){
    const preference=data.sites[uuid].preference;
    if(preference.customized===true)prefs[id]=clone(preference);
    else delete prefs[id];
   }
   const order=[...data.order,...Object.keys(data.sites).filter(id=>!data.order.includes(id))].map(uuid=>uuidToID.get(uuid));
   if(!equal(fresh.order||[],local.rawOrder)||!equal(fresh.prefs||{},local.rawPrefs))throw failure('syncLocalChanged');
   const expected=new Map(Object.entries(idMap).map(([id,uuid])=>[id,data.sites[uuid]]));
   const beforeCommit=(findFolder(await api.bookmarks.getTree(),folder.id)?.children||[]).filter(b=>webURL(b.url)&&!isFolderMarker(b));
   if(beforeCommit.length!==expected.size||beforeCommit.some(site=>{const target=expected.get(site.id);return !target||target.title!==site.title||target.url!==site.url;}))throw failure('syncLocalChanged');
   const changed=local.cacheMissing||local.sites.length!==Object.keys(data.sites).length||!equal(local.data,data);
   await api.storage.local.set({managedFolderId:folder?.id,managedFolderLost:false,prefs,order,settings:{...fresh.settings,iconTemplate:data.iconTemplate},syncApplyRevision:runId,...(changed?{syncRevision:now()}:{} )});
   journal.completed.push('local-state');await saveJournal();
   const afterStorage=await api.storage.local.get(['prefs','order','settings']),afterSites=(findFolder(await api.bookmarks.getTree(),folder.id)?.children||[]).filter(b=>webURL(b.url)&&!isFolderMarker(b));
   const localChangedDuringApply=!equal(afterStorage.prefs||{},prefs)||!equal(afterStorage.order||[],order)||afterSites.length!==expected.size||afterSites.some(site=>{const target=expected.get(site.id);return !target||target.title!==site.title||target.url!==site.url;});
   if(api.storage.local.remove)await api.storage.local.remove('syncApplyJournal');else await api.storage.local.set({syncApplyJournal:null});
   return {idMap,localChangedDuringApply};
  }catch(error){
   journal={...journal,status:'failed',error_stage:journal.completed.at(-1)||'bookmarks',error:error.code||error.message||'applyFailed'};
   await saveJournal().catch(()=>{});
   if(error.message==='syncLocalChanged')throw error;
   const wrapped=failure('syncIncompleteApply',error.code||error.message||'apply');wrapped.stage='apply';throw wrapped;
  }finally{setApplying(false);}
 }
 return {apply};
}
