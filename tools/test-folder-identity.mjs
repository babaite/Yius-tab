import assert from 'node:assert/strict';
import {isFolderMarker} from '../core/bookmarks/folder-identity.js';
import {FOLDER_MARKER_TITLE,FOLDER_MARKER_URL} from '../core/config/folder.js';
import {ensureManagedFolder} from '../sync/folder.js';

const clone=value=>structuredClone(value);
const legacyURL='https://yius-tab.invalid/folder/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
assert.equal(isFolderMarker({url:FOLDER_MARKER_URL}),true);
assert.equal(isFolderMarker({url:legacyURL}),true);
assert.equal(isFolderMarker({url:'chrome-extension://abcdefghijklmnopabcdefghijklmnop/marker'}),true);
assert.equal(isFolderMarker({url:'https://example.com/'}),false);

function roots(){
 return [{id:'0',title:'',children:[
  {id:'1',parentId:'0',title:'Bookmarks bar',folderType:'toolbar',children:[]},
  {id:'2',parentId:'0',title:'Other bookmarks',folderType:'other',children:[]}
 ]}];
}
function find(id,nodes){
 for(const node of nodes||[]){
  if(node.id===id)return node;
  const nested=find(id,node.children);
  if(nested)return nested;
 }
 return null;
}
function makeAPI(tree,initial={},runtimeId='extension-a'){
 let next=100;
 const storage={...initial};
 const folders=()=>tree[0].children;
 return {
  tree,
  storage,
  api:{
   runtime:{id:runtimeId},
   storage:{local:{
    async get(keys){
     if(keys===undefined)return clone(storage);
     if(typeof keys==='string')return Object.hasOwn(storage,keys)?{[keys]:clone(storage[keys])}:{};
     return Object.fromEntries(keys.map(key=>[key,clone(storage[key])]));
    },
    async set(patch){Object.assign(storage,clone(patch));},
    async remove(key){delete storage[key];}
   }},
   bookmarks:{
    async getTree(){return clone(tree);},
    async create({parentId,title,url}){
     const node={id:String(next++),title,dateAdded:next,...(parentId?{parentId}:{}),...(url?{url}:{children:[]})};
     if(parentId)find(parentId,tree).children.push(node);else folders().push(node);
     return clone(node);
    },
    async update(id,{title}){
     const node=find(id,tree);if(title!==undefined)node.title=title;return clone(node);
    },
    async remove(id){
     const walk=nodes=>{for(let i=0;i<nodes.length;i++){if(nodes[i].id===id){nodes.splice(i,1);return true;}if(walk(nodes[i].children||[]))return true;}return false;};
     walk(tree);
    }
   }
  }
 };
}
function markers(tree,url=FOLDER_MARKER_URL){
 const out=[];
 const walk=(nodes,depth=0)=>{for(const node of nodes||[]){if(node.url===url)out.push({node,depth});else if(node.children)walk(node.children,depth+(node.folderType?0:1));} };
 walk(tree);return out;
}
function childFolders(tree){return find('2',tree).children;}

{
 const mock=makeAPI(roots());
 const folder=await ensureManagedFolder(mock.api);
 assert.equal(folder.title,"Yiyu's tab");
 assert.equal(childFolders(mock.tree).length,1);
 assert.equal(markers(mock.tree).length,1);
 assert.equal(markers(mock.tree)[0].node.url,FOLDER_MARKER_URL);
 assert.equal(markers(mock.tree)[0].node.title,FOLDER_MARKER_TITLE);
 const again=await ensureManagedFolder(mock.api);
 assert.equal(again.id,folder.id);
 assert.equal(childFolders(mock.tree).length,1);
 assert.equal(markers(mock.tree).length,1);
}

{
 const tree=roots(),folder={id:'custom',parentId:'2',title:'Renamed',children:[{id:'m1',parentId:'custom',title:'Changed',url:FOLDER_MARKER_URL,dateAdded:1}]};
 find('2',tree).children.push(folder);
 const mock=makeAPI(tree);
 const result=await ensureManagedFolder(mock.api);
 assert.equal(result.id,'custom');
 assert.equal(find('m1',mock.tree).title,FOLDER_MARKER_TITLE);
 assert.equal(markers(mock.tree).length,1);
}

{
 const tree=roots();
 find('2',tree).children.push(
  {id:'deep-group',parentId:'2',title:'Group',children:[{id:'deep',parentId:'deep-group',title:'Deep',children:[{id:'deep-marker',parentId:'deep',title:'Old',url:FOLDER_MARKER_URL,dateAdded:1}]}]},
  {id:'shallow',parentId:'2',title:'Shallow',children:[{id:'shallow-marker',parentId:'shallow',title:'Old',url:FOLDER_MARKER_URL,dateAdded:9}]},
  {id:'same-depth',parentId:'2',title:'Same',children:[{id:'same-marker',parentId:'same-depth',title:'Old',url:FOLDER_MARKER_URL,dateAdded:2}]}
 );
 const mock=makeAPI(tree);
 const result=await ensureManagedFolder(mock.api);
 assert.equal(result.id,'same-depth');
 assert.equal(mock.storage.folderHealth.duplicateMarkerCount,2);
}

{
 const tree=roots(),oldFolder={id:'legacy-folder',parentId:'2',title:"Yiyu's tab",children:[{id:'old-marker',parentId:'legacy-folder',title:'Old identity',url:legacyURL,dateAdded:1}]};
 find('2',tree).children.push(oldFolder);
 const mock=makeAPI(tree,{managedFolderIdentity:'legacy-installation-id'},'extension-old');
 const first=await ensureManagedFolder(mock.api);
 assert.equal(first.id,'legacy-folder');
 assert.equal(markers(mock.tree).length,1);
 assert.equal(find('old-marker',mock.tree).url,legacyURL);
 const count=mock.tree[0].children.reduce((n,node)=>n+(node.children?.length||0),0);
 const second=await ensureManagedFolder(mock.api);
 assert.equal(second.id,'legacy-folder');
 assert.equal(mock.tree[0].children.reduce((n,node)=>n+(node.children?.length||0),0),count);
 assert.equal('managedFolderIdentity' in mock.storage,false);
}

{
 const mock=makeAPI(roots());
 const first=await ensureManagedFolder(mock.api);
 const marker=markers(mock.tree)[0].node;
 await mock.api.bookmarks.remove(marker.id);
 const second=await ensureManagedFolder(mock.api);
 assert.notEqual(second.id,first.id);
 assert.equal(markers(mock.tree).length,1);
}

{
 const mock=makeAPI(roots(),{},'extension-before-unpacked-reload');
 const first=await ensureManagedFolder(mock.api);
 mock.api.runtime.id='extension-after-unpacked-reload';
 const second=await ensureManagedFolder(mock.api);
 assert.equal(second.id,first.id);
 assert.equal(childFolders(mock.tree).length,1);
 assert.equal(markers(mock.tree).length,1);
}

{
 const tree=roots(),folder={id:'stable',parentId:'1',title:'Moved',children:[{id:'stable-marker',parentId:'stable',title:'Marker',url:FOLDER_MARKER_URL,dateAdded:1}]};
 find('1',tree).children.push(folder);
 const mock=makeAPI(tree);
 const first=await ensureManagedFolder(mock.api);
 mock.api.runtime.id='extension-reinstalled-with-a-new-id';
 const second=await ensureManagedFolder(mock.api);
 assert.equal(first.id,'stable');
 assert.equal(second.id,'stable');
 assert.equal(markers(mock.tree).length,1);
 assert.equal(mock.storage.folderHealth.wrongDepth,true);
 assert.equal('managedFolderIdentity' in mock.storage,false);
}

console.log('folder identity tests passed');
