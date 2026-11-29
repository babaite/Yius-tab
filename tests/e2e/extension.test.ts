import {beforeAll,describe,expect,it} from 'vitest';
import type {Worker} from 'playwright';

declare global {
 interface Window {iconEnterCount:number}
}

const folderURL='https://yius-tab.invalid/marker';
let worker:Worker,extensionId:string;
const extensionURL=(path:string)=>`chrome-extension://${extensionId}/${path.replace(/^\/+/,'')}`;

async function managedFolderId(){
 return worker.evaluate(async markerURL=>{
  const search=await chrome.bookmarks.search({url:markerURL});
  const marker=search[0];
  if(!marker?.parentId)throw new Error('Managed folder marker not found');
  return marker.parentId;
 },folderURL);
}
async function clearSites(){
 const folderId=await managedFolderId();
 await worker.evaluate(async({folderId,markerURL})=>{
  const [folder]=await chrome.bookmarks.getSubTree(folderId);
  const children=folder.children||[];
  for(let start=0;start<children.length;start+=20){
   const batch=children.slice(start,start+20).filter(node=>node.url&&node.url!==markerURL);
   await Promise.allSettled(batch.map(node=>chrome.bookmarks.remove(node.id)));
   await new Promise(resolve=>setTimeout(resolve,0));
  }
 },{folderId,markerURL:folderURL});
}
async function seedSites(count:number,prefix:string){
 const folderId=await managedFolderId();
 return worker.evaluate(async({folderId,count,prefix})=>{
  const nodes:chrome.bookmarks.BookmarkTreeNode[]=[];
  for(let start=0;start<count;start+=20){
   const batch=await Promise.all(Array.from({length:Math.min(20,count-start)},(_,offset)=>chrome.bookmarks.create({parentId:folderId,title:`${prefix} ${start+offset}`,url:'https://example.com/'})));
   nodes.push(...batch);
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  return nodes.map(node=>node.id);
 },{folderId,count,prefix});
}

describe('Yius-tab extension',()=>{
 beforeAll(async()=>{
  worker=await browser.getServiceWorker();
  extensionId=worker.url().match(/chrome-extension:\/\/([^/]+)/)?.[1]||'';
  expect(extensionId).toMatch(/^[a-p]{32}$/);
  let folderId:string|null=null;
  for(let attempt=0;attempt<75&&!folderId;attempt++){
   folderId=await managedFolderId().catch(()=>null);
   if(!folderId)await new Promise(resolve=>setTimeout(resolve,200));
  }
  expect(folderId).not.toBeNull();
 });

 it('renders 500 bookmarks with a bounded virtual DOM',async()=>{
  await clearSites();
  await seedSites(500,'Virtual bookmarks');
  const page=await context.newPage();
  const iconRequests:string[]=[];
  page.on('request',request=>{if(request.url().startsWith('https://example.com/'))iconRequests.push(request.url());});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBeGreaterThan(0);
  expect(await page.locator('.tile .icon .letter').first().textContent()).toBeTruthy();
  expect(await page.locator('.tile .icon img').count()).toBe(0);
  await page.waitForTimeout(300);
  expect(iconRequests).toEqual([]);
  const initial=await page.locator('.tile').count();
  const initialNodes=await page.locator('#grid *').count();
  expect(initial).toBeLessThan(100);
  expect(initialNodes).toBeLessThan(800);
  const slot=page.locator('.tile .icon-slot').first(),icon=page.locator('.tile .icon').first();
  const iconSeparation={
   outerShadow:await slot.evaluate(element=>getComputedStyle(element).boxShadow),
   clip:await slot.evaluate(element=>{const style=getComputedStyle(element);return {transform:style.transform,backface:style.backfaceVisibility};}),
   stroke:await icon.evaluate(element=>{const style=getComputedStyle(element,'::after');return {background:style.backgroundImage,blend:style.mixBlendMode,padding:style.paddingTop,filter:style.filter};})
  };
  expect(iconSeparation.outerShadow).not.toBe('none');
  expect(iconSeparation.clip.transform).not.toBe('none');
  expect(iconSeparation.clip.backface).toBe('hidden');
  expect(iconSeparation.stroke.background).toContain('linear-gradient');
  expect(iconSeparation.stroke.blend).toBe('soft-light');
  expect(iconSeparation.stroke.padding).toBe('1.5px');
  expect(iconSeparation.stroke.filter).toContain('blur');
  await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
  await expect.poll(()=>page.locator('.tile .label').allTextContents()).toContain('Virtual bookmarks 499');
  expect(await page.locator('.tile').count()).toBeLessThan(100);
  const scrolledNodes=await page.locator('#grid *').count();
  expect(scrolledNodes).toBeLessThan(800);
  expect(Math.abs(scrolledNodes-initialNodes)).toBeLessThan(200);
  await page.close();
 });

 it('persists settings and reads them back',async()=>{
  const page=await context.newPage();
  await page.goto(extensionURL('options/index.html'));
  const value='https://icons.example.test/{domain}?size={size}';
  await page.locator('#icon-template').fill(value);
  await page.locator('#icon-template').blur();
  await expect.poll(async()=>page.evaluate(async()=>{
   const {settings}=await chrome.storage.local.get('settings');
   return settings?.iconTemplate;
  })).toBe(value);
  await page.reload();
  await expect.poll(()=>page.locator('#icon-template').inputValue()).toBe(value);
 });

 it('reuses a cached icon without reanimation or a duplicate request',async()=>{
  await clearSites();
  await seedSites(1,`Cached icon ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.evaluate(async()=>{
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('bliphome-icons',2);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
   });
   await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('icons','readwrite');
    transaction.objectStore('icons').put({items:[{glyph:'已',background:'#3676d8',foreground:'#fff',url:'https://example.com/1'}],time:Date.now(),algorithm:4},'https://example.com/');
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error);
   });
  });
  const requests:string[]=[];
  page.on('request',request=>{if(request.url().startsWith('https://example.com/'))requests.push(request.url());});
  await page.addInitScript(()=>{
   window.iconEnterCount=0;
   new MutationObserver(records=>{
    for(const record of records){
     if(record.type==='attributes'&&record.target instanceof Element&&record.target.matches('.icon.icon-incoming'))window.iconEnterCount++;
     for(const node of record.addedNodes){
      if(node instanceof Element&&(node.matches('.icon-incoming')||node.querySelector('.icon-incoming')))window.iconEnterCount++;
     }
    }
   }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  });
  await page.reload();
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.waitForTimeout(500);
  expect(await page.evaluate(()=>window.iconEnterCount)).toBe(0);
  expect(requests).toEqual([]);
  await page.close();
 });

 it('mounts configured tiles only after cached artwork is ready',async()=>{
  await clearSites();
  await seedSites(1,`Prepared icon ${Date.now()}`);
  const page=await context.newPage();
  await page.route('https://example.com/**',route=>void route.abort());
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected a bookmark id');
  const customIconURL='https://example.com/prepared.svg';
  const stored=await page.evaluate(async({bookmarkId,customIconURL})=>{
   const {prefs={}}=await chrome.storage.local.get('prefs');
   prefs[bookmarkId]={appearance:'image',source:customIconURL,scale:100,color:null,offsetX:0,offsetY:0,customized:true};
   await chrome.storage.local.set({prefs});
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('bliphome-icons',2);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
   });
   const blob=new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#3676d8"/><path d="M32 64h64" stroke="white" stroke-width="12"/></svg>'],{type:'image/svg+xml'});
   await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('icons','readwrite');
    transaction.objectStore('icons').put({items:[{blob,vector:true,width:128,height:128,background:'#3676d8',url:customIconURL}],time:Date.now(),algorithm:4},'https://example.com/');
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error);
   });
   return new Promise<boolean>((resolve,reject)=>{
    const request=db.transaction('icons').objectStore('icons').get('https://example.com/');
    request.onsuccess=()=>resolve(Boolean(request.result?.items?.[0]?.blob));
    request.onerror=()=>reject(request.error);
   });
  },{bookmarkId,customIconURL});
  expect(stored).toBe(true);
  await page.close();
  const prepared=await context.newPage();
  await prepared.route('https://example.com/**',route=>void route.abort());
  await prepared.addInitScript(()=>{
   const decode=HTMLImageElement.prototype.decode;
   HTMLImageElement.prototype.decode=function(){
    return new Promise<void>((resolve,reject)=>setTimeout(()=>decode.call(this).then(resolve,reject),600));
   };
  });
  await prepared.goto(extensionURL('newtab/index.html'),{waitUntil:'commit'});
  await prepared.waitForTimeout(250);
  const early=await prepared.evaluate(async()=>({
   tiles:document.querySelectorAll('.tile').length,
   img:Boolean(document.querySelector('.tile img')),
   letter:document.querySelector('.tile .letter')?.textContent||null,
   prefs:(await chrome.storage.local.get('prefs')).prefs||{}
  }));
  expect(early).toMatchObject({tiles:0,img:false,letter:null});
  await expect.poll(()=>prepared.locator('.tile').count(),{timeout:3000}).toBe(1);
  expect(await prepared.locator('.icon-incoming').count()).toBe(0);
  await prepared.close();
 });

 it('keeps an icon frozen after its settings have been saved',async()=>{
  await clearSites();
  await seedSites(1,`Pinned icon ${Date.now()}`);
  const page=await context.newPage();
  const requests:string[]=[];
  await page.route('https://example.com/**',route=>{requests.push(route.request().url());void route.abort();});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected a bookmark id');
  const customIconURL='https://example.com/custom-icon.png';
  await page.evaluate(async({bookmarkId,customIconURL})=>{
   const {prefs={}}=await chrome.storage.local.get('prefs');
   prefs[bookmarkId]={appearance:'image',source:'auto',scale:100,color:null,offsetX:0,offsetY:0,customized:true};
   await chrome.storage.local.set({prefs});
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('bliphome-icons',2);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
   });
   await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('icons','readwrite');
    transaction.objectStore('icons').put({items:[{glyph:'锁',background:'#3676d8',foreground:'#fff',url:customIconURL}],time:1,algorithm:3},'https://example.com/');
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error);
   });
  },{bookmarkId,customIconURL});
  await page.waitForTimeout(500);
  requests.length=0;
  await page.addInitScript(()=>{
   window.iconEnterCount=0;
   new MutationObserver(records=>{
    for(const record of records){
     if(record.type==='attributes'&&record.target instanceof Element&&record.target.matches('.icon.icon-incoming'))window.iconEnterCount++;
     for(const node of record.addedNodes){
      if(node instanceof Element&&(node.matches('.icon-incoming')||node.querySelector('.icon-incoming')))window.iconEnterCount++;
     }
    }
   }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  });
  await page.reload();
  await expect.poll(()=>page.locator('.tile .letter').textContent()).toBe('锁');
  await page.waitForTimeout(500);
  expect(await page.evaluate(()=>window.iconEnterCount)).toBe(0);
  expect(requests).toEqual([]);
  await page.close();
 });

 it('deletes 100 selected bookmarks in the batch UI',async()=>{
  await clearSites();
  await seedSites(101,`Batch delete ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBeGreaterThan(0);
  await page.locator('#grid').click({position:{x:4,y:4},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#batch-bar').getAttribute('class')).toContain('is-visible');
  await expect.poll(()=>page.locator('.tile .bookmark-visual').first().evaluate(element=>getComputedStyle(element).animationName)).toBe('shake');
  await expect.poll(()=>page.locator('.tile .label').first().evaluate(element=>element.closest('.bookmark-visual')!==null)).toBe(true);
  await page.locator('.delete-bookmark').first().hover();
  await expect.poll(()=>page.locator('.delete-bookmark liquid-glass').first().count()).toBe(1);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(()=>page.locator('.tile .bookmark-visual').first().evaluate(element=>getComputedStyle(element).animationName)).toBe('none');
  await expect.poll(()=>page.locator('.tile .icon').first().evaluate(element=>getComputedStyle(element).boxShadow)).not.toBe('none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  const folderId=await managedFolderId();
  await page.locator('.tile').first().click({modifiers:['Alt']});
  await expect.poll(()=>worker.evaluate(async({folderId,markerURL})=>{
   const [folder]=await chrome.bookmarks.getSubTree(folderId);
   return (folder.children||[]).filter(node=>node.url&&node.url!==markerURL).length;
  },{folderId,markerURL:folderURL})).toBe(100);
  let selected=0;
  for(let attempt=0;attempt<140&&selected<100;attempt++){
   const unselected=page.locator('.tile[aria-pressed="false"]');
   if(await unselected.count())await unselected.first().click();
   else{
    await page.evaluate(()=>scrollBy(0,innerHeight*.75));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   }
   selected=Number(await page.locator('#batch-delete').getAttribute('data-count'));
  }
  expect(selected).toBe(100);
  await page.locator('#batch-delete').click();
  await expect.poll(()=>worker.evaluate(async({folderId,markerURL})=>{
   const [folder]=await chrome.bookmarks.getSubTree(folderId);
   return (folder.children||[]).filter(node=>node.url&&node.url!==markerURL).length;
  },{folderId,markerURL:folderURL}),{timeout:30000}).toBe(0);
  await page.close();
 });
});
