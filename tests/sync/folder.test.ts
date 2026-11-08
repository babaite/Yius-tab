import {describe,expect,it} from 'vitest';
import {FOLDER_MARKER_TITLE,FOLDER_MARKER_URL} from '../../core/config/folder.js';
import {ensureManagedFolder} from '../../sync/folder.js';

const legacy='https://yius-tab.invalid/folder/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function tree(){return [{id:'0',children:[
 {id:'1',folderType:'toolbar',title:'Bookmarks bar',children:[]},
 {id:'2',folderType:'other',title:'Other bookmarks',children:[]}
]}] as any;}
function find(id:string,nodes:any[]):any{
 for(const node of nodes||[]){if(node.id===id)return node;const nested=find(id,node.children||[]);if(nested)return nested;}
 return null;
}
function apiFor(value:any){
 let next=100;
 const storage:any={};
 return {tree:value,storage,api:{
  runtime:{id:'extension-a'},
  storage:{local:{
   async get(keys:any){return Object.fromEntries((Array.isArray(keys)?keys:[keys]).filter(key=>Object.hasOwn(storage,key)).map(key=>[key,structuredClone(storage[key])]));},
   async set(patch:any){Object.assign(storage,structuredClone(patch));},
   async remove(key:string){delete storage[key];}
  }},
  bookmarks:{
   async getTree(){return structuredClone(value);},
   async create({parentId,title,url}:any){const node:any={id:String(next++),parentId,title,dateAdded:next,...(url?{url}:{children:[]})};find(parentId,value).children.push(node);return structuredClone(node);},
   async update(id:string,{title}:any){find(id,value).title=title;return structuredClone(find(id,value));},
   async remove(id:string){const walk=(nodes:any[])=>{for(let i=0;i<nodes.length;i++){if(nodes[i].id===id){nodes.splice(i,1);return true;}if(walk(nodes[i].children||[]))return true;}return false;};walk(value);}
  }
 }};
}
const exact=(value:any)=>value.flatMap((root:any)=>{const out:any[]=[];const walk=(nodes:any[])=>{for(const node of nodes||[]){if(node.url===FOLDER_MARKER_URL)out.push(node);else walk(node.children||[]);}};walk(root.children);return out;});

describe('managed folder adapter',()=>{
 it('creates one folder and one marker for an empty tree',async()=>{
  const mock=apiFor(tree()),first=await ensureManagedFolder(mock.api as any),second=await ensureManagedFolder(mock.api as any);
  expect(second.id).toBe(first.id);
  expect(find('2',mock.tree).children).toHaveLength(1);
  expect(exact(mock.tree)).toHaveLength(1);
  expect(exact(mock.tree)[0].title).toBe(FOLDER_MARKER_TITLE);
 });

 it('migrates a legacy marker without deleting it',async()=>{
  const mock=apiFor(tree());
  find('2',mock.tree).children.push({id:'legacy-folder',children:[{id:'legacy-marker',title:'Old',url:legacy,dateAdded:1}]});
  const first=await ensureManagedFolder(mock.api as any),second=await ensureManagedFolder(mock.api as any);
  expect(first.id).toBe('legacy-folder');
  expect(second.id).toBe('legacy-folder');
  expect(exact(mock.tree)).toHaveLength(1);
  expect(find('legacy-marker',mock.tree).url).toBe(legacy);
 });

 it('recreates a marker after deletion',async()=>{
  const mock=apiFor(tree()),first=await ensureManagedFolder(mock.api as any),marker=exact(mock.tree)[0];
  await mock.api.bookmarks.remove(marker.id);
  const second=await ensureManagedFolder(mock.api as any);
  expect(second.id).not.toBe(first.id);
  expect(exact(mock.tree)).toHaveLength(1);
 });
});

