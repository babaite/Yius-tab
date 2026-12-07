export function createSyncStatusView({t,setStatusText,language,getSettings=()=>{}}){
 let current={};
 function mode(value=current,settings=getSettings()||{}){
  if(value?.errorKey==='syncRemoteReset')return 'reset';
  if(Number(value?.conflictCount||0)>0)return 'conflict';
  if(Number(value?.autoResolved||0)>0&&settings.cloud?.autoResolveConflicts&&settings.cloud?.enabled)return 'restore';
  return null;
 }
 function needsChoice(value=current){return mode(value)!==null;}
 function render(value={state:'disabled'}){
  current=value;
  const settings=getSettings()||{},enabled=!!settings.cloud?.enabled,busyState=['checking','syncing'].includes(value.state),choice=mode(value),state=value.state||'disabled';
  const now=document.getElementById('sync-now'),test=document.getElementById('sync-test');
  const labels=choice==='restore'?['syncRestoreData','syncUseCloudData']:choice?['syncKeepLocal','syncKeepRemote']:['syncNowAction','syncTestConnection'];
  now.textContent=t(labels[0]);
  test.textContent=t(labels[1]);
  now.disabled=choice?!enabled:!enabled||busyState;
  test.disabled=choice?!enabled:!settings.cloud?.url;
  const feedback=document.getElementById('sync-feedback');
  feedback.dataset.state=state;
  let message=t(value.errorKey||({disabled:'syncDisabled',checking:'syncChecking',syncing:'syncWorking',synced:'syncComplete',pending:'syncPending',offline:'syncOffline',conflict:'syncConflict',restore:'syncAutoResolvedCount',deleteGuard:'syncDeleteGuard'}[state]||'syncFailed'),state==='deleteGuard'?{count:value.pendingDeletes||0,limit:value.deleteLimit||0}:state==='restore'?{count:Number(value.autoResolved||0)}:{});
  const conflicts=Number(value.conflictCount||0);
  if(conflicts&&!value.errorKey)message+=' '+t('syncConflictCount',{count:conflicts});
  setStatusText(document.getElementById('sync-status'),message);
  document.getElementById('sync-time').textContent=value.lastSynced?t('syncLastTime',{time:new Date(value.lastSynced).toLocaleString(language())}):'';
  const guard=document.getElementById('sync-delete-guard');
  guard.hidden=state!=='deleteGuard';
  document.getElementById('sync-delete-detail').textContent=state==='deleteGuard'?t('syncDeleteGuard',{count:value.pendingDeletes||0,limit:value.deleteLimit||0}):'';
  if(value.connectionTest)document.getElementById('sync-test-result').textContent=t(value.connectionTest.reachable?'syncReachable':'syncUnreachable')+' · '+t('syncLatency',{ms:value.connectionTest.latencyMs||0});
  return {choice:Boolean(choice),mode:choice,state,message};
 }
 return {render,needsChoice,current:()=>current};
}
