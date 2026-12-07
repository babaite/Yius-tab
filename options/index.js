import {setStatusText} from '../ui/components/status-feedback.js';
import {shakeField} from '../ui/components/field-feedback.js';
import {runAction} from '../ui/components/action-feedback.js';
import {sendRequest} from '../core/protocol.js';
import {installScrollbars} from '../newtab/js/scrollbars.js';
import {createSyncNotices} from '../newtab/js/notices.js';
import {createSyncStatusView} from './sync-status-view.js';
import {t,applyTranslations,language} from '../newtab/js/i18n.js';
import {DEFAULT_ICON_TEMPLATE,iconURL} from '../newtab/js/settings.js';
import {requestHostAccess} from '../core/net/host-permissions.js';
import {credentialVault} from '../core/net/credential-vault.js';
import {makeBackup,prepareBackup,applyBackup,MAX_BACKUP} from './backup.js';
const $=id=>document.getElementById(id);let pending=null,settings={},credentials={username:'',password:''},savedJSON='',writeQueue=Promise.resolve();const timers={},errorTimers=new Map();
const syncNoticeUI=createSyncNotices({api:chrome});
const syncStatusView=createSyncStatusView({t,setStatusText,language,getSettings:()=>settings});
applyTranslations();document.title="Yiu's tab · "+t('extensionSettings');
function status(key,error=false,params={}){$('status').textContent=t(key,params);$('status').dataset.error=String(error);}
function clearError(id){const input=$(id);input.removeAttribute('aria-invalid');const hint=$(id+'-error');if(hint){hint.classList.remove('is-visible');clearTimeout(errorTimers.get(id));errorTimers.set(id,setTimeout(()=>{if(!hint.classList.contains('is-visible'))hint.textContent='';},140));}}
function fieldError(id,key,force=false){const input=$(id),hint=$(id+'-error'),fresh=input.getAttribute('aria-invalid')!=='true'||hint.textContent!==t(key);input.setAttribute('aria-invalid','true');clearTimeout(errorTimers.get(id));hint.textContent=t(key);hint.classList.add('is-visible');status('fixFields',true);if(fresh||force)shakeField(input);return false;}
function report(error){const known=['invalidBackup','backupTooLarge','invalidTemplate','invalidCloudURL','bookmarksFailed'];status(known.includes(error.message)?error.message:'operationFailed',true,{detail:error.message||''});}
async function busy(button,task){status('working');return runAction(button,task,{onError:report});}
function readGroup(group,force=false,required=false){
 if(group==='icon'){
  const iconTemplate=$('icon-template').value.trim();try{iconURL(iconTemplate,'https://example.com/');}catch{return fieldError('icon-template','invalidTemplate',force);}
  clearError('icon-template');return {iconTemplate};
 }
 let url=$('cloud-url').value.trim();
 if(url||required||$('sync-enabled').checked){try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.hash)throw new Error();}catch{return fieldError('cloud-url','invalidCloudURL',force);}}
 clearError('cloud-url');return {cloud:{url,username:$('cloud-user').value.trim(),password:$('cloud-password').value,remember:$('remember-secret').checked,enabled:$('sync-enabled').checked,autoResolveConflicts:$('auto-resolve-conflicts').checked}};
}
async function persist(group,force=false){
 const patch=readGroup(group,force);if(!patch)return false;
 if(patch.cloud){
  const {username,password}=patch.cloud;
  const nextCredentials=patch.cloud.remember?{username,password}:{username:'',password:''};
  const credentialsChanged=nextCredentials.username!==credentials.username||nextCredentials.password!==credentials.password;
  if(credentialsChanged){
   try{
    if(patch.cloud.remember)await credentialVault.save(nextCredentials);else await credentialVault.clear();
   }catch(error){report(error);return false;}
   credentials=nextCredentials;
  }
  patch.cloud={...patch.cloud,username:'',password:'',credentialRevision:(Number(settings.cloud?.credentialRevision)||0)+(credentialsChanged?1:0)};
 }
 const next={...settings,...patch};if(JSON.stringify(next)===savedJSON)return true;
 settings=next;const snapshot=structuredClone(next);
 const write=writeQueue.catch(()=>{}).then(()=>chrome.storage.local.set({settings:snapshot}));writeQueue=write;
 try{await write;savedJSON=JSON.stringify(snapshot);if(!$('icon-template').hasAttribute('aria-invalid')&&!$('cloud-url').hasAttribute('aria-invalid'))status('settingsSaved');return true;}catch(error){report(error);return false;}
}
function schedule(group){clearTimeout(timers[group]);timers[group]=setTimeout(()=>persist(group),500);}
function cancelScheduled(){for(const group of ['icon','cloud'])clearTimeout(timers[group]);}
async function flush(){cancelScheduled();const icon=await persist('icon',true),cloud=await persist('cloud',true);await writeQueue.catch(()=>{});return icon&&cloud;}
function fillSettings(){
 $('icon-template').value=settings.iconTemplate||DEFAULT_ICON_TEMPLATE;const cloud=settings.cloud||{};
 $('cloud-url').value=cloud.url==='https://dav.jianguoyun.com/dav/YiusTab/yius-tab.json'?'https://dav.jianguoyun.com/dav/':cloud.url||'';$('cloud-user').value=credentials.username||'';$('cloud-password').value=credentials.password||'';$('remember-secret').checked=!!cloud.remember;$('sync-enabled').checked=!!cloud.enabled;$('auto-resolve-conflicts').checked=!!cloud.autoResolveConflicts;clearError('icon-template');clearError('cloud-url');
}
function review(b){pending=b;$('import-summary').textContent=t('importSummary',{count:b.sites.length,images:b.records.length});$('import-review').hidden=false;$('import-review').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'center'});status('readyToImport');}
$('export').onclick=()=>busy($('export'),async()=>{if(!await flush())return false;const {text}=await makeBackup(),blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Yius-tab-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);status('exported');});
$('import').onclick=()=>$('backup-file').click();
$('backup-file').onchange=()=>busy($('import'),async()=>{const file=$('backup-file').files[0];if(!file)return;if(file.size>MAX_BACKUP)throw new Error('backupTooLarge');review(await prepareBackup(await file.text()));$('backup-file').value='';});
$('cancel-import').onclick=()=>{pending=null;$('import-review').hidden=true;status('importCancelled');};
$('apply-import').onclick=()=>busy($('apply-import'),async()=>{if(!pending)return;cancelScheduled();await writeQueue.catch(()=>{});await applyBackup(pending);await credentialVault.clear();credentials={username:'',password:''};pending=null;$('import-review').hidden=true;const saved=await chrome.storage.local.get('settings');settings=saved.settings||{};savedJSON=JSON.stringify(settings);fillSettings();status('imported');});
for(const button of document.querySelectorAll('[data-preset]'))button.onclick=()=>busy(button,async()=>{$('icon-template').value=button.dataset.preset==='favicon'?'https://a.favicon.im/{domain}?larger=true':DEFAULT_ICON_TEMPLATE;clearError('icon-template');clearTimeout(timers.icon);const url=iconURL($('icon-template').value,'https://example.com/');requestHostAccess(url).then(ok=>{if(!ok)status('hostPermission',true);}).catch(()=>{});return persist('icon');});
async function requestSync(type,resolution){if(!await flush())return false;if(['yiu-sync-resolve','yiu-sync-recover'].includes(type))syncNoticeUI.arm();const result=await sendRequest(chrome,type,{resolution});if(result)renderSyncStatus(result);return result;}
function resolveSync(resolution){return requestSync(syncStatusView.current()?.errorKey==='syncRemoteReset'?'yiu-sync-recover':'yiu-sync-resolve',resolution);}
function syncNeedsChoice(value){return syncStatusView.needsChoice(value);}
$('sync-now').onclick=()=>busy($('sync-now'),async()=>{if(!await requestHostAccess($('cloud-url').value)){status('hostPermission',true);return false;}return syncNeedsChoice()?resolveSync('local'):requestSync('yiu-sync-now');});
$('sync-confirm-delete').onclick=()=>busy($('sync-confirm-delete'),async()=>{const saved=await chrome.storage.local.get('syncState');const approvalId=saved.syncState?.deleteGuard?.id;if(!approvalId)return false;const result=await sendRequest(chrome,'yiu-sync-confirm-delete',{approvalId});if(result)renderSyncStatus(result);return result;});
$('sync-test').onclick=()=>busy($('sync-test'),async()=>{if(!await requestHostAccess($('cloud-url').value)){status('hostPermission',true);return false;}if(syncNeedsChoice())return resolveSync('remote');if(!await flush())return false;status('syncTesting');const result=await sendRequest(chrome,'yiu-sync-test');$('sync-test-result').textContent=t(result.reachable?'syncReachable':'syncUnreachable')+' · '+t('syncLatency',{ms:result.latencyMs});return result.reachable;});
$('sync-enabled').onchange=async()=>{if($('sync-enabled').checked){const cloud=readGroup('cloud',true,true);if(!cloud){$('sync-enabled').checked=false;return;}$('remember-secret').checked=true;if(!await requestHostAccess(cloud.cloud.url)){$('sync-enabled').checked=false;status('hostPermission',true);return;}}if(await persist('cloud',true))await requestSync('yiu-sync-check');};
function renderSyncStatus(value={state:'disabled'}){syncStatusView.render(value);}
function renderFolderHealth(value={}){const count=Number(value?.duplicateMarkerCount||0);$('folder-warning').hidden=count<1;if(count)$('folder-warning').textContent=t('folderMarkerDuplicate',{count});}
try{
 const saved=await chrome.storage.local.get(['settings','folderHealth']);settings=saved.settings||{};
 const legacy=settings.cloud||{};
 if(legacy.username||legacy.password){
  await credentialVault.save({username:legacy.username||'',password:legacy.password||''});
  settings={...settings,cloud:{...legacy,username:'',password:''}};
  await chrome.storage.local.set({settings});
 }
 credentials=await credentialVault.load();savedJSON=JSON.stringify(settings);fillSettings();renderFolderHealth(saved.folderHealth);
}catch(error){report(error);}
for(const [id,group]of [['icon-template','icon'],['cloud-url','cloud'],['cloud-user','cloud'],['cloud-password','cloud']]){
 $(id).addEventListener('input',()=>{if(id==='icon-template'||id==='cloud-url')clearError(id);if(id==='cloud-url')$('sync-test').disabled=syncNeedsChoice()?!settings.cloud?.enabled:!$(id).value.trim();schedule(group);});
 $(id).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$(id).blur();}});
 $(id).addEventListener('blur',async()=>{
  clearTimeout(timers[group]);
  if(id==='icon-template'){
   let url;try{url=iconURL($(id).value,'https://example.com/');}catch{return fieldError(id,'invalidTemplate',true);}
   persist(group);
   requestHostAccess(url).then(ok=>{if(!ok)status('hostPermission',true);}).catch(()=>{});
   return;
  }
  if(id==='cloud-url'){
   const cloud=readGroup('cloud',true);if(!cloud)return;
   if(cloud.cloud.url&&!await requestHostAccess(cloud.cloud.url)){status('hostPermission',true);return;}
  }
  persist(group);
 });
}
$('remember-secret').addEventListener('change',()=>{if(!$('remember-secret').checked)$('sync-enabled').checked=false;clearTimeout(timers.cloud);persist('cloud');});
$('auto-resolve-conflicts').addEventListener('change',()=>{clearTimeout(timers.cloud);persist('cloud');});
addEventListener('pagehide',()=>{cancelScheduled();persist('icon');persist('cloud');});

document.addEventListener('pointerdown',event=>{if(!event.target.closest('input,button,label')){const focused=document.activeElement;if(focused?.matches('input'))focused.blur();}});

renderSyncStatus((await chrome.storage.local.get('syncStatus')).syncStatus);
chrome.storage.onChanged?.addListener((changes,area)=>{if(area!=='local')return;if(changes.syncStatus)renderSyncStatus(changes.syncStatus.newValue);if(changes.folderHealth)renderFolderHealth(changes.folderHealth.newValue);if(changes.settings){settings=changes.settings.newValue||{};savedJSON=JSON.stringify(settings);if(!document.activeElement?.matches('input'))fillSettings();}});

$('sync-diagnostics').onclick=()=>busy($('sync-diagnostics'),async()=>{
 const saved=await chrome.storage.local.get(['syncState','syncStatus','syncMetrics','settings','iconDiagnostics']);
 const state=saved.syncState||{},cloud=saved.settings?.cloud||{};
 const report={version:chrome.runtime.getManifest().version_name||chrome.runtime.getManifest().version,time:new Date().toISOString(),enabled:!!cloud.enabled,status:saved.syncStatus||null,metrics:saved.syncMetrics||null,queue:{dirty:!!state.dirty,failures:state.failures||0,pendingChanges:state.pendingChanges?.length||0,lastError:state.lastError||null,lastErrorCode:state.lastErrorCode||null,lastErrorStage:state.lastErrorStage||null,lastErrorAt:state.lastErrorAt||null,lastRemoteEtag:state.last_remote_etag||null,remoteCursor:state.remoteCursor||0,cursorPrefixHash:state.cursor_prefix_hash||null,lastAppliedChangeHash:state.last_applied_change_hash||null,resetDiagnostics:state.lastResetDiagnostics||null,lastTruncationRecovery:state.lastTruncationRecovery||null,lastAutoRecovery:state.lastAutoRecovery||null,pendingAssets:state.pendingAssets||null,gcError:state.lastGcError||null,entities:Object.keys(state.entities||{}).length,conflicts:state.conflicts?.length||0,autoResolved:state.autoResolved||0,deleteGuard:state.deleteGuard||null,remoteImages:state.assets?.length||0},iconDiagnostics:Array.isArray(saved.iconDiagnostics)?saved.iconDiagnostics.slice(-50):[]};
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='Yius-tab-sync-diagnostics.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
});

installScrollbars();
