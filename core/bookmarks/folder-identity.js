import {FOLDER_MARKER_URL,LEGACY_FOLDER_MARKER_ROOT} from '../config/folder.js';

const EXTENSION_ID=/(?:^|[^a-p])[a-p]{32}(?:[^a-p]|$)/;
export function isExactFolderMarker(node){return node?.url===FOLDER_MARKER_URL;}
export function isLegacyFolderMarker(node){
 const url=node?.url;
 if(typeof url!=='string'||url===FOLDER_MARKER_URL)return false;
 if(url.startsWith(LEGACY_FOLDER_MARKER_ROOT)||url.startsWith('chrome-extension://'))return true;
 return EXTENSION_ID.test(url)&&/(?:yius.?tab|marker|folder)/i.test(url+' '+(node.title||''));
}
export function isFolderMarker(node){return isExactFolderMarker(node)||isLegacyFolderMarker(node);}

function added(node){return Number.isFinite(node?.dateAdded)?node.dateAdded:Number.MAX_SAFE_INTEGER;}
function select(markers){
 return [...markers].sort((a,b)=>a.folderDepth-b.folderDepth||added(a.node)-added(b.node)||String(a.node.id).localeCompare(String(b.node.id)))[0]||null;
}
export function analyzeFolderTree(tree){
 const exact=[],legacy=[],folders=[],seen=new WeakSet();
 const walk=(nodes,parents,depth)=>{
  for(const node of nodes||[]){
   if(!node?.url){
    if(seen.has(node))continue;
    seen.add(node);
    const meta={node,parents,depth};folders.push(meta);
    for(const child of node.children||[]){
     if(isExactFolderMarker(child))exact.push({node:child,folder:node,folderDepth:depth,parents});
     else if(isLegacyFolderMarker(child))legacy.push({node:child,folder:node,folderDepth:depth,parents});
    }
    walk(node.children,[...parents,node.id],depth+1);
   }
  }
 };
 walk(tree,[],0);
 const otherRoot=folders.find(item=>item.node.folderType==='other')?.node||folders.find(item=>item.node.id==='2')?.node||null;
 const selectedExact=select(exact),selectedLegacy=select(legacy),chosen=selectedExact||selectedLegacy;
 const insideOther=(marker)=>Boolean(otherRoot&&marker?.parents.includes(otherRoot.id));
 return {
  folder:selectedExact?.folder||null,
  marker:selectedExact?.node||null,
  markers:exact,
  legacyMarkers:legacy,
  selectedLegacy,
  duplicateMarkerCount:Math.max(0,exact.length-1),
  wrongDepth:Boolean(chosen&&!insideOther(chosen)),
  insideOther:insideOther(chosen),
  otherRoot
 };
}
export function findManagedFolder(tree){return analyzeFolderTree(tree).folder;}
