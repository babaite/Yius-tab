import {failure} from '../errors.js';
import {strong} from '../net/webdav.js';
import {parallel} from '../tasks/parallel.js';
import {
  CHANGE_LOG_FORMAT,
  CHANGE_LOG_SCHEMA,
  newULID,
  validateChangeLog
} from './change-log.js';

export const CHANGE_LOG_LIMIT=12*1024*1024;

export function conflictDirectory(config){
 const url=new URL('_sync-conflicts/',config.url);
 url.hash='';
 return url;
}

export function createRemoteStore({request,bytes,readTag,listDirectory=async()=>[],now=()=>Date.now()}){
 function emptyLog(){const time=now();return {format:CHANGE_LOG_FORMAT,schema:CHANGE_LOG_SCHEMA,log_id:newULID(time),created_at:time,documents:{settings:newULID(time+1),order:newULID(time+2)},changes:[]};}

 async function decodeLog(response){
  let buffer=await bytes(response,CHANGE_LOG_LIMIT);
  if(buffer[0]===0x1f&&buffer[1]===0x8b){
   try{
    const stream=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    buffer=await bytes(new Response(stream),CHANGE_LOG_LIMIT);
   }catch(error){if(error.message==='syncTooLarge')throw error;throw failure('syncInvalidData','change-log-gzip');}
  }
  let value;
  try{value=JSON.parse(new TextDecoder().decode(buffer));}catch{throw failure('syncInvalidData','change-log-json');}
  return validateChangeLog(value);
 }

 async function readLog(config,knownEtag){
  const response=await request(config,'GET',config.url,{limit:CHANGE_LOG_LIMIT});
  if(response.status===404)return {log:null,etag:null,missing:true};
  if(response.status===206)throw failure('syncRace','partial-config');
  if(response.status!==200)throw failure('syncHTTP',response.status);
 const responseTag=response.headers.get('etag');
  if(knownEtag!==undefined&&strong(responseTag)&&responseTag!==knownEtag)throw failure('syncRace','read-etag-mismatch');
  const etag=strong(responseTag)?responseTag:await readTag(config);
  return {etag:etag||null,log:await decodeLog(response)};
 }

 async function writeLog(config,log,etag){
  validateChangeLog(log);
  const text=JSON.stringify(log),raw=new Blob([text],{type:'application/json'});
  if(raw.size>CHANGE_LOG_LIMIT)throw failure('syncTooLarge');
  let body=raw,encoding='identity';
  if(typeof CompressionStream==='function'){
   const compressed=await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();
   body=new Blob([compressed],{type:'application/json'});
   encoding='gzip';
  }
  const headers=etag?{'If-Match':etag}:{'If-None-Match':'*'};
  if(encoding==='gzip')headers['Content-Encoding']='gzip';
  const response=await request(config,'PUT',config.url,{body,headers});
  if(response.status===412)throw failure('syncRace');
  if(!response.ok)throw failure('syncHTTP',response.status);
  let next=response.headers.get('etag');
 return strong(next)?next:null;
 }

 async function writeConflict(config,conflict,device_id){
  const directory=conflictDirectory(config);
  const directoryResponse=await request(config,'MKCOL',directory.href);
  if(![201,204,301,405].includes(directoryResponse.status))throw failure('syncFolder',directoryResponse.status);
  const id=newULID(now());
  const target=new URL(encodeURIComponent(id)+'.json',directory);
  const body=JSON.stringify({format:'yius-tab-conflict',schema:1,id,device_id,detected_at:now(),...conflict});
  const response=await request(config,'PUT',target.href,{body,headers:{'If-None-Match':'*'},limit:CHANGE_LOG_LIMIT});
  if(![200,201,204].includes(response.status))throw failure('syncHTTP',response.status);
  return target.href;
 }

 async function listConflictFiles(config){
  const directory=conflictDirectory(config);
  const urls=await listDirectory(config,directory.href);
  return urls.filter(href=>/\.json$/i.test(new URL(href).pathname));
 }

 async function deleteConflicts(config,hrefs){
  await parallel(hrefs,async href=>{
   const response=await request(config,'DELETE',href);
   if(![200,204,404].includes(response.status))throw failure('syncHTTP',response.status);
  });
 }

 async function pruneConflicts(config){
  await deleteConflicts(config,await listConflictFiles(config));
 }

 async function testConnection(config){
  const started=performance.now();
  try{
   const etag=await readTag(config,config.url,{allowDisabled:true});
   return {reachable:true,compatible:true,latencyMs:Math.round(performance.now()-started),hasRemoteFile:Boolean(etag)};
  }catch(error){
   const errorKey=error.uiKey||error.message||'syncNetworkFailure';
   return {reachable:!['syncOffline','syncNetworkFailure'].includes(errorKey),compatible:false,latencyMs:Math.round(performance.now()-started),errorKey};
  }
 }

 return {emptyLog,readLog,writeLog,writeConflict,listConflictFiles,deleteConflicts,pruneConflicts,testConnection};
}
