import {describe,expect,it} from 'vitest';
import {createSyncEngine} from '../../../sync/engine.js';
import {configKey} from '../../../core/net/cloud-config.js';
import {hashBlob} from '../../../sync/model.js';
import {createChange,newULID,ZERO_HASH} from '../../../core/sync/change-log.js';

const siteURL='https://example.com/';
const preference={appearance:'letter',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false};
const syncURL='https://dav.jianguoyun.com/dav/YiusTab/sync.json';
const conflictDirectory='https://dav.jianguoyun.com/dav/YiusTab/_sync-conflicts/';

function localBookmarks(title:string){
 const site:any={id:'bookmark-site',parentId:'folder',title,url:siteURL};
 const marker:any={id:'marker',parentId:'folder',title:'__YIUS_TAB_MARKER__',url:'https://yius-tab.invalid/marker'};
 const folder:any={id:'folder',title:"Yiu's tab",parentId:'other',children:[marker,site]};
 const tree:any[]=[{id:'0',children:[{id:'other',folderType:'other',children:[folder]}]}];
 return {
  async getTree(){return structuredClone(tree);},
  async get(id:string){return id===site.id?[structuredClone(site)]:[];},
  async create({parentId,title,url}:any){const node:any={id:'created-'+url,parentId,title,url};folder.children.push(node);return structuredClone(node);},
  async update(id:string,patch:any){Object.assign(site,patch);return structuredClone(site);},
  async remove(id:string){folder.children=folder.children.filter((item:any)=>item.id!==id);}
 };
}

function multistatus(urls:string[]){
 const responses=urls.map(url=>`<d:response><d:href>${url}</d:href><d:propstat><d:prop><d:getetag>"tag"</d:getetag></d:prop></d:propstat></d:response>`).join('');
 return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>`;
}

async function conflictData(autoResolve:boolean){
 const siteId=newULID(100);
 const config={enabled:true,...(autoResolve?{autoResolveConflicts:true}:{}),url:syncURL,username:'',password:'',remember:false};
 const remotePayload={kind:'site',site:{title:'Drive title',url:siteURL,preference}};
 const remoteLog:any={format:'yius-tab-change-log',schema:2,log_id:newULID(2),created_at:1,documents:{settings:newULID(3),order:newULID(4)},changes:[
  createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:remotePayload,device_id:newULID(20),created_at:10})
 ]};
 const data:any={settings:{cloud:config},syncDeviceId:newULID(30),prefs:{},order:[],managedFolderId:'folder',syncStatus:{state:'error',errorKey:'syncHTTP'}};
 data.syncState={
  endpoint:config.url,
  configKey:await hashBlob(new Blob([configKey(config)])),
  deviceId:data.syncDeviceId,
  idMap:{'bookmark-site':siteId},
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
 const api={storage:{local:{
  async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));},
  async set(patch:any){Object.assign(data,structuredClone(patch));},
  async remove(key:string){delete data[key];}
 }},bookmarks:localBookmarks('Local title')};
 const remoteFiles:string[]=[];
 const requests:{method:string;url:string}[]=[];
 const fetcher=async(url:string,{method}:{method:string})=>{
  requests.push({method,url});
  if(method==='GET')return new Response(JSON.stringify(remoteLog),{status:200,headers:{ETag:'"remote"','Content-Type':'application/json'}});
  if(method==='MKCOL')return new Response(null,{status:405});
  if(method==='PROPFIND')return new Response(multistatus(remoteFiles),{status:207,headers:{'Content-Type':'application/xml'}});
  if(method==='DELETE'){const index=remoteFiles.indexOf(url);if(index>=0)remoteFiles.splice(index,1);return new Response(null,{status:204});}
  if(method==='PUT'){
   if(url.startsWith(conflictDirectory))remoteFiles.push(url);
   return new Response(null,{status:201,headers:{ETag:'"written"'}});
  }
  throw new Error('Unexpected request: '+method+' '+url);
 };
 const engine=createSyncEngine({api:api as any,fetcher:fetcher as any,readRecords:async()=>[],writeRecords:async()=>{},cache:{get:async()=>null,put:async()=>{}},isOnline:()=>true,now:()=>100,sleep:async()=>{},random:()=>0} as any);
 return {data,api,engine,requests,remoteFiles};
}

describe('sync engine fast path',()=>{
 it('uses one version request when a forced clean sync has an unchanged ETag',async()=>{
  const data:any={
   settings:{cloud:{enabled:true,url:'https://dav.example/sync.json',username:'',password:'',remember:false}},
   syncDeviceId:newULID(20),
   syncStatus:{state:'error',errorKey:'syncHTTP',paused:true},
   syncState:{}
  };
  const config=data.settings.cloud;
  data.syncState={
   endpoint:config.url,
   configKey:await hashBlob(new Blob([configKey(config)])),
   deviceId:data.syncDeviceId,
   last_remote_etag:'"same"',
   logId:newULID(1),
   remoteCursor:70,
   entities:{},
   pendingChanges:[],
   dirty:false,
   dirtySince:1
  };
  const api={storage:{local:{async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));},async set(value:any){Object.assign(data,structuredClone(value));}}}};
  const methods:string[]=[];
  const fetcher=async(_url:string,{method}:{method:string})=>{
   methods.push(method);
   if(method==='HEAD')return new Response(null,{status:200,headers:{ETag:'"same"'}});
   throw new Error('Unexpected request: '+method);
  };
  const engine=createSyncEngine({api:api as any,fetcher:fetcher as any,now:()=>100});
  await engine.run({force:true});
  expect(methods).toEqual(['HEAD']);
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,errorKey:null});
  expect(data.syncState.lastError).toBeUndefined();
  expect(data.syncState.dirtySince).toBeUndefined();
 });
});

describe('auto-resolve conflicts',()=>{
 it('pauses with a recoverable copy instead of overwriting local data',async()=>{
  const {data,api,engine,requests,remoteFiles}=await conflictData(true);
  await engine.run({force:true});
  expect(remoteFiles).toHaveLength(1);
  expect(requests.filter(request=>request.method==='PUT'&&request.url===syncURL)).toHaveLength(0);
  expect(data.syncStatus).toMatchObject({state:'restore',paused:true,autoResolved:1,errorKey:null});
  expect(data.syncState.autoResolved).toBe(1);
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Local title'}]);
 });

 it('restores the discarded local data on request and prunes the copy',async()=>{
  const {data,api,engine,requests,remoteFiles}=await conflictData(true);
  await engine.run({force:true});
  const copy=remoteFiles[0];
  await engine.run({force:true,resolution:'local'});
  expect(requests.some(request=>request.method==='DELETE'&&request.url===copy)).toBe(true);
  expect(remoteFiles).toHaveLength(0);
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,autoResolved:0});
  expect(data.syncState.autoResolved).toBe(0);
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Local title'}]);
 });

 it('applies the cloud data on request and prunes the copy',async()=>{
  const {data,api,engine,requests,remoteFiles}=await conflictData(true);
  await engine.run({force:true});
  const copy=remoteFiles[0];
  await engine.run({force:true,resolution:'remote'});
  expect(requests.some(request=>request.method==='DELETE'&&request.url===copy)).toBe(true);
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,autoResolved:0});
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Drive title'}]);
 });

 it('keeps at most one recoverable copy version',async()=>{
  const {data,engine,requests,remoteFiles}=await conflictData(true);
  remoteFiles.push(`${conflictDirectory}OLD.json`);
  await engine.run({force:true});
  expect(requests.some(request=>request.method==='DELETE'&&request.url===`${conflictDirectory}OLD.json`)).toBe(true);
  expect(remoteFiles).toHaveLength(1);
  expect(remoteFiles[0]).toMatch(/\.json$/);
  expect(data.syncStatus).toMatchObject({state:'restore',autoResolved:1});
 });

 it('keeps manual handling when auto-resolve is off (default)',async()=>{
  const {data,engine}=await conflictData(false);
  await engine.run({force:true});
  expect(data.syncStatus).toMatchObject({state:'conflict',paused:true});
 });
});

describe('remote history rewrite',()=>{
 async function fixture(){
  const siteId=newULID(100);
  const config={enabled:true,url:syncURL,username:'',password:'',remember:false};
  const basePayload={kind:'site',site:{title:'Base title',url:siteURL,preference}};
  const logId=newULID(2);
  let remoteLog:any={format:'yius-tab-change-log',schema:2,log_id:logId,created_at:1,documents:{settings:newULID(3),order:newULID(4)},changes:[
   createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:basePayload,device_id:newULID(20),created_at:10})
  ]};
  let etag='"one"';
  const data:any={settings:{cloud:config},syncDeviceId:newULID(30),prefs:{},order:[],managedFolderId:'folder',syncStatus:{}};
  const api={storage:{local:{
   async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));},
   async set(patch:any){Object.assign(data,structuredClone(patch));},
   async remove(key:string){delete data[key];}
  }},bookmarks:localBookmarks('Base title')};
  let writes=0;
  const fetcher=async(url:string,{method,body}:{method:string;body?:any})=>{
   if(method==='GET')return new Response(JSON.stringify(remoteLog),{status:200,headers:{ETag:etag,'Content-Type':'application/json'}});
   if(method==='MKCOL')return new Response(null,{status:405});
   if(method==='PROPFIND')return new Response(multistatus([]),{status:207});
   if(method==='PUT'){
    if(url===syncURL&&body){
     const raw=new Uint8Array(await body.arrayBuffer());
     const text=raw[0]===0x1f&&raw[1]===0x8b?new TextDecoder().decode(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):new TextDecoder().decode(raw);
     remoteLog=JSON.parse(text);
     etag='"write'+(++writes)+'"';
    }
    return new Response(null,{status:204,headers:{ETag:etag}});
   }
   throw new Error('Unexpected request: '+method+' '+url);
  };
  const engine=createSyncEngine({api:api as any,fetcher:fetcher as any,readRecords:async()=>[],writeRecords:async()=>{},cache:{get:async()=>null,put:async()=>{}},isOnline:()=>true,now:()=>100,sleep:async()=>{},random:()=>0} as any);
  return {
   data,api,engine,siteId,
   rewrite(siteChange:any,options:{logId?:string;keepRest?:boolean}={}){
    const rest=remoteLog.changes.filter((change:any)=>change.payload?.kind!=='site');
    remoteLog={...remoteLog,changes:[...rest,siteChange],...(options.logId?{log_id:options.logId}:{})};
    etag='"two"';
   },
   writtenChange(title:string){return createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:{kind:'site',site:{title,url:siteURL,preference}},device_id:newULID(21),created_at:9});}
  };
 }

 it('follows the rewritten remote history automatically when there are no local edits',async()=>{
  const {data,api,engine,rewrite,writtenChange}=await fixture();
  await engine.run({force:true});
  expect(data.syncStatus).toMatchObject({state:'synced'});
  rewrite(writtenChange('Other device title'));
  await engine.run({force:true});
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,errorKey:null});
  expect(data.syncState.lastAutoRecovery).toMatchObject({reason:'reset-prefix-mismatch'});
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Other device title'}]);
 });

 it('still pauses for a manual choice when this device has unsynced edits',async()=>{
  const {data,api,engine,rewrite,writtenChange}=await fixture();
  await engine.run({force:true});
  await api.bookmarks.update('bookmark-site',{title:'Local edit'});
  rewrite(writtenChange('Other device title'));
  await engine.run({force:true});
  expect(data.syncStatus).toMatchObject({state:'error',errorKey:'syncRemoteReset',paused:true});
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Local edit'}]);
 });

 it('resumes automatically from a paused reset when the cloud can be adopted',async()=>{
  const {data,engine,rewrite,writtenChange}=await fixture();
  await engine.run({force:true});
  data.syncStatus={state:'error',errorKey:'syncRemoteReset',paused:true,retryAt:0};
  rewrite(writtenChange('Other device title'));
  await engine.run();
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,errorKey:null});
 });

 it('does not auto-adopt when the remote log identity changed',async()=>{
  const {data,engine,rewrite,writtenChange}=await fixture();
  await engine.run({force:true});
  rewrite(writtenChange('Other device title'),{logId:newULID(7)});
  await engine.run({force:true});
  expect(data.syncStatus).toMatchObject({state:'error',errorKey:'syncRemoteReset',paused:true});
 });
});
