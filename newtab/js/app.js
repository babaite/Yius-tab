import {installEmptyStateHint} from '../../ui/components/empty-state-hint.js';
import {createDropdown} from '../../ui/components/dropdown.js';
import {createIconEditor} from '../../core/icons/editor.js';
import {motionMs,motionEase} from '../../ui/motion.js';
import {installScrollEffects} from '../../ui/scroll-effects.js';
import {sendRequest} from '../../core/protocol.js';
import {installScrollbars} from './scrollbars.js';
import {ensureManagedFolder,isFolderMarker} from '../../sync/folder.js';
import {createSourceMenu} from './source-menu.js';
import {presentIcon,artworkFingerprint} from './icon-motion.js';
import {createIconAcquisition} from '../../core/icons/acquisition.js';
import {createMissCache} from '../../core/icons/miss-cache.js';
import {appendIconDiagnostic} from '../../core/icons/diagnostics.js';
import {createSyncNotices} from './notices.js';
import {thirdPartyURL} from './settings.js';
import {t,uiError,setText,applyTranslations} from './i18n.js';
import {updateThemeIcons} from './theme.js';
import {cached,store,commit,readRecords,discover,download,localIcon,appStoreMatches,fallbackColor,dbReadMiss,dbStoreMiss,dbPruneMisses} from './icons.js';
import {createColorPicker} from './color-picker.js';
import {computeGridWindow,gridIndexAtPoint,gridPosition} from './virtual-grid.js';
import {concealDeleteControl,showDeleteControl,hideDeleteControl} from './delete-control-motion.js';
import {iconPreferencePinned} from '../../core/icons/policy.js';
import {suggestedBackgroundForImageURL,transparentColor} from './icon-color.js';
import {requestHostAccess,requestIconDiscoveryAccess} from '../../core/net/host-permissions.js';
const $=id=>document.getElementById(id);
const grid=$('grid'),dialog=$('settings');
installEmptyStateHint($('status'),{translate:t});
const actionableSelector='.tile,dialog,button,input,select,textarea,a,[contenteditable="true"],#demo-controls,#demo-show';
const isCanvasTarget=target=>!target?.closest?.(actionableSelector);

document.addEventListener('click',e=>{
 if(dialog.open||e.button!==0||e.ctrlKey||e.metaKey)return;
 if(batchMode&&!e.altKey&&!e.shiftKey){
  if(isCanvasTarget(e.target)){e.preventDefault();toggleBatchMode();}
  return;
 }
 if(e.altKey&&e.shiftKey){if(isCanvasTarget(e.target)){e.preventDefault();toggleBatchMode();}return;}
 if(!e.altKey||e.shiftKey)return;
 if(!isCanvasTarget(e.target))return;
 e.preventDefault();chrome.runtime?.openOptionsPage?.().catch(()=>{});
});

let managedFolderId;
let bookmarks=[],prefs={},order=[],active=null,draft=null,choices=[],loadVersion=0,session=0;
let dialogMessageTimer,cacheHydrated=false,cloudBusy=false,bookmarkTimer,renderVersion=0;
const records=new Map(),artworkVersions=new WeakMap(),objectURLs=new WeakMap(),objectURLValues=new Set();
let iconDiagnostics=[];
const mountedTiles=new Map(),deletingIds=new Set();
let batchMode=false,batchModeExiting=false,virtualMetrics=null,viewportFrame=0,gridVisible=true,initialGridRendered=false,virtualRenderReady=false;
let pendingLayoutAnimation=false;
let colorRequest=0;
const DELETE_ANIMATION_MS=180;
const DRAG_REORDER_MS=motionMs('time-260',260),DRAG_RETURN_MS=motionMs('time-300',300),DRAG_TRAVEL_MAX_MS=motionMs('time-420',420),DRAG_SETTLE_EASE=motionEase('ease-reorder','cubic-bezier(.65,0,.35,1)');
function travelDuration(distance,base){return Math.min(DRAG_TRAVEL_MAX_MS,Math.max(base,distance*.55));}
function blobURL(blob){if(!objectURLs.has(blob)){const url=URL.createObjectURL(blob);objectURLs.set(blob,url);objectURLValues.add(url);}return objectURLs.get(blob);}
addEventListener('pagehide',()=>{for(const url of objectURLValues)URL.revokeObjectURL(url);objectURLValues.clear();});

function sorted(items){const ranks=new Map(order.map((id,i)=>[id,i]));return [...items].sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));}
function defaults(b){return {appearance:'letter',color:null,scale:100,source:'auto',offsetX:0,offsetY:0};}
function pinnedIcon(b){return iconPreferencePinned(prefs[b.id]);}
function selectedItem(p,record){return p.source==='upload'?record?.upload:p.source==='app-store'?record?.appStore:p.source==='third-party'?(record?.thirdParty||record?.items?.[0]):record?.items?.find(i=>i.url===p.source)||record?.items?.[0];}
function icon(b,p=prefs[b.id]||defaults(b),record=records.get(b.url)) {
  const el=document.createElement('span');el.className='icon';
  const selected=selectedItem(p,record);
  el.style.setProperty('--scale-factor',String((p.scale??100)/100));if(selected?.blob){el.style.setProperty('--offset-x',String(p.offsetX||0));el.style.setProperty('--offset-y',String(p.offsetY||0));}
  const letter=p.appearance==='letter'||!selected;
  el.style.setProperty('--tile-bg',p.color||(letter?fallbackColor(b.url):selected.background||'transparent'));
  if(letter||selected?.glyph){
    const text=document.createElement('span');text.className='letter';
    text.textContent=letter?([...b.title.trim()][0]?.toUpperCase()||'?'):selected.glyph;
    el.style.setProperty('--glyph-color',letter?'#ffffff':selected.foreground||'#ffffff');
    if(!letter&&selected.glyph.length>1)el.style.setProperty('--glyph-size','26px');
    el.append(text);
  }else{const img=new Image();img.alt='';img.draggable=false;img.loading='eager';img.decoding='async';img.src=blobURL(selected.blob);el.append(img);}
  return el;
}
function colorInputValue(b,p) {
  const record=records.get(b.url);
  const selected=selectedItem(p,record);
  const automatic=!p.color;
  const value=p.color||(p.appearance==='letter'||!selected?fallbackColor(b.url):selected.background||'#ffffff');

  if(/^#[\da-f]{6}([\da-f]{2})?$/i.test(value))return automatic&&transparentColor(value)?'#ffffff':value;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d');ctx.fillStyle=value;ctx.fillRect(0,0,1,1);
  const channels=[...ctx.getImageData(0,0,1,1).data];if(automatic&&channels[3]<16)return '#ffffff';
  return '#'+channels.slice(0,channels[3]<255?4:3).map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function applyAutoIconColor(token){
 const request=++colorRequest;
 if(!draft)return;
 const selected=selectedItem(draft,{...records.get(active?.url),items:choices});
 if(draft.color||!selected?.blob||!transparentColor(selected.background))return;
 const result=await suggestedBackgroundForImageURL(blobURL(selected.blob));
 if(!result?.color||request!==colorRequest||token!==session||!dialog.open||!draft||draft.color)return;
 draft.color=result.color;syncControls();updatePreview(false);
}
function syncControls() {
  $('appearance').value=draft.appearance;colorPicker.setValue(colorInputValue(active,draft));
  const imageMode=draft.appearance==='image';dropdowns.get('source')?.setDisabled(!imageMode);$('source-row').classList.toggle('is-disabled',!imageMode);
  $('scale').value=draft.scale;$('scale').style.setProperty('--scale-progress',((draft.scale-45)/80*100)+'%');$('scale-value').textContent=draft.scale+'%';dropdowns.get('appearance')?.sync();syncUpload();
}
function createTile(){
 const tile=document.createElement('div');tile.className='tile';tile.tabIndex=0;tile.setAttribute('role','button');tile.draggable=false;
 const visual=document.createElement('span'),slot=document.createElement('span'),label=document.createElement('span');visual.className='bookmark-visual';slot.className='icon-slot';label.className='label';
 const remove=document.createElement('button');remove.type='button';remove.className='delete-bookmark';remove.setAttribute('aria-label','');
 const mark=document.createElement('span');mark.className='delete-bookmark-mark';mark.setAttribute('aria-hidden','true');remove.append(mark);
 visual.append(slot,label);tile.append(visual,remove);
 remove.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const current=bookmarks.find(item=>item.id===tile.dataset.id);if(current)deleteBookmark(current);});
 tile.addEventListener('click',event=>{
  const current=bookmarks.find(item=>item.id===tile.dataset.id);if(!current)return;
  if(batchMode){event.preventDefault();if(event.altKey)deleteBookmark(current);return;}
  if(event.altKey){event.preventDefault();openSettings(current);return;}
  event.preventDefault();navigate(current.url,event.metaKey||event.ctrlKey||event.shiftKey,event.shiftKey);
 });
 tile.addEventListener('auxclick',event=>{const current=bookmarks.find(item=>item.id===tile.dataset.id);if(current&&event.button===1&&!batchMode){event.preventDefault();navigate(current.url,true,false);}});
 tile.addEventListener('keydown',event=>{const current=bookmarks.find(item=>item.id===tile.dataset.id);if(!current||batchMode)return;if(event.altKey&&event.key==='Enter'){event.preventDefault();openSettings(current);}if(event.altKey&&['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();move(current.id,event.key==='ArrowLeft'?-1:1);}if(event.key==='Enter'||event.key===' '){event.preventDefault();navigate(current.url,event.metaKey||event.ctrlKey||event.shiftKey,event.shiftKey);}});
 tile.addEventListener('dragstart',event=>event.preventDefault());
 return tile;
}
function updateTile(tile,b,index,metrics){
 tile.dataset.id=b.id;tile.dataset.index=String(index);tile.title=b.title;tile.setAttribute('aria-label',b.title+t('iconActionHint'));
 tile.querySelector('.label').textContent=b.title;
 const remove=tile.querySelector('.delete-bookmark');remove.setAttribute('aria-label',t('deleteBookmark',{title:b.title}));
 if(tile.classList.contains('drag-placeholder')||!batchMode)concealDeleteControl(remove);
 else if(!batchModeExiting)showDeleteControl(remove);
 const position=gridPosition(index,metrics);tile.style.setProperty('--tile-x',position.x+'px');tile.style.setProperty('--tile-y',position.y+'px');tile.style.setProperty('--shake-delay',(-(index%7)*23)+'ms');
}
function measureGrid(){
 const style=getComputedStyle(grid),rect=grid.getBoundingClientRect();
 return computeGridWindow({
  count:bookmarks.length,gridWidth:grid.clientWidth,gridTop:rect.top+scrollY,
  paddingLeft:parseFloat(style.paddingLeft),paddingRight:parseFloat(style.paddingRight),paddingTop:parseFloat(style.paddingTop),paddingBottom:parseFloat(style.paddingBottom),
  columnGap:parseFloat(style.columnGap),rowGap:parseFloat(style.rowGap),cellWidth:parseFloat(style.getPropertyValue('--grid-cell'))||144,cellHeight:104,
  viewportTop:scrollY,viewportHeight:innerHeight,minHeight:innerHeight
 });
}
async function showArtwork(slot,b,p=prefs[b.id]||defaults(b),record=records.get(b.url),animate=true){
 const version=(artworkVersions.get(slot)||0)+1;artworkVersions.set(slot,version);
 const selected=selectedItem(p,record),content=p.appearance==='letter'||!selected?b.title[0]:selected.blob?await artworkFingerprint(selected.blob):JSON.stringify([selected.glyph,selected.background,selected.foreground]);
 if(artworkVersions.get(slot)!==version)return;
 const key=JSON.stringify([b.title,p,selected?.url,selected?.background,content]),changed=slot.dataset.artwork!==content;slot.dataset.artwork=content;
 return presentIcon(slot,icon(b,p,record),key,{animate:animate&&changed});
}
function redrawIcon(b,animate=false){for(const other of bookmarks.filter(x=>x.url===b.url)){const tile=mountedTiles.get(other.id);if(tile)showArtwork(tile.querySelector('.icon-slot'),other,prefs[other.id]||defaults(other),records.get(other.url),animate);}}
function captureTileRects(tiles=[...mountedTiles.values()]){return new Map(tiles.map(tile=>[tile,tile.getBoundingClientRect()]));}
function animateTileLayout(before,duration=motionMs('time-240',240),easing=motionEase('ease-menu','cubic-bezier(.2,.75,.2,1)'),scaleWithDistance=false){
 if(!before.size||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const [tile,old] of before){
  if(!tile.isConnected||tile.classList.contains('drag-placeholder'))continue;
  const now=tile.getBoundingClientRect(),dx=old.left-now.left,dy=old.top-now.top;
  const distance=Math.hypot(dx,dy);
  if(distance>.5){
   tile.classList.add('is-layout-animating');
   const animation=tile.animate([{translate:`${dx}px ${dy}px`},{translate:'0px 0px'}],{duration:scaleWithDistance?travelDuration(distance,duration):duration,easing});
   animation.finished.catch(()=>{}).finally(()=>tile.classList.remove('is-layout-animating'));
  }
 }
}
async function render({animateLayout=false}={}){
 const version=++renderVersion,animateArtwork=initialGridRendered,previousMetrics=virtualMetrics,metrics=measureGrid();
 const adaptiveTopChanged=Boolean(previousMetrics&&Math.abs(metrics.paddingTop-previousMetrics.paddingTop)>.5);
 const animatePosition=animateLayout||adaptiveTopChanged;
 const layoutBefore=animatePosition?captureTileRects():null;
 if(layoutBefore)for(const tile of layoutBefore.keys())for(const animation of tile.getAnimations())animation.cancel();
 virtualMetrics=metrics;grid.style.height=metrics.height+'px';
 const keep=new Set(bookmarks.slice(metrics.startIndex,metrics.endIndex).map(b=>b.id));if(pointerDrag?.id)keep.add(pointerDrag.id);
 for(const [id,tile] of mountedTiles)if(!keep.has(id)){mountedTiles.delete(id);tile.remove();}
 const artworks=[],deferredTiles=animateArtwork?null:[];
 for(let index=metrics.startIndex;index<metrics.endIndex;index++){
  const b=bookmarks[index];if(!b)continue;let tile=mountedTiles.get(b.id);
  if(!tile){tile=createTile();mountedTiles.set(b.id,tile);}
  updateTile(tile,b,index,metrics);const slot=tile.querySelector('.icon-slot');
  if(!slot.firstElementChild){
   const preferences={...(prefs[b.id]||defaults(b))};
   slot.append(icon(b,animateArtwork?{...preferences,appearance:'letter'}:preferences,animateArtwork?null:records.get(b.url)));
  }
  if(!tile.isConnected){if(deferredTiles)deferredTiles.push(tile);else grid.append(tile);}
  artworks.push([slot,b]);
 }
 if(layoutBefore)animateTileLayout(layoutBefore,adaptiveTopChanged?motionMs('time-340',340):motionMs('time-240',240),adaptiveTopChanged?motionEase('ease-reorder','cubic-bezier(.65,0,.35,1)'):motionEase('ease-menu','cubic-bezier(.2,.75,.2,1)'));
 if(version!==renderVersion)return;
 const fits=metrics.height<=innerHeight;document.documentElement.classList.toggle('grid-fits',fits);if(fits&&scrollY)scrollTo(0,0);
 await Promise.all(artworks.map(([slot,b])=>showArtwork(slot,b,prefs[b.id]||defaults(b),records.get(b.url),animateArtwork)));
 if(version!==renderVersion)return;
 if(deferredTiles)for(const tile of deferredTiles)grid.append(tile);
 if(artworks.length)initialGridRendered=true;
}
async function navigate(url,newTab=false,active=false){try{if(newTab)await chrome.tabs.create({url,active});else await chrome.tabs.update({url});}catch{setText('status','openFailed');}}
function animateOrder(ids,{metrics=null,duration=motionMs('time-240',240),easing=motionEase('ease-menu','cubic-bezier(.2,.75,.2,1)'),scaleWithDistance=false}={}) {
  const tiles=[...mountedTiles.values()],before=captureTileRects(tiles);
  for(const el of tiles)for(const animation of el.getAnimations())animation.cancel();
  const map=new Map(bookmarks.map(b=>[b.id,b]));bookmarks=ids.map(id=>map.get(id)).filter(Boolean);
  const nextMetrics=metrics||measureGrid();virtualMetrics=nextMetrics;grid.style.height=nextMetrics.height+'px';
  const positions=new Map(bookmarks.map((b,index)=>[b.id,index]));
  for(const [id,tile]of mountedTiles){const index=positions.get(id);if(index===undefined)continue;const b=bookmarks[index];updateTile(tile,b,index,nextMetrics);}
  animateTileLayout(before,duration,easing,scaleWithDistance);
}
async function saveOrder(ids){order=[...ids];animateOrder(ids);try{await chrome.storage.local.set({order});}catch{setText('status','orderFailed');}}
let pointerDrag=null,suppressDragClick=false;
document.addEventListener('click',e=>{if(suppressDragClick){e.preventDefault();e.stopImmediatePropagation();suppressDragClick=false;}},true);
grid.addEventListener('pointerdown',e=>{
  suppressDragClick=false;
  if(e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.pointerType==='touch')return;
  const tile=e.target.closest('.tile');if(!tile)return;suppressDragClick=false;
  const rect=tile.getBoundingClientRect(),gridRect=grid.getBoundingClientRect();pointerDrag={tile,id:tile.dataset.id,pointer:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top,gridLeft:gridRect.left,gridTop:gridRect.top,startScrollY:scrollY,original:bookmarks.map(b=>b.id),active:false,frame:0};
});
function dragFrame() {
  const d=pointerDrag;if(!d?.active)return;
  const now=performance.now(),dt=Math.min(32,now-(d.lastFrame||now));d.lastFrame=now;
  const edge=64,viewport=innerHeight;
  const speed=d.y<edge?-Math.min(16,(edge-d.y)/4):d.y>viewport-edge?Math.min(16,(d.y-viewport+edge)/4):0;
  if(speed)scrollBy(0,speed);
  const gridTop=d.gridTop-(scrollY-d.startScrollY),nearest=gridIndexAtPoint(d.x-d.gridLeft,d.y-gridTop,virtualMetrics);
  const ids=bookmarks.map(b=>b.id),from=ids.indexOf(d.id);
  if(nearest>=0&&nearest!==from){ids.splice(from,1);ids.splice(nearest,0,d.id);animateOrder(ids,{metrics:virtualMetrics,duration:DRAG_REORDER_MS,easing:DRAG_SETTLE_EASE,scaleWithDistance:true});}
  const targetX=d.x-d.offsetX,targetY=d.y-d.offsetY,alpha=1-Math.exp(-dt/6);
  d.visualX+=(targetX-d.visualX)*alpha;d.visualY+=(targetY-d.visualY)*alpha;
  if(Math.abs(targetX-d.visualX)<.01)d.visualX=targetX;
  if(Math.abs(targetY-d.visualY)<.01)d.visualY=targetY;
  d.ghost.style.transform=`translate3d(${d.visualX}px,${d.visualY}px,0)`;
  d.frame=requestAnimationFrame(dragFrame);
}
addEventListener('pointermove',e=>{
  const d=pointerDrag;if(!d||d.pointer!==e.pointerId)return;d.x=e.clientX;d.y=e.clientY;
  if(!d.active&&Math.hypot(d.x-d.startX,d.y-d.startY)>6){
    d.active=true;suppressDragClick=true;d.tile.setPointerCapture(e.pointerId);
    d.ghost=d.tile.cloneNode(true);d.ghost.removeAttribute('data-id');d.ghost.removeAttribute('href');d.ghost.setAttribute('aria-hidden','true');d.ghost.classList.add('drag-ghost');d.ghost.classList.toggle('drag-delete-ghost',batchMode);
    d.visualX=d.x-d.offsetX;d.visualY=d.y-d.offsetY;d.lastFrame=performance.now();
    d.ghost.style.transform=`translate3d(${d.visualX}px,${d.visualY}px,0)`;
    document.body.append(d.ghost);concealDeleteControl(d.tile.querySelector('.delete-bookmark'));
    if(batchMode)hideDeleteControl(d.ghost.querySelector('.delete-bookmark'));
    d.tile.classList.add('drag-placeholder');document.body.classList.add('drag-active');
    d.frame=requestAnimationFrame(dragFrame);
  }
  if(d.active)e.preventDefault();
},{passive:false});
addEventListener('pointerrawupdate',e=>{
 const d=pointerDrag;if(!d?.active||d.pointer!==e.pointerId)return;
 d.x=e.clientX;d.y=e.clientY;
},{passive:true});
function finishDrag(cancel=false) {
  const d=pointerDrag;if(!d)return;pointerDrag=null;
  if(d.active){cancelAnimationFrame(d.frame);document.body.classList.remove('drag-active');
    if(d.tile.hasPointerCapture(d.pointer))d.tile.releasePointerCapture(d.pointer);
    if(cancel)animateOrder(d.original);else saveOrder(bookmarks.map(b=>b.id));
    d.ghost.classList.add('drag-settling');
    const reveal=()=>{
      d.ghost.remove();d.tile.classList.remove('drag-placeholder');
      if(batchMode&&!batchModeExiting)showDeleteControl(d.tile.querySelector('.delete-bookmark'));
    };
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){reveal();return;}
    const target=d.tile.getBoundingClientRect();
    const returnDistance=Math.hypot(target.left-d.visualX,target.top-d.visualY),returnDuration=travelDuration(returnDistance,DRAG_RETURN_MS);
    d.ghost.animate([{transform:d.ghost.style.transform},{transform:`translate(${target.left}px,${target.top}px)`}],{duration:returnDuration,easing:DRAG_SETTLE_EASE,fill:'forwards'}).finished.catch(()=>{}).finally(reveal);
  }
}
addEventListener('pointerup',()=>finishDrag());addEventListener('pointercancel',()=>finishDrag(true));
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(pointerDrag){e.preventDefault();finishDrag(true);}else if(batchMode){e.preventDefault();toggleBatchMode();}});
addEventListener('blur',()=>finishDrag(true));
function move(id,delta){const ids=bookmarks.map(b=>b.id),i=ids.indexOf(id),j=i+delta;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];saveOrder(ids).then(()=>mountedTiles.get(id)?.focus());}
function toggleBatchMode(){
 if(batchModeExiting)return;
 if(!batchMode){
  batchMode=true;grid.classList.add('batch-mode');grid.setAttribute('aria-label',t('batchModeHint'));
  for(const tile of mountedTiles.values())showDeleteControl(tile.querySelector('.delete-bookmark'));
  return;
 }
 batchModeExiting=true;grid.classList.add('batch-mode-exiting');
 for(const tile of mountedTiles.values())hideDeleteControl(tile.querySelector('.delete-bookmark'));
 setTimeout(()=>{batchMode=false;batchModeExiting=false;grid.classList.remove('batch-mode','batch-mode-exiting');grid.setAttribute('aria-label',t('gridLabel'));},190);
}
async function deleteBookmark(item){
 if(!item||deletingIds.has(item.id)||!bookmarks.some(bookmark=>bookmark.id===item.id))return;
 deletingIds.add(item.id);setText('status',null);
 const tile=mountedTiles.get(item.id);tile?.classList.add('is-deleting');
 if(tile)await new Promise(resolve=>setTimeout(resolve,DELETE_ANIMATION_MS));
 try{
  await chrome.bookmarks.remove(item.id);
  bookmarks=bookmarks.filter(bookmark=>bookmark.id!==item.id);
  tile?.remove();mountedTiles.delete(item.id);void render();
  if(batchMode)toggleBatchMode();
  await load({refreshRecords:true});
 }catch{
  await load({refreshRecords:true});
  setText('status','deleteFailed');
 }finally{deletingIds.delete(item.id);}
}
const missCache=createMissCache({read:dbReadMiss,write:dbStoreMiss,prune:dbPruneMisses});
missCache.prune().catch(()=>{});
function recordIconDiagnostic(entry){iconDiagnostics=appendIconDiagnostic(iconDiagnostics,entry);console.warn('Yius-tab icon diagnostic',entry);chrome.storage.local.set({iconDiagnostics}).catch(()=>{});}
const acquisitionService=createIconAcquisition({records,cached,store,discover,download,appStoreMatches,thirdPartyURL,uiError,getSource:b=>prefs[b.id]?.source||'auto',onRecord:b=>redrawIcon(b,!pinnedIcon(b)),onDiagnostic:recordIconDiagnostic,missCache});
const {getRecord,whenIdle}=acquisitionService;
const iconEditor=createIconEditor({records,store,localIcon});

async function load({refreshRecords=false}={}){const v=++loadVersion;try{
 const folder=await ensureManagedFolder();if(v!==loadVersion)return;bookmarks=sorted((folder?.children||[]).filter(n=>n.url&&!isFolderMarker(n)));
 if(!cacheHydrated||refreshRecords){const all=await readRecords().catch(()=>[]);if(v!==loadVersion)return;for(const {key,value}of all)records.set(key,value);cacheHydrated=true;}
 setText('status',!folder?'missingFolder':!bookmarks.length?'emptyFolder':null);await render();if(v!==loadVersion)return;
 virtualRenderReady=true;
 }catch{setText('status','bookmarksFailed');}}
async function refreshFromSync(){pendingSyncRefresh=false;const saved=await chrome.storage.local.get(['prefs','order','managedFolderId']);managedFolderId=saved.managedFolderId;prefs=saved.prefs||{};order=saved.order||[];await load({refreshRecords:true});}
function bookmarkReload(){clearTimeout(bookmarkTimer);if(cloudBusy){pendingSyncRefresh=true;return;}bookmarkTimer=setTimeout(()=>load(),80);}

const dropdowns=new Map();

createDropdown('appearance',{dialog,dropdowns});dropdowns.set('source',createSourceMenu({select:$('source'),dialog,current:()=>draft?.source||'auto',loadCandidates:loadSourceCandidates,onSelect:chooseSource,beforeOpen:()=>dropdowns.get('appearance')?.close(),ensureAccess:async kind=>{
 if(kind==='website')return requestIconDiscoveryAccess();
 return true;
}}));
const colorPicker=createColorPicker({input:$('color'),trigger:$('color-swatch'),panel:$('color-panel'),onChange:()=>{$('color').dispatchEvent(new Event('input',{bubbles:true}));}});
function syncUpload(){const enabled=draft?.appearance==='image'&&draft.source==='upload';$('upload').disabled=!enabled;$('upload-button').disabled=!enabled;$('upload-row').classList.toggle('is-disabled',!enabled);}
const previewAlpha=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
function updatePreview(animate=true){if(!active)return;const tile=icon(active,draft,{...records.get(active.url),items:choices});$('preview-art').classList.add('icon-slot');showArtwork($('preview-art'),active,draft,{...records.get(active.url),items:choices},animate);previewAlpha.clearRect(0,0,1,1);previewAlpha.fillStyle=tile.style.getPropertyValue('--tile-bg');previewAlpha.fillRect(0,0,1,1);$('preview').classList.toggle('is-transparent',previewAlpha.getImageData(0,0,1,1).data[3]===0);const movable=Boolean(selectedItem(draft,{...records.get(active.url),items:choices})?.blob);$('preview').classList.toggle('can-position',movable);}
let imageDrag=null;
$('preview').addEventListener('pointerdown',e=>{
  if(e.button!==0||!draft||!selectedItem(draft,{...records.get(active?.url),items:choices})?.blob||$('preview').classList.contains('is-loading'))return;
  e.preventDefault();const rect=$('preview').getBoundingClientRect();imageDrag={id:e.pointerId,x:e.clientX,y:e.clientY,offsetX:draft.offsetX||0,offsetY:draft.offsetY||0,width:rect.width,height:rect.height};$('preview').setPointerCapture(e.pointerId);$('preview').classList.add('positioning');$('preview').classList.remove('is-snapped');
});
$('preview').addEventListener('pointermove',e=>{if(!imageDrag||imageDrag.id!==e.pointerId||!draft)return;let x=Math.max(-100,Math.min(100,imageDrag.offsetX+(e.clientX-imageDrag.x)/imageDrag.width*100)),y=Math.max(-100,Math.min(100,imageDrag.offsetY+(e.clientY-imageDrag.y)/imageDrag.height*100));const snap=(e.metaKey||e.ctrlKey)&&Math.abs(x)<7&&Math.abs(y)<7;if(snap)x=y=0;draft.offsetX=x;draft.offsetY=y;$('preview').classList.toggle('is-snapped',snap);const tile=$('preview-art').firstElementChild;if(tile){tile.style.setProperty('--offset-x',String(x));tile.style.setProperty('--offset-y',String(y));}});
function finishImageDrag(){imageDrag=null;$('preview').classList.remove('positioning','is-snapped');}
$('preview').addEventListener('pointerup',finishImageDrag);$('preview').addEventListener('pointercancel',finishImageDrag);
function fillSources(){
 const select=$('source');select.replaceChildren(...[['bestQuality','auto'],['candidateIcon','website'],['thirdParty','third-party'],['appStore','app-store'],['localImage','upload']].map(([key,value])=>new Option(t(key),value)));
 dropdowns.get('source').sync();syncUpload();
}
async function loadSourceCandidates(kind){
 const site=active,token=session;if(!site)return [];
 const record=await getRecord(site,true,kind==='website'?'auto':kind);if(token!==session||active!==site)return [];
 if(kind==='website'){choices=record.items||[];return choices;}
 if(kind==='third-party')return record.thirdParty?[{...record.thirdParty,selected:draft.source==='third-party'}]:[];
 const matches=record.appStoreMatches?.length?record.appStoreMatches:[{url:record.appStore?.url,name:record.appStore?.appName}];const items=new Array(matches.length);let index=0;
 await Promise.all(Array.from({length:Math.min(3,matches.length)},async()=>{while(index<matches.length){const at=index++,match=matches[at];try{const item=match.url===record.appStore?.url?record.appStore:await download(match.url);items[at]={...item,appName:match.name||record.appStore?.appName,region:match.region,regions:match.regions,selected:match.url===record.appStore?.url&&draft?.source==='app-store',type:'App Store'};}catch{}}}));
 return items.filter(Boolean);
}
async function chooseSource(kind,item){
 if(!active||!draft)return;const token=session;
 const access=kind==='website'||kind==='auto'?requestIconDiscoveryAccess():true;
 if(!await access)throw uiError('hostPermission');
 if(kind==='app-store'&&item)await iconEditor.selectAppStore(active,item);
 if(token!==session||!draft)return;
 draft.source=kind==='website'?item.url:kind;draft.appearance='image';draft.color=null;setDialogStatus(null);fillSources();syncControls();updatePreview();void applyAutoIconColor(token);
 if(kind==='auto')acquire(()=>getRecord(active,true,'auto'),record=>{choices=record.items||[];});
}
let acquisition=0,loadingTimer=0,loadingStarted=0;
function setLoading(loading){
  clearTimeout(loadingTimer);
  if(loading){dialog.querySelector('.save-button').disabled=true;loadingStarted=performance.now();$('preview').classList.add('is-loading');$('preview').setAttribute('aria-busy','true');setText('icon-loading-status','loadingIcon');}
  else {const finish=()=>{dialog.querySelector('.save-button').disabled=false;$('preview').classList.remove('is-loading');$('preview').setAttribute('aria-busy','false');setText('icon-loading-status',null);};loadingTimer=setTimeout(finish,Math.max(0,280-(performance.now()-loadingStarted)));}
}
async function acquire(task,apply){
  const request=++acquisition,token=session;setLoading(true);setDialogStatus(null);
  try{const result=await task();if(request!==acquisition||token!==session||!dialog.open)return;apply(result);fillSources();syncControls();updatePreview();void applyAutoIconColor(token);}
  catch(error){if(request===acquisition&&token===session)setDialogStatus(error.uiKey||'fetchFailed',error.uiParams||{});}
  finally{if(request===acquisition&&token===session)setLoading(false);}
}
let settingsClosing=false,pendingSyncRefresh=false;
function closeSettings(){
  if(!dialog.open||settingsClosing)return;settingsClosing=true;session++;acquisition++;dialog.classList.add('is-closing');
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:motionMs('time-160',160);
  const fade=dialog.animate([{opacity:getComputedStyle(dialog).opacity},{opacity:0}],{duration,easing:'ease-out',fill:'forwards'});
  fade.finished.catch(()=>{}).finally(()=>{dialog.close();fade.cancel();dialog.classList.remove('is-closing');settingsClosing=false;});
}
async function openSettings(b){
  if(settingsClosing)return;
  active=b;draft={...defaults(b),...prefs[b.id]};const discover=!pinnedIcon(b)&&draft.appearance!=='letter',access=discover?requestIconDiscoveryAccess():Promise.resolve(true);choices=records.get(b.url)?.items||[];session++;
  colorPicker.close(true);for(const control of dropdowns.values())control.close();
  $('reset').textContent=t('resetButton');$('reset').disabled=false;$('reset').classList.remove('reset-done');$('site-name').textContent=b.title;syncControls();$('upload').value='';setDialogStatus(null);fillSources();updatePreview(false);dialog.classList.remove('is-closing');document.documentElement.classList.add('modal-open');dialog.showModal();dialog.scrollTop=0;dialog.animate([{opacity:0},{opacity:1}],{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:motionMs('time-180',180),easing:'ease-out'});void applyAutoIconColor(session);

  if(discover&&await access){const token=session,initialRecord=records.get(b.url);getRecord(b,false,draft.source).then(record=>{if(token!==session||active!==b||!dialog.open||record===initialRecord)return;choices=record?.items||[];fillSources();updatePreview();void applyAutoIconColor(token);}).catch(()=>{});}

}
let backdropPress=null;
document.addEventListener('pointerdown',e=>{if(!dialog.open)return;const rect=dialog.getBoundingClientRect(),outside=e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom;backdropPress={id:e.pointerId,outside,blocked:colorPicker.isOpen()||[...dropdowns.values()].some(c=>c.isOpen?.())||Boolean(dialog.querySelector('.select-menu:not([hidden])'))};},true);
document.addEventListener('pointerup',e=>{const press=backdropPress;backdropPress=null;if(!press||press.id!==e.pointerId||!press.outside||press.blocked)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSettings();});
$('close').onclick=closeSettings;
dialog.addEventListener('cancel',e=>{e.preventDefault();if(colorPicker.isOpen()){colorPicker.close();return;}if(dialog.querySelector('.select-menu:not([hidden])')){for(const control of dropdowns.values())control.close();return;}closeSettings();});
dialog.addEventListener('close',()=>{document.documentElement.classList.remove('modal-open');colorPicker.close(true);finishImageDrag();session++;acquisition++;clearTimeout(loadingTimer);$('preview').classList.remove('is-loading');$('preview').setAttribute('aria-busy','false');dialog.querySelector('.save-button').disabled=false;for(const control of dropdowns.values())control.close();active=null;if(pendingSyncRefresh)refreshFromSync();});
for(const key of ['appearance','color','scale'])$(key).addEventListener('input',()=>{if(!draft)return;draft[key]=key==='scale'?Number($(key).value):$(key).value;if(key==='color')draft.customColor=true;syncControls();updatePreview();});
$('source').addEventListener('input',async()=>{
  if(!draft)return;if($('source').value==='website'){dropdowns.get('source').browse('website');return;}acquisition++;setLoading(false);draft.source=$('source').value;setDialogStatus(null);syncControls();if(!['third-party','auto','app-store'].includes(draft.source))updatePreview();
  const b=active;
  if(['third-party','auto','app-store'].includes(draft.source))await acquire(()=>getRecord(b,true,draft.source),record=>{choices=record?.items||[];});
});
$('upload-button').onclick=()=>{if(draft?.source==='upload')$('upload').click();};
$('upload').onchange=async()=>{
  const file=$('upload').files[0],b=active;if(!file||draft?.source!=='upload')return;
  await acquire(()=>iconEditor.importImage(b,file),()=>{draft.source='upload';draft.appearance='image';draft.offsetX=draft.offsetY=0;setDialogStatus('imageLoaded');});
};
$('reset').onclick=async()=>{
  const button=$('reset'),b=active,token=session;button.disabled=true;button.classList.remove('reset-done');button.textContent=t('resetting');
  draft=defaults(b);colorPicker.close();syncControls();fillSources();updatePreview();
  choices=[];
  if(token!==session){button.disabled=false;button.textContent=t('resetButton');return;}
  button.disabled=false;button.textContent=t('resetDone');button.classList.add('reset-done');setDialogStatus(null);
  setTimeout(()=>{if(token===session){button.textContent=t('resetButton');button.classList.remove('reset-done');}},1600);
};
$('form').onsubmit=async e=>{e.preventDefault();const b=active,next={...prefs,[b.id]:{...draft,customized:true}};try{await whenIdle(b.url);const iconRecord=records.get(b.url);if(iconRecord){const committed=await commit(b.url,iconRecord);records.set(b.url,committed);}await chrome.storage.local.set({prefs:next});prefs=next;redrawIcon(b,true);closeSettings();}catch{setDialogStatus('saveFailed');}};
installScrollEffects(document.querySelector('.top-blur'));
function requestVirtualRender({animateLayout=false}={}){
 if(animateLayout)pendingLayoutAnimation=true;
 if(!virtualRenderReady||!gridVisible||viewportFrame)return;
 viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;const animate=pendingLayoutAnimation;pendingLayoutAnimation=false;void render({animateLayout:animate});});
}
const gridVisibilityObserver=new IntersectionObserver(entries=>{gridVisible=entries.some(entry=>entry.isIntersecting);if(gridVisible)requestVirtualRender();},{rootMargin:'280px'});
gridVisibilityObserver.observe(grid);
addEventListener('scroll',requestVirtualRender,{passive:true});
addEventListener('resize',()=>requestVirtualRender({animateLayout:true}));
applyTranslations();updateThemeIcons();const syncNoticeUI=createSyncNotices({api:chrome});
addEventListener('yiu-languagechange',()=>{
  applyTranslations();render();colorPicker.refreshLocale();
  if(active){fillSources();syncControls();updatePreview();$('reset').textContent=t($('reset').classList.contains('reset-done')?'resetDone':$('reset').disabled?'resetting':'resetButton');}
});
try{const saved=await chrome.storage.local.get(['prefs','order','syncStatus','managedFolderId','iconDiagnostics']);managedFolderId=saved.managedFolderId;cloudBusy=['checking','syncing'].includes(saved.syncStatus?.state);prefs=saved.prefs||{};iconDiagnostics=Array.isArray(saved.iconDiagnostics)?saved.iconDiagnostics.slice(-50):[];for(const value of Object.values(prefs))if(value.color==='#ffffff'&&!value.customColor)value.color=null;order=saved.order||[];for(const event of ['onCreated','onRemoved','onChanged','onMoved','onChildrenReordered'])chrome.bookmarks[event].addListener(bookmarkReload);chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;if(changes.syncStatus)cloudBusy=['checking','syncing'].includes(changes.syncStatus.newValue?.state);if(changes.restoreRevision){if(dialog.open)pendingSyncRefresh=true;else refreshFromSync();return;}if(changes.syncRevision){if(dialog.open){prefs=changes.prefs?.newValue||prefs;order=changes.order?.newValue||order;pendingSyncRefresh=true;return;}refreshFromSync();return;}if(changes.settings&&changes.settings.newValue?.iconTemplate!==changes.settings.oldValue?.iconTemplate)load();if(changes.prefs){prefs=changes.prefs.newValue||{};render();}if(changes.order){const next=changes.order.newValue||[];if(JSON.stringify(next)!==JSON.stringify(order)){order=next;animateOrder(sorted(bookmarks).map(b=>b.id));}}});await load();}catch{setText('status','extensionOnly');}

function checkCloudSync(){if(globalThis.chrome?.runtime?.id)sendRequest(chrome,'yiu-sync-check').catch(()=>{});}
addEventListener('online',checkCloudSync);checkCloudSync();

function setDialogStatus(key,params={}){
 const el=document.getElementById('dialog-status');clearTimeout(dialogMessageTimer);
 if(!key){el.classList.remove('has-message');dialogMessageTimer=setTimeout(()=>setText('dialog-status',null),140);return;}
 setText('dialog-status',key,params);requestAnimationFrame(()=>el.classList.add('has-message'));
}

addEventListener('online',()=>{for(const record of records.values()){record.siteRetryAfter=0;record.thirdPartyRetryAfter=0;}load();});

installScrollbars();
