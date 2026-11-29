import {
 analyzeFolderTree,
 findManagedFolder,
 isFolderMarker
} from '../core/bookmarks/folder-identity.js';
import {
 DEFAULT_FOLDER_TITLE,
 FOLDER_MARKER_TITLE,
 FOLDER_MARKER_URL
} from '../core/config/folder.js';

export {isFolderMarker};
export function findFolder(nodes,_preferredID,_identity){return findManagedFolder(nodes);}

async function ensure(api){
 const saved=await api.storage.local.get(['managedFolderId','managedFolderInitialized','managedFolderIdentity','managedFolderNameVersion','folderHealth']);
 const tree=await api.bookmarks.getTree();
 const analysis=analyzeFolderTree(tree);
 let folder=analysis.folder,created=false,markerCreated=false;

 if(folder){
  for(const marker of analysis.markers){
   if(marker.node.title!==FOLDER_MARKER_TITLE&&api.bookmarks.update)await api.bookmarks.update(marker.node.id,{title:FOLDER_MARKER_TITLE});
  }
 }else if(analysis.selectedLegacy){
  folder=analysis.selectedLegacy.folder;
  const marker=await api.bookmarks.create({parentId:folder.id,title:FOLDER_MARKER_TITLE,url:FOLDER_MARKER_URL});
  folder={...folder,children:[...(folder.children||[]),marker]};
  markerCreated=true;
 }else{
  if(saved.managedFolderInitialized)await api.storage.local.set({managedFolderLost:true});
  const parent=analysis.otherRoot;
  folder=await api.bookmarks.create({...(parent?{parentId:parent.id}:{}),title:DEFAULT_FOLDER_TITLE});
  folder={...folder,children:[]};
  const marker=await api.bookmarks.create({parentId:folder.id,title:FOLDER_MARKER_TITLE,url:FOLDER_MARKER_URL});
  folder={...folder,children:[marker]};
  created=true;markerCreated=true;
 }

 const duplicateMarkerCount=folder===analysis.folder?analysis.duplicateMarkerCount:0;
 const wrongDepth=folder===analysis.folder?analysis.wrongDepth:Boolean(analysis.selectedLegacy&&!analysis.selectedLegacy.parents.includes(analysis.otherRoot?.id));
 const folderHealth={duplicateMarkerCount,wrongDepth:Boolean(wrongDepth),markerCount:duplicateMarkerCount+1};
 if(duplicateMarkerCount)console.warn('Yiyu-tab: duplicate folder markers detected; inspect the bookmarks showing "__YIUS_TAB_MARKER__".');
 if(folderHealth.wrongDepth)console.info('Yiyu-tab: the managed folder is outside Other bookmarks; preserving the user-selected location.');
 await api.storage.local.set({managedFolderId:folder.id,managedFolderInitialized:true,folderHealth,managedFolderLost:created&&saved.managedFolderInitialized?true:false});
 if(saved.managedFolderIdentity!==undefined)await api.storage.local.remove?.('managedFolderIdentity');
 if(saved.managedFolderNameVersion!==undefined)await api.storage.local.remove?.('managedFolderNameVersion');

 return folder;
}
export async function ensureManagedFolder(api=chrome){
 return globalThis.navigator?.locks?navigator.locks.request('yius-tab-managed-folder',()=>ensure(api)):ensure(api);
}
