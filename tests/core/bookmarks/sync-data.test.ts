import {describe,expect,it,vi} from 'vitest';
import {createBookmarkSnapshot} from '../../../core/bookmarks/snapshot.js';
import {createSnapshotApplier} from '../../../core/bookmarks/apply.js';
import {emptyData} from '../../../sync/model.js';
import {newULID} from '../../../core/sync/change-log.js';

const siteURL='https://example.com/';
const siteId=newULID(100);
const markerURL='https://yius-tab.invalid/marker';

function storage(values:Record<string,unknown>={}){
 const data=structuredClone(values);
 return {
  data,
  async get(keys:any){
   const list=Array.isArray(keys)?keys:[keys];
   return Object.fromEntries(list.filter(key=>Object.hasOwn(data,key)).map(key=>[key,structuredClone(data[key])]));
  },
  async set(patch:any){Object.assign(data,structuredClone(patch));},
  async remove(key:string){delete data[key];}
 };
}

function bookmarkAPI(){
 const site:any={id:'bookmark-site',parentId:'folder',title:'Example',url:siteURL};
 const marker:any={id:'marker',parentId:'folder',title:'__YIUS_TAB_MARKER__',url:markerURL};
 const folder:any={id:'folder',title:"Yiu's tab",parentId:'other',children:[marker,site]};
 const tree:any[]=[{id:'0',children:[{id:'other',folderType:'other',children:[folder]}]}];
 return {
  site,folder,tree,
  async getTree(){return structuredClone(tree);},
  async get(id:string){return id===site.id?[structuredClone(site)]:[];},
  async create({parentId,title,url}:any){const node:any={id:'created-'+url,parentId,title,url};folder.children.push(node);return structuredClone(node);},
  async update(id:string,patch:any){const node=id===site.id?site:folder.children.find((item:any)=>item.id===id);Object.assign(node,patch);return structuredClone(node);},
  async remove(id:string){folder.children=folder.children.filter((item:any)=>item.id!==id);}
 };
}

function record(asset='a'.repeat(64)){
 return {items:[{asset,bytes:4,mime:'image/png',width:64,height:64,url:siteURL}],time:1,algorithm:4};
}

describe('sync preference and blob materialization',()=>{
 it('does not mark an unconfigured site as customized',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI();
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[],itemRef:async()=>null});
  const result=await capture.capture({idMap:{'bookmark-site':siteId},iconIds:{},entityIds:{},base:undefined},{...emptyData(),sites:{}});
  expect(result.data.sites[siteId].preference.customized).toBe(false);
  expect(result.data.sites[siteId].preference.appearance).toBe('letter');
 });

 it('marks an explicitly customized site and preserves default preference cleanup',async()=>{
  const localStore=storage({settings:{},prefs:{'bookmark-site':{appearance:'image',color:'#ff0000',scale:100,source:'auto',offsetX:0,offsetY:0}},order:[]}),bookmarks=bookmarkAPI();
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[],itemRef:async()=>null});
  const result=await capture.capture({idMap:{'bookmark-site':siteId},iconIds:{},entityIds:{},base:undefined},{...emptyData(),sites:{}});
  expect(result.data.sites[siteId].preference.customized).toBe(true);
  expect(result.data.sites[siteId].preference.color).toBe('#ff0000');
 });

 it('cleans legacy default preference entries that predate the customized flag',async()=>{
  const localStore=storage({settings:{},prefs:{'bookmark-site':{appearance:'image',color:null,scale:100,source:'auto',offsetX:0,offsetY:0}},order:[]}),bookmarks=bookmarkAPI();
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[],itemRef:async()=>null});
  const result=await capture.capture({idMap:{'bookmark-site':siteId},iconIds:{},entityIds:{},base:undefined},{...emptyData(),sites:{}});
  expect(result.data.sites[siteId].preference.customized).toBe(false);
  expect(result.data.sites[siteId].preference.appearance).toBe('letter');
 });

 it('marks a remote record as cache-missing when no local Blob record exists',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI(),remoteRecord=record();
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[],itemRef:async()=>null});
  const result=await capture.capture({idMap:{'bookmark-site':siteId},iconIds:{},entityIds:{},base:{...emptyData(),sites:{},records:{[siteURL]:remoteRecord}}},{...emptyData(),sites:{},records:{[siteURL]:remoteRecord}});
  expect(result.cacheMissing).toBe(true);
  expect(result.data.records[siteURL]).toEqual(remoteRecord);
 });

 it('captures a twelve-candidate icon record without dropping or rejecting it',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI();
  const items=Array.from({length:12},(_,index)=>({asset:String(index).padStart(64,'a'),bytes:1,mime:'image/png',width:32,height:32}));
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[{key:siteURL,value:{items,time:1,algorithm:4}}],itemRef:async item=>item});
  const result=await capture.capture({idMap:{'bookmark-site':siteId}},{...emptyData(),sites:{}});
  expect(result.data.records[siteURL].items).toHaveLength(12);
 });

 it('keeps unconfirmed preview icons out of the cloud snapshot',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI(),itemRef=vi.fn(async item=>item);
  const capture=createBookmarkSnapshot({api:{storage:{local:localStore},bookmarks},readRecords:async()=>[{key:siteURL,value:{...record(),preview:true}}],itemRef});
  const result=await capture.capture({idMap:{'bookmark-site':siteId},iconIds:{},entityIds:{},base:undefined},{...emptyData(),sites:{}});
  expect(result.data.records[siteURL]).toBeUndefined();
  expect(itemRef).not.toHaveBeenCalled();
 });

 it('does not write default preference back to local storage',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI();
  const data:any=emptyData();data.sites[siteId]={title:'Example',url:siteURL,preference:{appearance:'image',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false}};data.order=[siteId];
  const apply=createSnapshotApplier({api:{storage:{local:localStore},bookmarks},writeRecords:vi.fn(),now:()=>100,blobs:new Map(),getGeneration:()=>1,setApplying:()=>{}});
  const result=await apply.apply(data,{sites:[bookmarks.site],mapping:{'bookmark-site':siteId},rawOrder:[],rawPrefs:{},data:{...emptyData(),sites:{}},folder:bookmarks.folder,cacheMissing:false},{base:data,idMap:{'bookmark-site':siteId}} as any,1,'run-1');
  expect(result.idMap['bookmark-site']).toBe(siteId);
  expect(localStore.data.prefs).toEqual({});
 });

 it('rejects a descriptor when its Blob was not acquired',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI(),writeRecords=vi.fn();
  const data:any=emptyData();data.sites[siteId]={title:'Example',url:siteURL,preference:{appearance:'image',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false}};data.order=[siteId];data.records[siteURL]=record();
  const apply=createSnapshotApplier({api:{storage:{local:localStore},bookmarks},writeRecords,now:()=>100,blobs:new Map(),getGeneration:()=>1,setApplying:()=>{}});
  await expect(apply.apply(data,{sites:[bookmarks.site],mapping:{'bookmark-site':siteId},rawOrder:[],rawPrefs:{},data:{...emptyData(),sites:{}},folder:bookmarks.folder,cacheMissing:true},{base:data,idMap:{'bookmark-site':siteId}} as any,1,'run-2')).rejects.toThrow('syncIncompleteApply');
  expect(writeRecords).not.toHaveBeenCalled();
  expect((localStore.data.syncApplyJournal as any)?.status).toBe('failed');
 });

 it('writes a real Blob when restoring an icon record from remote metadata',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI(),blob=new Blob(['restored'],{type:'image/png'}),writeRecords=vi.fn();
  const data:any=emptyData();data.sites[siteId]={title:'Example',url:siteURL,preference:{appearance:'image',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false}};data.order=[siteId];data.records[siteURL]=record();
  const apply=createSnapshotApplier({api:{storage:{local:localStore},bookmarks},writeRecords,now:()=>100,blobs:new Map([['a'.repeat(64),blob]]),getGeneration:()=>1,setApplying:()=>{}});
  await apply.apply(data,{sites:[bookmarks.site],mapping:{'bookmark-site':siteId},rawOrder:[],rawPrefs:{},data:{...emptyData(),sites:{}},folder:bookmarks.folder,cacheMissing:true},{base:data,idMap:{'bookmark-site':siteId}} as any,1,'run-4');
  expect(writeRecords).toHaveBeenCalledOnce();
  expect(writeRecords.mock.calls[0]?.[0][0].value.items[0].blob).toBe(blob);
 });

 it('does not overwrite preference changes made while apply is running',async()=>{
  const localStore=storage({settings:{},prefs:{},order:[]}),bookmarks=bookmarkAPI(),blob=new Blob(['test'],{type:'image/png'});
  const data:any=emptyData();data.sites[siteId]={title:'Example',url:siteURL,preference:{appearance:'image',color:null,customColor:false,scale:100,source:'auto',offsetX:0,offsetY:0,customized:false}};data.order=[siteId];data.records[siteURL]=record();
  const writeRecords=vi.fn(async()=>{localStore.data.prefs={'bookmark-site':{appearance:'image',color:'#00ff00',scale:100,source:'auto',offsetX:0,offsetY:0,customized:true}};});
  const apply=createSnapshotApplier({api:{storage:{local:localStore},bookmarks},writeRecords,now:()=>100,blobs:new Map([['a'.repeat(64),blob]]),getGeneration:()=>1,setApplying:()=>{}});
  await expect(apply.apply(data,{sites:[bookmarks.site],mapping:{'bookmark-site':siteId},rawOrder:[],rawPrefs:{},data:{...emptyData(),sites:{}},folder:bookmarks.folder,cacheMissing:true},{base:data,idMap:{'bookmark-site':siteId}} as any,1,'run-3')).rejects.toThrow('syncLocalChanged');
  expect((localStore.data.prefs as any)['bookmark-site'].color).toBe('#00ff00');
 });
});
