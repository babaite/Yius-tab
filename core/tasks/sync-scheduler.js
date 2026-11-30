import {ensureManagedFolder} from '../../sync/folder.js';
export const SYNC_DEBOUNCE_MS=600;
export const SYNC_RECHECK_DELAY_MS=250;
export function createSyncScheduler({engine,api}){
 let timer,executing=null,pendingOptions=null,pendingQueue=false,lastQueueAt=0;
 function mergeOptions(current={},next={}){
  return {...current,...next,force:Boolean(current.force||next.force),recovery:Boolean(current.recovery||next.recovery),resolution:next.resolution??current.resolution,deleteApproval:next.deleteApproval??current.deleteApproval};
 }
 async function scheduleRetry(){
  const saved=await api.storage.local.get(['syncState','syncStatus','settings']);
  if(saved.settings?.cloud?.enabled&&saved.syncState?.dirty&&!saved.syncStatus?.paused){
   const retry=saved.syncStatus?.retryAt||0;
   if(saved.syncStatus?.state==='pending'){
    const wait=retry?Math.max(100,retry-Date.now()):SYNC_RECHECK_DELAY_MS;
    timer=setTimeout(()=>execute(),wait);
    await api.alarms.create('yiu-sync-work',{when:Date.now()+Math.max(1000,wait)});
   }else await api.alarms.create('yiu-sync-work',{when:Math.max(Date.now()+30000,retry)});
  }
 }
 async function execute(options={}){
  if(executing){pendingOptions=mergeOptions(pendingOptions||{},options);return executing;}
  clearTimeout(timer);timer=null;await api.alarms.clear('yiu-sync-work');
  executing=(async()=>{
   let current=options;
   while(true){
    pendingOptions=null;pendingQueue=false;
    await engine.run(current);
    if(pendingOptions){current=pendingOptions;pendingOptions=null;continue;}
    if(!pendingQueue)break;
    while(Date.now()-lastQueueAt<SYNC_DEBOUNCE_MS)await new Promise(resolve=>setTimeout(resolve,Math.max(1,SYNC_DEBOUNCE_MS-(Date.now()-lastQueueAt))));
    pendingQueue=false;current={};
   }
   await scheduleRetry();
  })();
  try{return await executing;}finally{executing=null;}
 }
 async function queue(notify=false){
  if(!engine.dirty())return;
  const saved=await api.storage.local.get(['settings','syncState']);
  if(!saved.settings?.cloud?.enabled)return;
  lastQueueAt=Date.now();
  await api.storage.local.set({syncState:{...saved.syncState,dirty:true,dirtySince:saved.syncState?.dirtySince||Date.now()},...(notify?{syncStatus:await pendingNotice()}:{})});
  if(executing){pendingQueue=true;return;}
  clearTimeout(timer);timer=setTimeout(()=>execute(),SYNC_DEBOUNCE_MS);
  await api.alarms.create('yiu-sync-work',{when:Date.now()+30000});
 }
 async function pendingNotice(){const old=(await api.storage.local.get('syncStatus')).syncStatus||{};return {...old,state:old.paused||old.retryAt>Date.now()?old.state:'pending',noticeId:crypto.randomUUID()};}
 async function setup(){await ensureManagedFolder(api);const {settings}=await api.storage.local.get('settings');if(settings?.cloud?.enabled){if(!await api.alarms.get('yiu-sync-poll'))await api.alarms.create('yiu-sync-poll',{periodInMinutes:5});await execute();}else{clearTimeout(timer);await api.alarms.clear('yiu-sync-poll');await api.alarms.clear('yiu-sync-work');await api.storage.local.set({syncStatus:{state:'disabled'}});}}
 return {execute,queue,setup};
}
