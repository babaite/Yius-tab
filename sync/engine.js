import {dbReadRecords,dbWriteRecords} from '../newtab/js/icon-db.js';
import {cloudFileURL} from '../core/config/settings.js';
import {hashBlob,references} from './model.js';
import {failure,clone} from '../core/errors.js';
import {diskCache} from '../core/storage/asset-cache.js';
import {configKey,checkConfig} from '../core/net/cloud-config.js';
import {createCredentialVault} from '../core/net/credential-vault.js';
import {createWebDAV} from '../core/net/webdav.js';
import {createAssetService} from '../core/sync/assets.js';
import {createRemoteStore} from '../core/sync/remote.js';
import {createBookmarkSnapshot} from '../core/bookmarks/snapshot.js';
import {createSnapshotApplier} from '../core/bookmarks/apply.js';
import {
 appendChanges,
 buildPendingChanges,
 collectEntityReferences,
 cursorProof,
 DELETE_LIMIT_MIN,
 deleteApprovalId,
 deleteGuardInfo,
 newULID,
 projectEntities,
 reconcileChanges,
 remoteLogResetDiagnostic,
 snapshotToEntities,
 validateChangeLog
} from '../core/sync/change-log.js';

export function createSyncEngine({
 api=chrome,
 fetcher=(...args)=>fetch(...args),
 readRecords=dbReadRecords,
 writeRecords=entries=>dbWriteRecords(entries,false),
 cache=diskCache,
 now=()=>Date.now(),
 isOnline=()=>globalThis.navigator?.onLine!==false,
 credentialStore=null,
 sleep,
 random
}={}){
 let running=null,applying=false,pendingDuringApply=false,generation=0,rerun=false,pendingOptions=null;
 const credentials=credentialStore||createCredentialVault({storage:api.storage.local,indexedDB:globalThis.indexedDB});
 const expectedApplyIds=new Set();
 const blobs=new Map(),recentUploads=new Map();
 let recentEndpoint,requestCount=0,published=false,operations=[];

 let statusQueue=Promise.resolve();
 async function status(state,extra={}){
  statusQueue=statusQueue.catch(()=>{}).then(async()=>{const saved=await api.storage.local.get('syncStatus');await api.storage.local.set({syncStatus:{...saved.syncStatus,state,...extra}});});
  return statusQueue;
 }
 function dirty(){if(applying){pendingDuringApply=true;return false;}generation++;if(running)rerun=true;return true;}

 const transport=createWebDAV({api,fetcher,isOnline,onRequest:()=>requestCount++,onResponse:operation=>operations.push(operation),sleep,random});
 const {request,bytes,readTag,headTag,probe,listDirectory}=transport;
 const {itemRef,acquireAssets,collectGarbage}=createAssetService({api,request,bytes,cache,now,blobs,recentUploads});
 const {capture}=createBookmarkSnapshot({api,readRecords,itemRef});
 const {apply}=createSnapshotApplier({api,writeRecords,now,blobs,getGeneration:()=>generation,setApplying:value=>{applying=value;},expectMutation:id=>{if(id)expectedApplyIds.add(id);}});
 const remote=createRemoteStore({request,bytes,readTag,listDirectory,now});
 const {emptyLog,readLog,writeLog,writeConflict,listConflictFiles,deleteConflicts,pruneConflicts,testConnection}=remote;

 async function configFrom(saved){
  const config={...saved.settings?.cloud};
  let secret=await credentials.load();
  if(!secret.username&&!secret.password&&(config.username||config.password)){
   secret={username:config.username||'',password:config.password||''};
   await credentials.save(secret);
   config.credentialRevision=(Number(config.credentialRevision)||0)+1;
   delete config.username;delete config.password;
   const settings={...saved.settings,cloud:config};
   await api.storage.local.set({settings});
  }
  if(config.url)config.url=cloudFileURL(config.url);
  return {...config,...secret};
 }
 async function deviceId(){
  const saved=await api.storage.local.get('syncDeviceId');
  if(saved.syncDeviceId)return saved.syncDeviceId;
  const id=newULID(now());await api.storage.local.set({syncDeviceId:id});return id;
 }
 function newMeta(endpoint,key,id){
  return {
   endpoint,
   configKey:key,
   deviceId:id,
   idMap:{},
   iconIds:{},
   entityIds:{},
   entities:{},
   pendingChanges:[],
   remoteCursor:0,
   last_remote_etag:null,
   logId:null,
   dirty:true,
   failures:0
  };
 }
 function siteCount(entities){return Object.values(entities||{}).filter(entity=>entity.operation==='upsert'&&entity.payload?.kind==='site').length;}
 function resetFailure(diagnostic,remoteEtag){
  return Object.assign(failure('syncRemoteReset',diagnostic.reason),{
   resetDiagnostics:{...diagnostic,remoteEtag:remoteEtag||null,observedAt:now()}
  });
 }
 function clearErrorState(meta){
  const next={...meta};
  for(const key of ['lastError','lastErrorCode','lastErrorStage','lastErrorAt','lastResetDiagnostics','dirtySince'])delete next[key];
  return next;
 }
 function mergeEntityReferences(meta,entities,documents){
  const refs=collectEntityReferences(entities);
  return {
   ...meta,
   iconIds:{...meta.iconIds,...refs.iconIds},
   entityIds:{...meta.entityIds,...refs.entityIds,settings:documents?.settings||refs.entityIds.settings||meta.entityIds?.settings,order:documents?.order||refs.entityIds.order||meta.entityIds?.order}
  };
 }
 async function persistConflicts(meta,conflicts,remoteEntities,config,id){
  const saved=[];
  for(const conflict of conflicts){
   const remotePath=await writeConflict(config,{
    entity_id:conflict.entity_id,
    base_hash:conflict.base_hash,
    local:{
     device_id:id,
     change:conflict.local,
     entity:meta.entities[conflict.entity_id]||null
    },
    remote:{
     head:conflict.remote_head,
     changes:conflict.remote,
     entity:remoteEntities[conflict.entity_id]||null
    }
   },id);
   saved.push({entity_id:conflict.entity_id,remotePath,baseHash:conflict.base_hash,remoteHead:conflict.remote_head,detectedAt:now(),local:conflict.local,remote:conflict.remote});
  }
  return saved;
 }
 async function execute(options={}){
  const saved=await api.storage.local.get(['settings','syncState','syncStatus','syncApplyJournal']);
  const config=await configFrom(saved);
  if(!config.enabled){await status('disabled',{conflictCount:0,autoResolved:0,pendingDeletes:0});return;}
  checkConfig(config);
  const autoResolution=config.autoResolveConflicts===true?'remote-save':undefined;
  const id=await deviceId();
  const key=await hashBlob(new Blob([configKey(config)]));
  let meta=saved.syncState?.endpoint===config.url?clone(saved.syncState):newMeta(config.url,key,id);
  meta.deviceId=id;
  if(meta.configKey!==key){meta=newMeta(config.url,key,id);}
  if(saved.syncApplyJournal?.mapping)meta={...meta,idMap:{...meta.idMap,...saved.syncApplyJournal.mapping},dirty:true};
  const resetPaused=saved.syncStatus?.errorKey==='syncRemoteReset';
  const recoverableTruncation=resetPaused&&saved.syncState?.lastResetDiagnostics?.reason==='reset-cursor-overrun';
  const autoResume=(autoResolution&&saved.syncStatus?.state==='conflict')||(!autoResolution&&saved.syncStatus?.state==='restore')||resetPaused;
  if(saved.syncStatus?.paused&&!recoverableTruncation&&!options.force&&!options.resolution&&!autoResume&&!options.deleteApproval)return;
  if(!options.force&&saved.syncStatus?.retryAt>now())return;

  if(recentEndpoint!==configKey(config)){recentUploads.clear();recentEndpoint=configKey(config);}
  await api.storage.local.set({syncState:meta});
  await status('checking',{errorKey:null,errorCode:null,lastChecked:now()});

  for(let cycle=0;cycle<4;cycle++){
   try{
    if(!generation&&!meta.dirty&&!(meta.pendingChanges||[]).length){
     const remoteTag=await headTag(config);
     if(meta.last_remote_etag&&remoteTag===meta.last_remote_etag){
      await api.storage.local.set({syncState:clearErrorState(meta)});
      await status('synced',{lastChecked:now(),errorKey:null,errorCode:null,retryAt:null,paused:false});
      return;
     }
    }
    await status('syncing',{errorKey:null,errorCode:null,paused:false});

    let pulled,cachedRemote=false;
    try{
     if((generation||meta.dirty)&&meta.last_remote_etag&&meta.log&&meta.entities&&meta.base){
      const remoteTag=await headTag(config);
      cachedRemote=Boolean(remoteTag&&remoteTag===meta.last_remote_etag);
      pulled=cachedRemote?{log:meta.log,etag:remoteTag,missing:false}:await readLog(config);
     }else pulled=await readLog(config);
    }catch(error){error.stage||='remote-read';throw error;}
    if(pulled.missing&&(meta.logId||siteCount(meta.entities)))throw failure('syncRemoteMissing');
    await probe(config,meta,configKey(config));
    let log=pulled.log||meta.log||emptyLog();
    if(meta.remoteCursor&&!meta.cursor_prefix_hash)meta={...meta,remoteCursor:0};
    validateChangeLog(log);
    const reset=cachedRemote?null:await remoteLogResetDiagnostic(log,meta);
    let truncated=false,deferredReset=null;
    if(reset){
     if(reset.reason==='reset-cursor-overrun'&&log.log_id===meta.logId){
      truncated=true;
      const proof=await cursorProof(log,log.changes.length);
      meta={...meta,remoteCursor:log.changes.length,cursor_prefix_hash:proof.prefix_hash,last_applied_change_hash:proof.last_change_hash,lastTruncationRecovery:{...reset,recoveredAt:now()}};
      await api.storage.local.set({syncState:meta});
     }else if(options.recovery&&options.resolution){
      meta={
       ...meta,
       entities:{},
       base:null,
       pendingChanges:[],
       remoteCursor:0,
       cursor_prefix_hash:null,
       last_applied_change_hash:null,
       lastResetDiagnostics:{...reset,resolvedBy:options.resolution,resolvedAt:now()},
       lastTruncationRecovery:null,
       logId:log.log_id,
       conflicts:null,
       dirty:true
      };
      cachedRemote=false;
      if(options.resolution==='local')log=emptyLog();
      await api.storage.local.set({syncState:meta});
     }else deferredReset=reset;
    }
    let remoteEntities,remoteData;
    if(cachedRemote){
     remoteEntities=meta.entities;remoteData=meta.base;
    }else{
     try{
      remoteEntities=await appendChanges({},log.changes);
      meta=mergeEntityReferences(meta,remoteEntities,log.documents);
      remoteData=projectEntities(remoteEntities);
     }catch(error){error.stage||='remote-project';throw error;}
    }
    if(!meta.base&&siteCount(remoteEntities))meta.base=clone(remoteData);
    let local;
    try{local=await capture(meta,remoteData);}catch(error){error.stage||='local-capture';throw error;}
    const commitGeneration=generation;
    if(local.folderLost&&siteCount(meta.entities))throw failure('syncEmptyGuard');

    let current;
    try{current=await snapshotToEntities(local.data,meta,now());}catch(error){error.stage||='entity-build';throw error;}
    meta={...meta,idMap:local.mapping,iconIds:current.iconIds,entityIds:current.entityIds};
    if(!log.changes.length)log={...log,documents:{settings:current.entityIds.settings,order:current.entityIds.order}};
    const baseEntities=truncated?remoteEntities:meta.entities||{};
    let pending;
    try{pending=options.recovery?[]:await buildPendingChanges({
      currentEntities:current.entities,
      baseEntities,
      previousChanges:meta.pendingChanges||[],
      device_id:id,
      now:now()
     });}catch(error){error.stage||='pending-build';throw error;}
    meta={...meta,pendingChanges:pending,dirty:Boolean(pending.length)};
    if(deferredReset){
     const remoteCount=Array.isArray(log.changes)?log.changes.length:0;
     const oldSites=Object.values(meta.entities||{}).filter(entity=>entity?.operation==='upsert'&&entity.payload?.kind==='site');
     let lost=0;
     for(const entity of oldSites){const next=remoteEntities[entity.entity_id];if(!next||next.operation!=='upsert')lost++;}
     const adoptable=deferredReset.reason==='reset-prefix-mismatch'&&!pending.length&&remoteCount>=Number(meta.remoteCursor||0)&&remoteCount>0&&lost<=Math.max(DELETE_LIMIT_MIN,Math.ceil(oldSites.length*.05));
     if(!adoptable)throw resetFailure(deferredReset,pulled.etag);
     const proof=await cursorProof(log,log.changes.length);
     meta={...meta,remoteCursor:log.changes.length,cursor_prefix_hash:proof.prefix_hash,last_applied_change_hash:proof.last_change_hash,lastResetDiagnostics:{...deferredReset,resolvedBy:'auto-remote',resolvedAt:now()},lastAutoRecovery:{reason:deferredReset.reason,at:now(),changes:log.changes.length}};
     await api.storage.local.set({syncState:meta});
    }
    let reconciled;
    try{reconciled=await reconcileChanges({
      log,
      baseEntities,
      localChanges:pending,
      remoteCursor:meta.remoteCursor||0,
      resolution:options.resolution??autoResolution,
      now:now()
     });}catch(error){error.stage||='reconcile';throw error;}

    if(cachedRemote&&(reconciled.outgoing.length||reconciled.conflicts.length||reconciled.discarded.length)){
     meta={...meta,last_remote_etag:null};
     await api.storage.local.set({syncState:meta});
     continue;
    }

    if(reconciled.conflicts.length){
     const existing=await listConflictFiles(config).catch(()=>[]);
     const conflicts=await persistConflicts(meta,reconciled.conflicts,reconciled.remoteEntities,config,id);
     const keep=new Set(conflicts.map(entry=>entry.remotePath));
     await deleteConflicts(config,existing.filter(href=>!keep.has(href))).catch(error=>{meta.lastConflictPruneError=error.message||'conflictPruneFailed';});
     meta={...meta,conflicts,pendingChanges:pending,dirty:true};
     await api.storage.local.set({syncState:meta,syncConflicts:conflicts});
     await status('conflict',{conflictCount:conflicts.length,paused:true,errorKey:null,noticeId:null,lastChecked:now()});
     return;
    }

    if(reconciled.discarded.length){
     const existing=await listConflictFiles(config).catch(()=>[]);
     const copies=await persistConflicts(meta,reconciled.discarded,reconciled.remoteEntities,config,id);
     const keep=new Set(copies.map(entry=>entry.remotePath));
     await deleteConflicts(config,existing.filter(href=>!keep.has(href))).catch(error=>{meta.lastConflictPruneError=error.message||'conflictPruneFailed';});
     meta={...meta,conflicts:null,autoResolved:copies.length,pendingChanges:pending,dirty:true};
     await api.storage.local.set({syncState:meta,syncConflicts:[]});
     await status('restore',{autoResolved:copies.length,paused:true,errorKey:null,noticeId:null,lastChecked:now()});
     return;
    }

    const deleteChanges=reconciled.outgoing;
    const guard=deleteGuardInfo(deleteChanges,{...reconciled.remoteEntities,...current.entities});
    if(guard.required){
     const approvalId=await deleteApprovalId(deleteChanges);
     if(meta.deleteApproval!==approvalId&&options.deleteApproval!==approvalId){
      meta={...meta,deleteGuard:{id:approvalId,count:guard.count,total:guard.total,limit:guard.limit},dirty:true};
      await api.storage.local.set({syncState:meta});
      await status('deleteGuard',{pendingDeletes:guard.count,deleteLimit:guard.limit,paused:true,errorKey:null,noticeId:null,lastChecked:now()});
      return;
     }
     meta={...meta,deleteGuard:null,deleteApproval:null};
    }

    const nextLog={...log,changes:[...log.changes,...reconciled.outgoing]};
    const resultEntities=await appendChanges(reconciled.remoteEntities,reconciled.outgoing);
    const data=projectEntities(resultEntities);
    await status('syncing',{conflictCount:0,paused:false,errorKey:null});
    const known=new Set(references(remoteData));
    meta={...meta,pendingAssets:{hashes:[...references(data)],startedAt:now(),status:'syncing'}};
    await api.storage.local.set({syncState:meta});
    try{await acquireAssets(config,data,known,meta,{downloadKnown:local.cacheMissing});}catch(error){error.stage||='asset-sync';throw error;}
    if(generation!==commitGeneration)throw failure('syncLocalChanged');

    let nextTag=pulled.etag,requiresRecheck=false;
    if(reconciled.outgoing.length||pulled.missing||!pulled.log){
     let writtenTag;
     try{writtenTag=await writeLog(config,nextLog,pulled.etag);}catch(error){error.stage||='log-write';throw error;}
     requiresRecheck=!writtenTag;
     nextTag=writtenTag||null;
     published=true;
    }
    const finalProof=await cursorProof(nextLog,nextLog.changes.length);
    if(requiresRecheck){
     try{
      const verified=await readLog(config),proof=verified.log?await cursorProof(verified.log,verified.log.changes.length):null;
      if(proof&&verified.etag&&verified.log.log_id===nextLog.log_id&&verified.log.changes.length===nextLog.changes.length&&proof.prefix_hash===finalProof.prefix_hash&&proof.last_change_hash===finalProof.last_change_hash){
       nextTag=verified.etag;requiresRecheck=false;
      }else{
       throw failure('syncRace','write-verify-mismatch');
      }
     }catch(error){if(error?.message==='syncRace')throw error;}
    }
    const runId=newULID(now());
    const applied=await apply(data,local,meta,commitGeneration,runId);
    const idMap=applied.idMap,pendingLocal=pendingDuringApply||applied.localChangedDuringApply;
    pendingDuringApply=false;
    try{await collectGarbage(config,meta,new Set([...references(data)]));meta.lastGcError=null;}catch(error){meta.lastGcError=error.message||'gcFailed';}
    const hadConflictCopies=Number(meta.autoResolved||0)>0||(Array.isArray(meta.conflicts)&&meta.conflicts.length>0)||saved.syncStatus?.state==='restore';
    if(hadConflictCopies){
     try{await pruneConflicts(config);}catch(error){meta.lastConflictPruneError=error.message||'conflictPruneFailed';}
    }
    meta={
     ...clearErrorState(meta),
     base:clone(data),
     idMap,
     entities:resultEntities,
     pendingChanges:[],
     remoteCursor:nextLog.changes.length,
     last_remote_etag:nextTag,
     logId:nextLog.log_id,
     dirty:requiresRecheck||pendingLocal,
     failures:0,
     deleteGuard:null,
     deleteApproval:null,
     conflicts:null,
     autoResolved:0,
     pendingAssets:null,
     log:nextLog
    };
    meta.cursor_prefix_hash=finalProof.prefix_hash;meta.last_applied_change_hash=finalProof.last_change_hash;
    delete meta.remote;delete meta.etag;
    await api.storage.local.set({syncState:meta,syncConflicts:[]});
    if(pendingLocal)await status('pending',{lastChecked:now(),retryAt:now()+1000,paused:false,conflictCount:0,autoResolved:0,pendingDeletes:0,errorKey:'syncLocalChanged',noticeId:null});
    else if(requiresRecheck)await status('pending',{lastChecked:now(),retryAt:now()+250,paused:false,conflictCount:0,autoResolved:0,pendingDeletes:0,errorKey:null,noticeId:null});
    else await status('synced',{lastSynced:now(),lastChecked:now(),retryAt:null,paused:false,conflictCount:0,autoResolved:0,pendingDeletes:0,errorKey:null,noticeId:null});
    return;
   }catch(error){
    if(error.message==='syncRace'&&cycle<3){meta.last_remote_etag=null;continue;}
    throw error;
   }
  }
  throw failure('syncRace');
 }

 function mergeOptions(current={},next={}){return {...current,...next,force:Boolean(current.force||next.force),recovery:Boolean(current.recovery||next.recovery),resolution:next.resolution??current.resolution,deleteApproval:next.deleteApproval??current.deleteApproval};}
 async function run(options={}){
  if(running){pendingOptions=mergeOptions(pendingOptions||{},options);return running;}
  let changeAttempt=false,queuedAt;const started=performance.now();requestCount=0;published=false;operations=[];pendingDuringApply=false;expectedApplyIds.clear();
  running=(async()=>{
   try{
    const initial=await api.storage.local.get('syncState');
    changeAttempt=!!(initial.syncState?.dirty||initial.syncState?.pendingChanges?.length);
    queuedAt=initial.syncState?.dirtySince;
    await execute(options);
   }catch(error){
    const saved=await api.storage.local.get(['syncState','settings']);
    if(!saved.settings?.cloud?.enabled){await status('disabled',{conflictCount:0,autoResolved:0});return;}
    const config=await configFrom(saved),meta=saved.syncState||newMeta(config.url,'',await deviceId());
    meta.dirty=true;meta.failures=(meta.failures||0)+1;
    meta.lastError=error.message||'syncFailed';meta.lastErrorCode=error.code||null;meta.lastErrorStage=error.stage||(error.message==='syncIncompleteApply'?'apply':null);meta.lastErrorAt=now();
    if(error.message==='syncRemoteReset')meta.lastResetDiagnostics=error.resetDiagnostics||{reason:error.code||'unknown',observedAt:now()};
    await api.storage.local.set({syncState:meta});
    const known=['syncEmptyGuard','syncNoRecovery','syncLocalChanged','syncOffline','syncNetworkFailure','syncUnsupported','syncAuth','invalidCloudURL','syncRemember','syncInvalidData','syncFormat','syncFolder','syncTooLarge','syncAsset','syncBusy','syncRace','syncHTTP','syncRemoteMissing','syncIncompleteListing','syncRemoteReset','syncIncompleteApply'];
    const key=known.includes(error.message)?error.message:'syncFailed';
    const paused=['syncEmptyGuard','syncNoRecovery','syncUnsupported','syncAuth','invalidCloudURL','syncRemember','syncFormat','syncFolder','syncRemoteMissing','syncIncompleteListing','syncRemoteReset'].includes(key);
    await status(key==='syncLocalChanged'?'pending':key==='syncOffline'?'offline':'error',{
     errorKey:key,
     errorCode:error.code||null,
     noticeId:null,
     paused,
     retryAt:now()+(key==='syncLocalChanged'?1000:Math.min(30,2**Math.min(meta.failures-1,5))*60000)
    });
   }finally{
    if(requestCount){
     const saved=await api.storage.local.get(['syncMetrics','syncStatus']);
     const previous=saved.syncMetrics||{},metric={durationMs:Math.round(performance.now()-started),totalDurationMs:queuedAt?Math.max(0,now()-queuedAt):null,requests:requestCount,completedAt:now(),state:saved.syncStatus?.state,operations};
     await api.storage.local.set({syncMetrics:{lastCommit:published&&metric.state==='synced'?metric:previous.lastCommit||null,lastChangeAttempt:changeAttempt||published?metric:previous.lastChangeAttempt||null,lastCheck:!published?metric:previous.lastCheck||null}});
    }
    running=null;blobs.clear();expectedApplyIds.clear();
   }
  })();
  const work=running;await work;
  if(!pendingOptions&&!rerun)generation=0;
  if(pendingOptions){const next=pendingOptions;pendingOptions=null;return run(next);}
  if(rerun){rerun=false;const saved=await api.storage.local.get('syncState');await api.storage.local.set({syncState:{...saved.syncState,dirty:true}});}
  return work;
 }

 async function connectionTest(){
  const saved=await api.storage.local.get('settings'),config=await configFrom(saved);
  checkConfig(config);
  const result=await testConnection(config);
  const current=await api.storage.local.get('syncStatus');
  await status(current.syncStatus?.state||'disabled',{lastChecked:now(),connectionTest:result});
  return result;
 }
 return {run,dirty,isApplying:()=>applying,isExpectedApplyMutation:id=>expectedApplyIds.has(id),connectionTest};
}
