import {describe,expect,it,vi} from 'vitest';
import {createSyncEngine} from '../../../sync/engine.js';
import {configKey} from '../../../core/net/cloud-config.js';
import {hashBlob} from '../../../sync/model.js';
import {createChange,newULID,ZERO_HASH} from '../../../core/sync/change-log.js';

const siteURL='https://example.com/';
const markerURL='https://yius-tab.invalid/marker';
const siteId=newULID(100);
const preference={appearance:'letter',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false};

function localBookmarks(){
 const site:any={id:'bookmark-site',parentId:'folder',title:'Local title',url:siteURL};
 const marker:any={id:'marker',parentId:'folder',title:'__YIUS_TAB_MARKER__',url:markerURL};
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

describe('remote history recovery',()=>{
 it('can keep the drive version without reinstalling the extension',async()=>{
  const config={enabled:true,url:'https://dav.jianguoyun.com/dav/YiusTab/sync.json',username:'',password:'',remember:false};
  const remotePayload={kind:'site',site:{title:'Drive title',url:siteURL,preference}};
  const remoteLog:any={format:'yius-tab-change-log',schema:2,log_id:newULID(2),created_at:1,documents:{settings:newULID(3),order:newULID(4)},changes:[
   createChange({entity_id:siteId,operation:'upsert',prev_hash:ZERO_HASH,payload:remotePayload,device_id:newULID(20),created_at:10})
  ]};
  const data:any={settings:{cloud:config},syncDeviceId:newULID(30),prefs:{},order:[],managedFolderId:'folder',syncStatus:{state:'error',errorKey:'syncRemoteReset',paused:true}};
  data.syncState={
   endpoint:config.url,
   configKey:await hashBlob(new Blob([configKey(config)])),
   deviceId:data.syncDeviceId,
   idMap:{'bookmark-site':siteId},
   iconIds:{},
   entityIds:{settings:newULID(5),order:newULID(6)},
   entities:{},
   pendingChanges:[],
   remoteCursor:1,
   cursor_prefix_hash:'a'.repeat(64),
   last_applied_change_hash:'b'.repeat(64),
   logId:newULID(7),
   dirty:true
  };
  const api={storage:{local:{
   async get(keys:any){const list=Array.isArray(keys)?keys:[keys];return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));},
   async set(patch:any){Object.assign(data,structuredClone(patch));},
   async remove(key:string){delete data[key];}
  }},bookmarks:localBookmarks()};
  const fetcher=vi.fn(async(_url:string,{method}:{method:string})=>{
   if(method==='GET')return new Response(JSON.stringify(remoteLog),{status:200,headers:{ETag:'"remote"','Content-Type':'application/json'}});
   if(method==='MKCOL')return new Response(null,{status:405});
   throw new Error('Unexpected request: '+method);
  });
  const engine=createSyncEngine({api:api as any,fetcher:fetcher as any,readRecords:async()=>[],writeRecords:vi.fn(),cache:{get:async()=>null,put:async()=>{}},isOnline:()=>true,now:()=>100});
  await engine.run({force:true,recovery:true,resolution:'remote'});
  await expect(api.bookmarks.get('bookmark-site')).resolves.toMatchObject([{title:'Drive title'}]);
  expect(data.syncStatus).toMatchObject({state:'synced',paused:false,errorKey:null});
 });
});
