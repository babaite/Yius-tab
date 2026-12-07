import {beforeAll,describe,expect,it} from 'vitest';
import type {Page,Worker} from 'playwright';

declare global {
 interface Window {
  iconEnterCount:number;
  layoutMotionCount:number;
  deleteMotionEvents:Array<{from:string;to:string;duration?:number;easing?:string}>;
 }
}

const folderURL='https://yius-tab.invalid/marker';
let worker:Worker,extensionId:string;
const extensionURL=(path:string)=>`chrome-extension://${extensionId}/${path.replace(/^\/+/,'')}`;
type FrameCadence={average:number;median:number;p95:number;max:number;estimatedHz:number};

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
async function sampleFrameCadence(page:Page,frames=45){
 return page.evaluate<FrameCadence,number>(frameCount=>new Promise(resolve=>{
  const intervals:number[]=[];
  let previous=0;
  const tick=(time:number)=>{
   if(previous)intervals.push(time-previous);
   previous=time;
   if(intervals.length<frameCount){requestAnimationFrame(tick);return;}
   const sorted=[...intervals].sort((a,b)=>a-b),at=ratio=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*ratio))];
   resolve({average:intervals.reduce((sum,value)=>sum+value,0)/intervals.length,median:at(.5),p95:at(.95),max:sorted[sorted.length-1],estimatedHz:1000/at(.5)});
  };
  requestAnimationFrame(tick);
 }),frames);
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
   border:await icon.evaluate(element=>{
    const style=getComputedStyle(element);
    return {width:style.borderTopWidth,style:style.borderTopStyle,outline:style.outlineStyle,before:getComputedStyle(element,'::before').content,after:getComputedStyle(element,'::after').content};
   })
  };
  const corner=await slot.evaluate(element=>{const style=getComputedStyle(element);return {shape:style.getPropertyValue('corner-shape'),innerOverflow:getComputedStyle(element.firstElementChild!).overflow};});
  expect(iconSeparation.outerShadow).not.toBe('none');
  expect(iconSeparation.clip.transform).not.toBe('none');
  expect(iconSeparation.clip.backface).toBe('hidden');
  expect(iconSeparation.border.width).toBe('0px');
  expect(iconSeparation.border.style).toBe('none');
  expect(iconSeparation.border.outline).toBe('none');
  expect(iconSeparation.border.before).toBe('none');
  expect(iconSeparation.border.after).toBe('none');
  expect(corner.shape).toBe('superellipse(2)');
  expect(corner.innerOverflow).toBe('visible');
  await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
  await expect.poll(()=>page.locator('.tile .label').allTextContents()).toContain('Virtual bookmarks 499');
  expect(await page.locator('.tile').count()).toBeLessThan(100);
  const scrolledNodes=await page.locator('#grid *').count();
  expect(scrolledNodes).toBeLessThan(800);
  expect(Math.abs(scrolledNodes-initialNodes)).toBeLessThan(200);
  await page.close();
 });

 it('keeps the first-run hint on one line when space allows and wraps adaptively',async()=>{
  await clearSites();
  const page=await context.newPage();
  await page.setViewportSize({width:1440,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  const status=page.locator('.empty-state-hint #status');
  await status.waitFor({state:'visible'});
 expect(await page.locator('.shortcut-hint').count()).toBe(3);
 expect(await page.locator('.shortcut-hint').nth(2).locator('kbd').count()).toBe(2);
 expect(await page.locator('.shortcut-hint').nth(2).locator('kbd').nth(1).evaluate(element=>({text:element.textContent,radius:getComputedStyle(element).borderRadius}))).toEqual({text:process.platform==='darwin'?'⇧':'Shift',radius:'5px'});
  const desktop=await status.evaluate(element=>({rect:element.getBoundingClientRect().toJSON(),lineHeight:parseFloat(getComputedStyle(element).lineHeight)}));
  expect(desktop.rect.height).toBeLessThanOrEqual(desktop.lineHeight*1.5);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const mobile=await status.evaluate(element=>({rect:element.getBoundingClientRect().toJSON(),lineHeight:parseFloat(getComputedStyle(element).lineHeight)}));
  expect(mobile.rect.width).toBeLessThanOrEqual(390-40);
  expect(mobile.rect.height).toBeGreaterThan(mobile.lineHeight*1.5);
  await page.close();
 });

 it('centers a sparse grid and progressively moves it toward the standard top layout',async()=>{
  await clearSites();
  await seedSites(2,`Centered grid ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(2);
  const firstRowTop=()=>page.locator('.tile').first().evaluate(element=>parseFloat(element.style.getPropertyValue('--tile-y')));
  expect(await firstRowTop()).toBe(398);
  await seedSites(16,`Centered grid row 2 ${Date.now()}`);
  await expect.poll(firstRowTop).toBe(238);
  await seedSites(24,`Centered grid overflow ${Date.now()}`);
  await expect.poll(firstRowTop).toBe(112);
  await page.close();
 });

 it('sets the themed favicon before load and follows theme changes',async()=>{
  const page=await context.newPage();
  await page.emulateMedia({colorScheme:'light'});
  await page.goto(extensionURL('newtab/index.html'));
  const favicon=()=>page.locator('#tab-favicon').evaluate(link=>({href:(link as HTMLLinkElement).getAttribute('href'),type:(link as HTMLLinkElement).type,count:document.querySelectorAll('link[rel~="icon"]').length,theme:document.documentElement.dataset.iconTheme}));
  expect(await favicon()).toEqual({href:'../icon/earth32.png',type:'image/png',count:1,theme:'earth'});
  expect(await page.evaluate(()=>chrome.runtime.getManifest().icons)).toEqual({16:'icon/transition16.png',32:'icon/transition32.png',48:'icon/icon48.png',128:'icon/icon128.png',256:'icon/icon256.png'});
  expect(await page.evaluate(()=>chrome.runtime.getManifest().action?.default_icon)).toEqual({16:'icon/icon16.png',32:'icon/icon32.png',48:'icon/icon48.png',128:'icon/icon128.png'});
  const permissions=await page.evaluate(()=>{const manifest=chrome.runtime.getManifest() as chrome.runtime.ManifestV3;return {hosts:manifest.host_permissions,optional:manifest.optional_host_permissions};});
  expect(permissions.hosts).toEqual(['https://www.google.com/s2/favicons/*','https://itunes.apple.com/*','https://a.favicon.im/*']);
  expect(permissions.optional).toEqual(['https://*/*','http://*/*']);
  expect(await page.evaluate(async()=>{
   const bitmap=await createImageBitmap(await (await fetch(chrome.runtime.getURL('icon/transition32.png'))).blob());
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
   const context=canvas.getContext('2d')!;context.drawImage(bitmap,0,0);
   const data=context.getImageData(0,0,canvas.width,canvas.height).data;
   let maximumAlpha=0;for(let index=3;index<data.length;index+=4)maximumAlpha=Math.max(maximumAlpha,data[index]);
   return maximumAlpha;
  })).toBe(0);
  await page.emulateMedia({colorScheme:'dark'});
  await expect.poll(()=>page.locator('#tab-favicon').getAttribute('href')).toBe('../icon/moon32.png');
  expect(await favicon()).toEqual({href:'../icon/moon32.png',type:'image/png',count:1,theme:'moon'});
  await page.emulateMedia({colorScheme:'light'});
  await expect.poll(()=>page.locator('#tab-favicon').getAttribute('href')).toBe('../icon/earth32.png');
  expect(await page.locator('#tab-favicon').getAttribute('href')).not.toContain('tab.svg');
  await page.close();
 });

 it('opens the source menu without a page error',async()=>{
  await clearSites();
  await seedSites(1,`Source menu ${Date.now()}`);
  const page=await context.newPage();
  const errors:string[]=[],warnings:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='warning')warnings.push(message.text());});
  await page.route('https://itunes.apple.com/**',async route=>{await new Promise(resolve=>setTimeout(resolve,120));await route.fulfill({status:200,contentType:'application/json',body:'{"results":[]}'});});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(true);
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await expect.poll(()=>page.locator('#source-trigger').isEnabled()).toBe(true);
  await page.locator('#source-trigger').click();
  await expect.poll(()=>page.locator('#source-menu').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#source-menu [data-source="app-store"]').click();
  expect(await page.locator('#source-menu [data-source="app-store"]').evaluate(element=>element.classList.contains('is-loading'))).toBe(false);
  expect(await page.locator('#source-submenu .source-empty.is-loading').count()).toBe(1);
  expect(await page.locator('#source-submenu .source-empty').textContent()).toBe('');
  await expect.poll(()=>page.locator('#source-submenu .source-empty').textContent()).toContain('App Store');
  expect(warnings.filter(message=>message.includes('Yius-tab icon candidate discovery failed'))).toEqual([]);
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
  await page.close();
 });

 it('switches appearances repeatedly and disables sources in letter mode',async()=>{
  await clearSites();
  await seedSites(1,`Appearance mode ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(1).click();
  await expect.poll(()=>page.locator('#source-trigger').isDisabled()).toBe(true);
  expect(await page.locator('#source').isDisabled()).toBe(true);
  expect(await page.locator('#upload-button').isDisabled()).toBe(true);
  expect(await page.locator('#source-row').evaluate(element=>element.classList.contains('is-disabled'))).toBe(true);
  await page.locator('#appearance-trigger').click();
  await expect.poll(()=>page.locator('#appearance-menu').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await expect.poll(()=>page.locator('#source-trigger').isDisabled()).toBe(false);
  expect(await page.locator('#source').isDisabled()).toBe(false);
  await page.close();
 });

 it('can switch to letter mode after changing color and image position',async()=>{
  await clearSites();
  await seedSites(1,`Styled appearance ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected bookmark id');
  await page.evaluate(async bookmarkId=>{
   const {prefs={}}=await chrome.storage.local.get('prefs');
   prefs[bookmarkId]={appearance:'image',source:'auto',scale:100,color:'#3366cc',customColor:true,offsetX:18,offsetY:14,customized:true};
   await chrome.storage.local.set({prefs});
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#e53935" d="M50 8 92 50 50 92 8 50Z"/></svg>';
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open('bliphome-icons',2);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
   await new Promise<void>((resolve,reject)=>{const transaction=db.transaction('icons','readwrite');transaction.objectStore('icons').put({items:[{blob:new Blob([svg],{type:'image/svg+xml'}),background:'transparent',url:'https://example.com/styled.svg',type:'image/svg+xml',vector:true,width:100,height:100}],time:1,algorithm:3},'https://example.com/');transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);});
  },bookmarkId);
  await page.reload();
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#color-swatch').click();
  const hueField=page.locator('.color-numbers input').first();
  await hueField.click();
  await hueField.fill('220');
  const preview=await page.locator('#preview').boundingBox();
  if(!preview)throw new Error('Expected preview bounds');
  await page.mouse.move(preview.x+preview.width/2,preview.y+preview.height/2);await page.mouse.down();await page.mouse.move(preview.x+preview.width/2+20,preview.y+preview.height/2+16,{steps:4});await page.mouse.up();
  await page.locator('#appearance-trigger').click();
  await expect.poll(()=>page.locator('#appearance-menu').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#appearance-menu .select-option').nth(1).click();
  await expect.poll(()=>page.locator('#appearance').inputValue()).toBe('letter');
  expect(await page.locator('#preview-art .icon .letter').count()).toBe(1);
  await page.close();
 });

 it('exhaustively switches editor modes and color boundaries',async()=>{
  await clearSites();
  await seedSites(1,`Editor matrix ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  const chooseAppearance=async index=>{
   await page.locator('#appearance-trigger').click();
   await page.locator('#appearance-menu .select-option').nth(index).click();
  };
  for(let cycle=0;cycle<8;cycle++){
   await chooseAppearance(1);
   expect(await page.locator('#appearance').inputValue()).toBe('letter');
   expect(await page.locator('#source-trigger').isDisabled()).toBe(true);
   expect(await page.locator('#upload-button').isDisabled()).toBe(true);
   await chooseAppearance(0);
   expect(await page.locator('#appearance').inputValue()).toBe('image');
   expect(await page.locator('#source-trigger').isEnabled()).toBe(true);
   expect(await page.locator('#upload-button').isDisabled()).toBe(true);
  }
  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="upload"]').click();
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('upload');
  expect(await page.locator('#upload-button').isEnabled()).toBe(true);
  await chooseAppearance(1);
  expect(await page.locator('#upload-button').isDisabled()).toBe(true);
  await chooseAppearance(0);
  expect(await page.locator('#upload-button').isEnabled()).toBe(true);
  await page.locator('#reset').click();
  await expect.poll(()=>page.locator('#appearance').inputValue()).toBe('letter');
  await chooseAppearance(0);
  await page.locator('#color-swatch').click();
  const alpha=page.locator('.alpha-range'),hue=page.locator('.hue-range');
  for(const format of ['HSL','RGB','HEX']){
   await page.locator('.format-trigger').click();
   await page.locator(`.format-menu [data-format="${format}"]`).click();
   const fields=page.locator('.color-numbers input');
   expect(await fields.count()).toBe(format==='HEX'?1:4);
   for(const value of ['0','1','50','100']){
    await alpha.evaluate((element,next)=>{const input=element as HTMLInputElement;input.value=String(next);input.dispatchEvent(new Event('input',{bubbles:true}));},Number(value));
    await page.waitForTimeout(20);
    expect(await alpha.inputValue()).toBe(value);
   }
   for(const value of ['0','360']){
    await hue.evaluate((element,next)=>{const input=element as HTMLInputElement;input.value=String(next);input.dispatchEvent(new Event('input',{bubbles:true}));},Number(value));
    await page.waitForTimeout(20);
    expect(await hue.inputValue()).toBe(value);
   }
  }
  await chooseAppearance(1);
  await page.locator('#settings .save-button').click();
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  await page.locator('.tile').click({modifiers:['Alt']});
  expect(await page.locator('#appearance').inputValue()).toBe('letter');
  expect(await page.locator('#source-trigger').isDisabled()).toBe(true);
  await page.close();
 });

 it('exhaustively cycles every icon source and menu dismissal path',async()=>{
  await clearSites();
  await seedSites(1,`Source matrix ${Date.now()}`);
  await worker.evaluate(async()=>{
   const {settings={}}=await chrome.storage.local.get('settings');
   await chrome.storage.local.set({settings:{...settings,iconTemplate:'https://a.favicon.im/{domain}?larger=true'}});
  });
  const page=await context.newPage();
  await page.addInitScript(()=>{
   const permissions=(globalThis as any).chrome?.permissions;
   if(permissions){permissions.contains=async()=>false;permissions.request=async()=>true;}
  });
  const svg=(color:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="${color}"/><circle cx="64" cy="64" r="34" fill="#fff"/></svg>`;
  await page.route('https://example.com/**',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/site.svg')return void route.fulfill({status:200,contentType:'image/svg+xml',body:svg('#2467d8')});
   if(path==='/'||path==='/index.html')return void route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head><link rel="icon" href="/site.svg" sizes="128x128"></head><body>site</body></html>'});
   return void route.fulfill({status:404,body:''});
  });
  await page.route('https://a.favicon.im/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:svg('#d84b31')}));
  await page.route('https://itunes.apple.com/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({results:[{wrapperType:'software',artworkUrl512:'https://is1-ssl.mzstatic.com/image/icon.svg',trackName:'Example App',trackId:123,artistName:'Yiu'}]})}));
  await page.route('https://is1-ssl.mzstatic.com/**',route=>route.fulfill({status:200,contentType:'image/svg+xml',body:svg('#36a85e')}));
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();

  await page.locator('#source-trigger').click();
  await page.keyboard.press('End');
  expect(await page.evaluate(()=>document.activeElement?.getAttribute('data-source'))).toBe('upload');
  await page.keyboard.press('Home');
  expect(await page.evaluate(()=>document.activeElement?.getAttribute('data-source'))).toBe('auto');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect.poll(()=>page.locator('#source-submenu .source-candidate').count()).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('#source-submenu').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  expect(await page.evaluate(()=>document.activeElement?.getAttribute('data-source'))).toBe('website');
  await page.keyboard.press('Escape');
  await page.locator('#source-trigger').press('Escape');
  await expect.poll(()=>page.locator('#source-menu').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  expect(await page.locator('#source').inputValue()).toBe('auto');

  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="website"]').click();
  await expect.poll(()=>page.locator('#source-submenu .source-candidate').count()).toBeGreaterThan(0);
  await page.locator('#source-submenu .source-candidate').first().click();
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('website');
  await expect.poll(()=>page.locator('#preview-art .icon img').count()).toBe(1);

  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="third-party"]').click();
  await expect.poll(()=>page.locator('#source-submenu .source-candidate').count()).toBe(1);
  await page.locator('#source-submenu .source-candidate').click();
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('third-party');

  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="app-store"]').click();
  await expect.poll(()=>page.locator('#source-submenu .source-candidate').count()).toBeGreaterThan(0);
  await page.locator('#source-submenu .source-candidate').first().click();
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('app-store');

  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="auto"]').click();
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('auto');

  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="upload"]').click();
  await page.locator('#upload').setInputFiles({name:'local.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg('#6b46c1'))});
  await expect.poll(()=>page.locator('#source').inputValue()).toBe('upload');
  await expect.poll(()=>page.locator('#upload-button').isEnabled()).toBe(true);
  await page.locator('#settings .save-button').click();
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  await page.locator('.tile').click({modifiers:['Alt']});
  expect(await page.locator('#source').inputValue()).toBe('upload');
  expect(await page.locator('#upload-button').isEnabled()).toBe(true);
  await page.close();
 });

 it('keeps color editing reversible and closes its nested format menu correctly',async()=>{
  await clearSites();
  await seedSites(1,`Color keyboard ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#color-swatch').click();
  const color=page.locator('#color'),hue=page.locator('.hue-range'),fields=page.locator('.color-numbers input'),format=page.locator('.format-trigger'),menu=page.locator('.format-menu');
  const original=await color.inputValue();

  await fields.first().click();
  await fields.first().fill('not-a-number');
  await fields.first().press('Enter');
  expect(await color.inputValue()).toBe(original);

  await fields.first().click();
  await fields.first().fill('360');
  await fields.first().press('Enter');
  expect(await hue.inputValue()).toBe('360');
  const rightEndpoint=await color.inputValue();

  await fields.first().click();
  await fields.first().fill('20');
  expect(await color.inputValue()).not.toBe(rightEndpoint);
  await fields.first().press('Escape');
  expect(await color.inputValue()).toBe(rightEndpoint);
  expect(await hue.inputValue()).toBe('360');

  await fields.nth(1).click();
  await fields.nth(1).fill('80');
  await fields.nth(1).press('Tab');
  expect(await color.inputValue()).not.toBe(rightEndpoint);

  await format.click();
  await expect.poll(()=>menu.evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('.color-sv').click({position:{x:8,y:8}});
  await expect.poll(()=>menu.evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  await format.click();
  await page.keyboard.press('Escape');
  await expect.poll(()=>menu.evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  expect(await page.locator('#color-panel').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  expect(await page.evaluate(()=>document.activeElement?.classList.contains('format-trigger'))).toBe(true);

  await format.click();
  await format.press('ArrowDown');
  expect(await page.evaluate(()=>document.activeElement?.getAttribute('data-format'))).toBe('HSL');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(()=>format.textContent()).toContain('RGB');
  expect(await fields.count()).toBe(4);

  await format.click();
  await page.locator('.format-menu [data-format="HEX"]').click();
  const beforeInvalidHex=await color.inputValue();
  await fields.first().click();
  await fields.first().fill('#xyz');
  await fields.first().press('Escape');
  expect(await color.inputValue()).toBe(beforeInvalidHex);
  await page.close();
 });

 it('cancels editor changes and recovers cleanly from invalid uploads',async()=>{
  await clearSites();
  await seedSites(1,`Editor cancel ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected bookmark id');
  const storedPref=()=>page.evaluate(async id=>((await chrome.storage.local.get('prefs')).prefs||{})[id]||null,bookmarkId);
  expect(await storedPref()).toBeNull();

  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await page.locator('#scale').evaluate(element=>{const input=element as HTMLInputElement;input.value='125';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#close').click();
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  expect(await storedPref()).toBeNull();
  await page.locator('.tile').click({modifiers:['Alt']});
  expect(await page.locator('#appearance').inputValue()).toBe('letter');
  expect(await page.locator('#scale').inputValue()).toBe('100');

  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await page.locator('#reset').click();
  await expect.poll(()=>page.locator('#appearance').inputValue()).toBe('letter');
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  expect(await storedPref()).toBeNull();

  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await page.locator('#color-swatch').click();
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('#color-panel').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  expect(await page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(true);
  await page.locator('#appearance-trigger').click();
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('#appearance-menu').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  expect(await page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);

  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#appearance-trigger').click();
  await page.locator('#appearance-menu .select-option').nth(0).click();
  await page.locator('#source-trigger').click();
  await page.locator('#source-menu [data-source="upload"]').click();
  await page.locator('#upload').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
  await expect.poll(()=>page.locator('#dialog-status').textContent()).toContain('图片打不开');
  expect(await page.locator('#source').inputValue()).toBe('upload');
  await expect.poll(()=>page.locator('#settings .save-button').isEnabled()).toBe(true);
  await page.locator('#close').click();
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  expect(await storedPref()).toBeNull();

  await page.locator('.tile').click({modifiers:['Alt']});
  const dialog=await page.locator('#settings').boundingBox();
  if(!dialog)throw new Error('Expected dialog bounds');
  await page.mouse.click(Math.max(2,dialog.x-8),Math.max(2,dialog.y-8));
  await expect.poll(()=>page.locator('#settings').evaluate(element=>(element as HTMLDialogElement).open)).toBe(false);
  await page.close();
 });

 it('stays within the viewport across themes and responsive layouts',async()=>{
  await clearSites();
  await seedSites(2,`Responsive matrix ${Date.now()}`);
  const page=await context.newPage();
  for(const colorScheme of ['light','dark'] as const){
   for(const viewport of [{width:1440,height:900},{width:900,height:700},{width:390,height:660}]){
    await page.setViewportSize(viewport);
    await page.emulateMedia({colorScheme});
    await page.goto(extensionURL('newtab/index.html'));
    await expect.poll(()=>page.locator('.tile').count()).toBe(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width+1);
    await page.locator('.tile').first().click({modifiers:['Alt']});
    await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(true);
    const dialog=await page.locator('#settings').evaluate(element=>element.getBoundingClientRect().toJSON());
    expect(dialog.left).toBeGreaterThanOrEqual(-0.5);
    expect(dialog.right).toBeLessThanOrEqual(viewport.width+0.5);
    expect(dialog.top).toBeGreaterThanOrEqual(-0.5);
    expect(dialog.bottom).toBeLessThanOrEqual(viewport.height+0.5);
    await page.locator('#color-swatch').click();
    const panel=await page.locator('#color-panel').evaluate(element=>element.getBoundingClientRect().toJSON());
    expect(panel.left).toBeGreaterThanOrEqual(-0.5);
    expect(panel.right).toBeLessThanOrEqual(viewport.width+0.5);
    expect(panel.top).toBeGreaterThanOrEqual(-0.5);
    expect(panel.bottom).toBeLessThanOrEqual(viewport.height+0.5);
    await page.locator('#close').click();
    await expect.poll(()=>page.locator('#settings').evaluate(element=>(element as HTMLDialogElement).open)).toBe(false);
   }
  }
  await page.setViewportSize({width:390,height:700});
  await page.goto(extensionURL('options/index.html'));
  await expect.poll(()=>page.locator('#cloud-status-card').isVisible()).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  const columns=await page.locator('.columns').evaluate(element=>getComputedStyle(element).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(1);
  for(const selector of ['#export','#import','#sync-now','#sync-test','#sync-diagnostics']){
   const box=await page.locator(selector).boundingBox();
   expect(box).not.toBeNull();
   expect(box!.x).toBeGreaterThanOrEqual(0);
   expect(box!.x+box!.width).toBeLessThanOrEqual(390.5);
  }
  await page.close();
 });

 it('cancels drags, reorders by keyboard, scrolls at edges, and recovers from deletion failures',async()=>{
  await clearSites();
  await seedSites(6,`Drag matrix ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1200,height:700});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(6);
  const labels=()=>page.locator('.tile').evaluateAll(elements=>[...elements].sort((a,b)=>parseFloat(a.style.getPropertyValue('--tile-x'))-parseFloat(b.style.getPropertyValue('--tile-x'))).map(element=>element.querySelector('.label')?.textContent||''));
  const beforeKeyboard=await labels();
  await page.locator('.tile').first().focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect.poll(async()=>(await labels())[1]).toBe(beforeKeyboard[0]);
  const afterKeyboard=await labels();

  const box=await page.locator('.tile').first().boundingBox();
  if(!box)throw new Error('Expected tile bounds');
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+24,box.y+box.height/2+12,{steps:3});
  expect(await page.locator('.tile.drag-ghost').count()).toBe(1);
  await page.keyboard.press('Escape');
  await expect.poll(()=>page.locator('.tile.drag-ghost,.tile.drag-placeholder').count()).toBe(0);
  expect(await labels()).toEqual(afterKeyboard);

  await clearSites();
  await seedSites(140,`Edge drag ${Date.now()}`);
  await page.evaluate(()=>scrollTo(0,0));
  await expect.poll(()=>page.locator('.tile').count()).toBeGreaterThan(10);
  const edgeBox=await page.locator('.tile').first().boundingBox();
  if(!edgeBox)throw new Error('Expected edge tile bounds');
  await page.mouse.move(edgeBox.x+edgeBox.width/2,edgeBox.y+edgeBox.height/2);
  await page.mouse.down();
  await page.mouse.move(edgeBox.x+edgeBox.width/2,695,{steps:6});
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(0);
  await page.mouse.up();
  await expect.poll(()=>page.locator('.tile.drag-ghost,.tile.drag-placeholder').count()).toBe(0);

  await clearSites();
  await seedSites(1,`Delete failure ${Date.now()}`);
  await page.reload();
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected bookmark id');
  await page.locator('.delete-bookmark').first().click();
  await worker.evaluate(async id=>chrome.bookmarks.remove(id).catch(()=>{}),bookmarkId);
  await expect.poll(()=>page.locator('#status').getAttribute('data-message-key')).toBe('deleteFailed');
  await expect.poll(()=>page.locator('.tile').count()).toBe(0);
  await page.reload();
  await expect.poll(()=>page.locator('#status').getAttribute('data-message-key')).toBe('emptyFolder');
  await page.close();
 });

 it('validates settings, credentials, and backup import/export across failure paths',async()=>{
  await worker.evaluate(async()=>chrome.storage.local.remove('cloudCredentials'));
  const page=await context.newPage();
  await page.goto(extensionURL('options/index.html'));
  await expect.poll(()=>page.locator('#icon-template').inputValue()).not.toBe('');
  const template=page.locator('#icon-template');
  await template.fill('not-a-template');
  await template.blur();
  await expect.poll(()=>template.getAttribute('aria-invalid')).toBe('true');
  expect(await page.locator('#icon-template-error').textContent()).toContain('{domain}');

  const cloudURL=page.locator('#cloud-url');
  await cloudURL.fill('ftp://invalid.example/dav/');
  await cloudURL.blur();
  await expect.poll(()=>cloudURL.getAttribute('aria-invalid')).toBe('true');
  await cloudURL.fill('https://dav.example.test/dav/');
  await expect.poll(async()=>page.evaluate(async()=>(await chrome.storage.local.get('settings')).settings?.cloud?.url)).toBe('https://dav.example.test/dav/');

  await page.locator('#cloud-user').fill('oversized-user'.repeat(100));
  await page.locator('#cloud-password').fill('secret');
  await page.locator('#remember-secret').check();
  await page.locator('#cloud-password').blur();
  await expect.poll(()=>page.locator('#status').getAttribute('data-error')).toBe('true');
  expect(await page.evaluate(async()=>Boolean((await chrome.storage.local.get('cloudCredentials')).cloudCredentials))).toBe(false);

  await page.locator('#cloud-user').fill('test-user');
  await page.locator('#cloud-password').blur();
  await expect.poll(async()=>page.evaluate(async()=>Boolean((await chrome.storage.local.get('cloudCredentials')).cloudCredentials?.ciphertext))).toBe(true);
  await page.locator('#remember-secret').uncheck();
  await expect.poll(async()=>page.evaluate(async()=>Boolean((await chrome.storage.local.get('cloudCredentials')).cloudCredentials))).toBe(false);

  const invalid={format:'wrong',schema:1,sites:[],records:[],order:[],prefs:{}};
  await page.locator('#backup-file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))});
  await expect.poll(()=>page.locator('#status').textContent()).toContain('不能用作配置备份');
  expect(await page.locator('#import-review').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);

  const siteURL=`https://import-${Date.now()}.example/`;
  const valid={format:'yius-tab',schema:1,version:'1.7.1',sites:[{id:'imported-site',title:'Imported site',url:siteURL}],prefs:{'imported-site':{appearance:'letter',source:'auto',scale:100,offsetX:0,offsetY:0,customized:true}},order:['imported-site'],settings:{iconTemplate:'https://www.google.com/s2/favicons?domain={domain}&sz={size}',cloud:{url:''}},records:[]};
  await page.locator('#backup-file').setInputFiles({name:'valid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(valid))});
  await expect.poll(()=>page.locator('#import-review').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#cancel-import').click();
  expect(await page.locator('#import-review').evaluate(element=>(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#backup-file').setInputFiles({name:'valid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(valid))});
  await expect.poll(()=>page.locator('#import-review').evaluate(element=>!(element as HTMLElement).hidden)).toBe(true);
  await page.locator('#apply-import').click();
  await expect.poll(()=>page.locator('#status').textContent()).toContain('配置已应用');
  await expect.poll(()=>worker.evaluate(async url=>(await chrome.bookmarks.search({url})).length,siteURL)).toBe(1);

  const downloadPromise=page.waitForEvent('download');
  await page.locator('#export').click();
  const download=await downloadPromise;
  const stream=await download.createReadStream();
  const chunks:Buffer[]=[];
  for await(const chunk of stream)chunks.push(Buffer.from(chunk));
  const exported=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(exported).toMatchObject({format:'yius-tab',schema:1});
  expect(exported.sites.some((site:{url:string})=>site.url===siteURL)).toBe(true);
  expect(download.suggestedFilename()).toMatch(/^Yius-tab-\d{4}-\d{2}-\d{2}\.json$/);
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

 it('stores remembered cloud credentials as encrypted local data',async()=>{
  const page=await context.newPage();
  await page.goto(extensionURL('options/index.html'));
  await page.locator('#cloud-user').fill('vault-user');
  await page.locator('#cloud-password').fill('vault-secret');
  await page.locator('#remember-secret').check();
  await page.locator('#cloud-password').blur();
  await expect.poll(async()=>page.evaluate(async()=>Boolean((await chrome.storage.local.get('cloudCredentials')).cloudCredentials?.ciphertext))).toBe(true);
  const stored=await page.evaluate(async()=>({settings:(await chrome.storage.local.get('settings')).settings,credentials:(await chrome.storage.local.get('cloudCredentials')).cloudCredentials}));
  expect(JSON.stringify(stored.settings)).not.toContain('vault-user');
  expect(JSON.stringify(stored.settings)).not.toContain('vault-secret');
  expect(JSON.stringify(stored.credentials)).not.toContain('vault-user');
  expect(JSON.stringify(stored.credentials)).not.toContain('vault-secret');
  await page.reload();
  await expect.poll(()=>page.locator('#cloud-user').inputValue()).toBe('vault-user');
  expect(await page.locator('#cloud-password').inputValue()).toBe('vault-secret');
  await page.close();
 });

 it('keeps sync actions and multi-line status content from overlapping',async()=>{
  const page=await context.newPage();
  await page.goto(extensionURL('options/index.html'));
  await page.evaluate(async()=>chrome.storage.local.set({syncStatus:{
   state:'error',
   errorKey:'syncRemoteReset',
   errorCode:'test-diagnostic-code',
   paused:true,
   lastSynced:Date.now(),
   connectionTest:{reachable:true,latencyMs:90}
  }}));
  await expect.poll(()=>page.locator('#sync-status').textContent()).toContain('网盘里的同步记录和这台电脑对不上');
  expect(await page.locator('#sync-status').textContent()).not.toContain('test-diagnostic-code');
  expect(await page.locator('#sync-now').textContent()).toBe('保留本地');
  expect(await page.locator('#sync-test').textContent()).toBe('保留云端');
  const cardGap=()=>page.locator('#cloud-status-card').evaluate(element=>{
   const card=element.getBoundingClientRect(),content=[...element.children].filter(child=>!(child as HTMLElement).hidden).map(child=>child.getBoundingClientRect().bottom);
   return card.bottom-Math.max(...content);
  });
  expect(await cardGap()).toBeLessThanOrEqual(32.5);
  await page.evaluate(async()=>chrome.storage.local.set({syncStatus:{state:'conflict',conflictCount:2,paused:true}}));
  await expect.poll(()=>page.locator('#sync-now').textContent()).toBe('保留本地');
  expect(await cardGap()).toBeLessThanOrEqual(32.5);
  await page.evaluate(async()=>chrome.storage.local.set({syncStatus:{state:'synced',lastSynced:Date.now()}}));
  await expect.poll(()=>page.locator('#sync-now').textContent()).toBe('立即同步');
  expect(await cardGap()).toBeLessThanOrEqual(32.5);
  await page.evaluate(async()=>chrome.storage.local.set({syncStatus:{state:'error',errorKey:'syncRemoteReset',errorCode:'test-diagnostic-code',paused:true,lastSynced:Date.now(),connectionTest:{reachable:true,latencyMs:90}}}));
  for(const viewport of [{width:900,height:700},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   const layout=await page.locator('#cloud-status-card > .actions').evaluate(element=>{
    const buttons=[...element.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
    const feedback=document.getElementById('sync-feedback')!,status=document.getElementById('sync-status')!.getBoundingClientRect(),time=document.getElementById('sync-time')!.getBoundingClientRect(),test=document.getElementById('sync-test-result')!.getBoundingClientRect();
    return {container:element.getBoundingClientRect().toJSON(),card:document.getElementById('cloud-status-card')!.getBoundingClientRect().toJSON(),buttons:buttons.map(rect=>rect.toJSON()),feedback:{scrollHeight:feedback.scrollHeight,clientHeight:feedback.clientHeight},status,time,test};
   });
   expect(layout.buttons).toHaveLength(2);
   for(const rect of layout.buttons){
    expect(rect.width).toBeGreaterThan(70);
    expect(rect.right).toBeLessThanOrEqual(layout.container.right+0.5);
    expect(rect.left).toBeGreaterThanOrEqual(layout.container.left-0.5);
   }
   expect(layout.buttons[1].left).toBeGreaterThanOrEqual(layout.buttons[0].right);
   expect(layout.status.width).toBeGreaterThan(layout.card.width-64);
   expect(layout.status.bottom).toBeLessThanOrEqual(layout.time.top+0.5);
   expect(layout.time.bottom).toBeLessThanOrEqual(layout.test.top+0.5);
   expect(layout.feedback.scrollHeight).toBeLessThanOrEqual(layout.feedback.clientHeight+1);
  }
  await page.close();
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

 it('keeps the hue handle at the right endpoint',async()=>{
  await clearSites();
  await seedSites(1,`Hue endpoint ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await page.locator('#color-swatch').click();
  const hue=page.locator('.hue-range');
  await hue.evaluate(element=>{const input=element as HTMLInputElement;input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(await hue.inputValue()).toBe('0');
  await hue.evaluate(element=>{const input=element as HTMLInputElement;input.value='360';input.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(await hue.inputValue()).toBe('360');
  const alpha=page.locator('.alpha-range');
  await alpha.evaluate(element=>{const input=element as HTMLInputElement;input.value='40';input.dispatchEvent(new Event('input',{bubbles:true}));});
  expect(await alpha.inputValue()).toBe('40');
  expect(await hue.inputValue()).toBe('360');
  expect((await page.locator('#color').inputValue()).slice(-2)).toBe('66');
  await alpha.evaluate(element=>{const input=element as HTMLInputElement;input.value='1';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForTimeout(50);
  expect(await alpha.inputValue()).toBe('1');
  await alpha.evaluate(element=>{const input=element as HTMLInputElement;input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.waitForTimeout(50);
  expect(await alpha.inputValue()).toBe('0');
  expect((await page.locator('#color').inputValue()).slice(-2)).toBe('00');
  expect(await hue.inputValue()).toBe('360');
  const alphaBox=await alpha.boundingBox();
  if(!alphaBox)throw new Error('Expected alpha slider bounds');
  await page.mouse.click(alphaBox.x+alphaBox.width*.25,alphaBox.y+alphaBox.height/2);
  expect(Number(await alpha.inputValue())).toBeGreaterThan(15);
  expect(Number(await alpha.inputValue())).toBeLessThan(35);
  expect(await hue.inputValue()).toBe('360');
  await page.close();
 });

 it('positions fetched artwork, snaps its center, and derives a contrasting background',async()=>{
  await clearSites();
  await seedSites(1,`Fetched artwork ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  const bookmarkId=await page.locator('.tile').first().getAttribute('data-id');
  if(!bookmarkId)throw new Error('Expected bookmark id');
  await page.evaluate(async bookmarkId=>{
   const {prefs={}}=await chrome.storage.local.get('prefs');
   prefs[bookmarkId]={appearance:'image',source:'auto',scale:100,color:null,offsetX:0,offsetY:0,customized:true};
   await chrome.storage.local.set({prefs});
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#000" d="M50 10 90 50 50 90 10 50Z"/></svg>';
   const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('bliphome-icons',2);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
   });
   await new Promise<void>((resolve,reject)=>{
    const transaction=db.transaction('icons','readwrite');transaction.objectStore('icons').put({items:[{blob:new Blob([svg],{type:'image/svg+xml'}),background:'transparent',foreground:'#000000',url:'https://example.com/transparent.svg',type:'image/svg+xml',vector:true,width:100,height:100}],time:1,algorithm:3},'https://example.com/');transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);
   });
  },bookmarkId);
  await page.reload();
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await page.locator('.tile').click({modifiers:['Alt']});
  await expect.poll(()=>page.locator('#preview').evaluate(element=>element.classList.contains('can-position'))).toBe(true);
  await expect.poll(()=>page.locator('#color').inputValue()).toBe('#f5f5f4');
  const box=await page.locator('#preview').boundingBox();
  if(!box)throw new Error('Expected preview bounds');
  const center={x:box.x+box.width/2,y:box.y+box.height/2};
  await page.mouse.move(center.x,center.y);await page.mouse.down();await page.mouse.move(center.x+24,center.y+18,{steps:4});
  const moved=await page.locator('#preview-art .icon').evaluate(element=>[element.style.getPropertyValue('--offset-x'),element.style.getPropertyValue('--offset-y')]);
  expect(moved.map(Number).every(value=>Math.abs(value)>0)).toBe(true);
  await page.mouse.up();
  await page.locator('#settings .save-button').click();
  await expect.poll(()=>page.locator('#settings').evaluate(dialog=>(dialog as HTMLDialogElement).open)).toBe(false);
  expect(await page.locator('.tile .icon').evaluate(element=>[element.style.getPropertyValue('--offset-x'),element.style.getPropertyValue('--offset-y')])).toEqual(moved);
  await page.locator('.tile').click({modifiers:['Alt']});
  await expect.poll(()=>page.locator('#preview').evaluate(element=>element.classList.contains('can-position'))).toBe(true);
  const reopened=await page.locator('#preview').boundingBox();
  if(!reopened)throw new Error('Expected reopened preview bounds');
  const reopenedCenter={x:reopened.x+reopened.width/2,y:reopened.y+reopened.height/2};
  const artwork=await page.locator('#preview-art .icon img').boundingBox();
  if(!artwork)throw new Error('Expected reopened artwork bounds');
  await page.mouse.move(artwork.x+artwork.width/2,artwork.y+artwork.height/2);await page.mouse.down();await page.mouse.move(reopenedCenter.x+2,reopenedCenter.y+2,{steps:4});
  await page.keyboard.down('Control');await page.mouse.move(reopenedCenter.x+2,reopenedCenter.y+2,{steps:3});await page.keyboard.up('Control');
  expect(await page.locator('#preview').evaluate(element=>element.classList.contains('is-snapped'))).toBe(true);
  expect(await page.locator('#preview-art .icon').evaluate(element=>[element.style.getPropertyValue('--offset-x'),element.style.getPropertyValue('--offset-y')])).toEqual(['0','0']);
  await page.mouse.up();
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

 it('hands a normal drag back to the grid without an afterimage',async()=>{
  await clearSites();
  await seedSites(2,`Normal drag ${Date.now()}`);
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(2);
  const boxes=await page.locator('.tile').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().toJSON()));
  await page.mouse.move(boxes[0].x+boxes[0].width/2,boxes[0].y+boxes[0].height/2);
  await page.mouse.down();
  await page.mouse.move(boxes[0].x+boxes[0].width/2+12,boxes[0].y+boxes[0].height/2,{steps:3});
  expect(await page.locator('.tile.drag-ghost').count()).toBe(1);
  expect(await page.locator('.tile.drag-placeholder .bookmark-visual').evaluate(element=>getComputedStyle(element).opacity)).toBe('0');
  expect(await page.locator('.tile.drag-ghost .delete-bookmark').evaluate(element=>getComputedStyle(element).display)).toBe('none');
  await page.mouse.move(boxes[1].x+boxes[1].width/2,boxes[1].y+boxes[1].height/2,{steps:8});
  await page.mouse.up();
  await expect.poll(()=>page.locator('.tile.drag-ghost,.tile.drag-placeholder').count()).toBe(0);
  expect(await page.locator('.tile .bookmark-visual').first().evaluate(element=>getComputedStyle(element).opacity)).toBe('1');
  await page.close();
 });

 it('animates tile positions when the usable window width changes',async()=>{
  await clearSites();
  await seedSites(12,`Resize ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(12);
  await page.evaluate(()=>{
   window.layoutMotionCount=0;
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(keyframes,options){
    if(this.classList.contains('tile')&&Array.isArray(keyframes)&&keyframes.some(frame=>frame&&typeof frame==='object'&&'translate' in frame))window.layoutMotionCount++;
    return animate.call(this,keyframes,options);
   };
  });
  await page.setViewportSize({width:760,height:900});
  await expect.poll(()=>page.evaluate(()=>window.layoutMotionCount)).toBeGreaterThan(0);
  await page.close();
 });

 it('supports batch-mode feedback and shortcut deletion without batch selection',async()=>{
  await clearSites();
  await seedSites(2,`Single delete ${Date.now()}`);
  const page=await context.newPage();
  await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(2);
  const initialOrder=await page.locator('.tile .label').allTextContents();
  await page.locator('.tile').first().hover();
  expect(await page.locator('.delete-bookmark').first().evaluate(element=>getComputedStyle(element).display)).toBe('none');
  await page.evaluate(()=>{
   window.deleteMotionEvents=[];
   const animate=Element.prototype.animate;
   Element.prototype.animate=function(keyframes,options){
    if(this.matches('.delete-bookmark')&&Array.isArray(keyframes)&&keyframes.length===2){
     const from=keyframes[0] as Keyframe,to=keyframes[1] as Keyframe;
     const timing=typeof options==='number'?{duration:options,easing:undefined}:{duration:Number(options?.duration),easing:options?.easing};
     window.deleteMotionEvents.push({from:String(from.transform||''),to:String(to.transform||''),...timing});
    }
    return animate.call(this,keyframes,options);
   };
  });
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  expect(await page.locator('#batch-bar').count()).toBe(0);
  expect(await page.locator('.tile .bookmark-visual').first().evaluate(element=>getComputedStyle(element).animationName)).toBe('shake');
  expect(await page.locator('.delete-bookmark').first().evaluate(element=>getComputedStyle(element).display)).toBe('grid');
  const deleteMaterial=await page.locator('.delete-bookmark').first().evaluate(element=>{
   const style=getComputedStyle(element),before=getComputedStyle(element,'::before');
   return {background:style.backgroundColor,backgroundImage:style.backgroundImage,beforeContent:before.content,liquidGlass:element.querySelectorAll('liquid-glass').length,backdropFilter:style.backdropFilter};
  });
  expect(deleteMaterial.background).not.toBe('rgba(0, 0, 0, 0)');
  expect(deleteMaterial.backgroundImage).toBe('none');
  expect(deleteMaterial.beforeContent).toBe('none');
  expect(deleteMaterial.liquidGlass).toBe(0);
  expect(deleteMaterial.backdropFilter).toBe('none');
  await page.locator('.delete-bookmark').first().hover();
  expect(await page.locator('.delete-bookmark').first().evaluate(element=>getComputedStyle(element).backdropFilter)).toBe('none');
  expect(await page.locator('.delete-bookmark liquid-glass').count()).toBe(0);
  const boxes=await page.locator('.tile').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().toJSON()));
  await page.mouse.move(boxes[0].x+boxes[0].width/2,boxes[0].y+boxes[0].height/2);
  await page.mouse.down();
  await page.mouse.move(boxes[0].x+boxes[0].width/2+12,boxes[0].y+boxes[0].height/2,{steps:3});
  const dragState=await page.evaluate(()=>{
   const placeholder=document.querySelector<HTMLElement>('.tile.drag-placeholder')!;
   const ghost=document.querySelector<HTMLElement>('.tile.drag-ghost')!;
   const original=placeholder.querySelector<HTMLElement>('.bookmark-visual')!;
   const originalControl=placeholder.querySelector<HTMLElement>('.delete-bookmark')!;
   const control=ghost.querySelector<HTMLElement>('.delete-bookmark')!;
   const style=getComputedStyle(control),originalStyle=getComputedStyle(originalControl),animation=control.getAnimations()[0];
   return {
    placeholderOpacity:getComputedStyle(original).opacity,
    ghostCount:document.querySelectorAll('.tile.drag-ghost').length,
    controlDisplay:style.display,
    controlAnimationCount:control.getAnimations().length,
    controlAnimation:(animation?.effect as KeyframeEffect|undefined)?.getKeyframes().map(frame=>frame.transform)??[],
    controlMotion:control.dataset.deleteMotion,
    controlOpacity:style.opacity,
    controlOrigin:style.transformOrigin,
    controlEasing:animation?.effect?.getTiming().easing??'',
    originalControlVisibility:originalStyle.visibility,
    originalControlMotion:originalControl.dataset.deleteMotion,
    originalControlOpacity:originalStyle.opacity
   };
  });
  expect(dragState.placeholderOpacity).toBe('0');
  expect(dragState.ghostCount).toBe(1);
  expect(dragState.controlDisplay).toBe('grid');
  expect(dragState.controlAnimationCount).toBe(1);
  expect(dragState.controlAnimation).toEqual(['scale(1)','scale(0.62)']);
  expect(dragState.controlMotion).toBe('hiding');
  expect(dragState.controlOpacity).toBe('1');
  expect(dragState.controlOrigin).toContain('12px');
  expect(dragState.controlEasing).toContain('cubic-bezier');
  expect(dragState.originalControlVisibility).toBe('hidden');
  expect(dragState.originalControlMotion).toBe('hidden');
  expect(dragState.originalControlOpacity).toBe('1');
  await page.waitForTimeout(200);
  expect(await page.locator('.tile.drag-placeholder .delete-bookmark').evaluate(element=>getComputedStyle(element).visibility)).toBe('hidden');
  expect(await page.locator('.tile.drag-ghost .delete-bookmark').evaluate(element=>getComputedStyle(element).visibility)).toBe('hidden');
  await page.mouse.move(boxes[1].x+boxes[1].width/2,boxes[1].y+boxes[1].height/2,{steps:8});
  const reorderMotion=await page.locator('.tile').evaluateAll(elements=>{
   for(const element of elements){
    for(const animation of element.getAnimations()){
     const effect=animation.effect as KeyframeEffect|undefined,frames=effect?.getKeyframes()??[];
     if(frames.some(frame=>typeof frame.translate==='string'&&frame.translate!=='0px 0px'))return {duration:effect?.getTiming().duration,easing:effect?.getTiming().easing};
    }
   }
   return null;
  });
  expect(reorderMotion).not.toBeNull();
  expect(reorderMotion?.duration).toBe(260);
  expect(reorderMotion?.easing).toBe('cubic-bezier(0.65, 0, 0.35, 1)');
  await page.evaluate(()=>{window.deleteMotionEvents=[];});
  await page.mouse.up();
  const returnMotion=await page.locator('.tile.drag-ghost').evaluate(element=>{
   const animation=element.getAnimations()[0],effect=animation?.effect as KeyframeEffect|undefined;
   return animation?{duration:effect?.getTiming().duration,easing:effect?.getTiming().easing}:null;
  });
  expect(returnMotion).not.toBeNull();
  expect(returnMotion?.duration).toBe(300);
  expect(returnMotion?.easing).toBe('cubic-bezier(0.65, 0, 0.35, 1)');
  await expect.poll(()=>page.locator('.tile.drag-ghost,.tile.drag-placeholder').count()).toBe(0);
  await expect.poll(()=>page.evaluate(()=>window.deleteMotionEvents.some(event=>event.from==='scale(.62)'&&event.to==='scale(1)'))).toBe(true);
 expect(await page.evaluate(()=>window.deleteMotionEvents.find(event=>event.from==='scale(.62)'&&event.to==='scale(1)'))).toMatchObject({duration:180,easing:'cubic-bezier(.65,0,.35,1)'});
  await expect.poll(()=>page.locator('.delete-bookmark').first().evaluate(element=>element.dataset.deleteMotion)).toBe('shown');
  await expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('#grid > .tile')].sort((a,b)=>parseFloat(a.style.getPropertyValue('--tile-x'))-parseFloat(b.style.getPropertyValue('--tile-x'))).map(tile=>tile.querySelector('.label')?.textContent||'')[0])).toBe(initialOrder[1]);
  expect(await page.locator('#grid').getAttribute('class')).toContain('batch-mode');
 await page.keyboard.press('Escape');
 await expect.poll(()=>page.evaluate(()=>window.deleteMotionEvents.some(event=>event.from==='scale(1)'&&event.to==='scale(.62)'))).toBe(true);
 expect(await page.evaluate(()=>window.deleteMotionEvents.find(event=>event.from==='scale(1)'&&event.to==='scale(.62)'))).toMatchObject({duration:180,easing:'cubic-bezier(.65,0,.35,1)'});
 await expect.poll(()=>page.locator('#grid').getAttribute('class')).not.toContain('batch-mode');
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  const releaseBox=await page.locator('.tile').first().boundingBox();
  expect(releaseBox).not.toBeNull();
  await page.mouse.move(releaseBox!.x+releaseBox!.width/2,releaseBox!.y+releaseBox!.height/2);
  await page.mouse.down();
  await page.mouse.move(releaseBox!.x+releaseBox!.width/2+12,releaseBox!.y+releaseBox!.height/2,{steps:3});
  await page.mouse.move(4,700,{steps:8});
  await page.mouse.up();
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  const lightDelete=await page.locator('.delete-bookmark').first().evaluate(element=>{const style=getComputedStyle(element);return {color:style.color,background:style.backgroundColor};});
  await page.emulateMedia({colorScheme:'dark'});
  await expect.poll(()=>page.locator('.delete-bookmark').first().evaluate(element=>getComputedStyle(element).color)).not.toBe(lightDelete.color);
  const darkDelete=await page.locator('.delete-bookmark').first().evaluate(element=>{const style=getComputedStyle(element);return {color:style.color,background:style.backgroundColor};});
  expect(darkDelete.background).not.toBe(lightDelete.background);
  await page.emulateMedia({colorScheme:'light'});
  await page.mouse.click(4,200);
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).not.toContain('batch-mode');
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  const folderId=await managedFolderId();
  await page.locator('.tile').first().click({modifiers:['Alt']});
  await expect.poll(()=>worker.evaluate(async({folderId,markerURL})=>{
   const [folder]=await chrome.bookmarks.getSubTree(folderId);
   return (folder.children||[]).filter(node=>node.url&&node.url!==markerURL).length;
  },{folderId,markerURL:folderURL})).toBe(1);
  await expect.poll(()=>page.locator('.tile').count()).toBe(1);
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).not.toContain('batch-mode');
  await page.close();
 });

 it('records idle and delete-mode frame cadence without an application limit',async()=>{
  await clearSites();
  await seedSites(24,`Frame cadence ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(24);
  const idle=await sampleFrameCadence(page);
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  await expect.poll(()=>page.locator('#grid').getAttribute('class')).toContain('batch-mode');
  const deleteMode=await sampleFrameCadence(page);
  const boxes=await page.locator('.tile').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().toJSON()));
  await page.mouse.move(boxes[0].x+boxes[0].width/2,boxes[0].y+boxes[0].height/2);
  await page.mouse.down();
  await page.mouse.move(boxes[0].x+boxes[0].width/2+12,boxes[0].y+boxes[0].height/2,{steps:3});
  const dragCadencePromise=sampleFrameCadence(page,60);
  const visualCadencePromise=page.evaluate(()=>new Promise<{frames:number;distinctTransforms:number;pointerMoves:number}>(resolve=>{
   const transforms:string[]=[];let pointerMoves=0;
   const onMove=()=>{pointerMoves++;};
   addEventListener('pointermove',onMove,{capture:true});
   const tick=()=>{
    const ghost=document.querySelector<HTMLElement>('.tile.drag-ghost');
    if(ghost)transforms.push(getComputedStyle(ghost).transform);
    if(transforms.length<60){requestAnimationFrame(tick);return;}
    removeEventListener('pointermove',onMove,{capture:true});
    resolve({frames:transforms.length,distinctTransforms:new Set(transforms).size,pointerMoves});
   };
   requestAnimationFrame(tick);
  }));
  for(let index=0;index<30;index++){
   const target=boxes[index%Math.min(boxes.length,8)];
   await page.mouse.move(target.x+target.width/2,Math.min(760,target.y+target.height/2+index*4),{steps:2});
   await page.waitForTimeout(14);
  }
  const dragMode=await dragCadencePromise;
  const visualCadence=await visualCadencePromise;
  await page.mouse.up();
  console.info('Yius-tab frame cadence',JSON.stringify({idle,deleteMode,dragMode,visualCadence}));
  expect(idle.average).toBeLessThan(40);
  expect(deleteMode.average).toBeLessThan(40);
  expect(dragMode.average).toBeLessThan(20);
  expect(visualCadence.distinctTransforms).toBeGreaterThan(50);
  await page.close();
 });

 it('keeps batch animation cadence at fractional display scaling',async()=>{
  await clearSites();
  await seedSites(24,`Scaled animation ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(24);
  const cdp=await page.context().newCDPSession(page);
  for(const scale of [1.1,1.2]){
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:1800,height:900,deviceScaleFactor:scale,mobile:false});
   const grid=page.locator('#grid');
   const classes=await grid.getAttribute('class');
   if(!classes?.includes('batch-mode'))await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
   await expect.poll(()=>grid.getAttribute('class')).toContain('batch-mode');
   const cadence=await sampleFrameCadence(page,40);
   expect(cadence.average).toBeLessThan(25);
   expect(cadence.p95).toBeLessThan(34);
  }
  await page.close();
 });

 it.skipIf(process.env.HEADLESS==='1')('inspects compositor frame events during drag',async()=>{
  await clearSites();
  await seedSites(24,`Compositor drag ${Date.now()}`);
  const page=await context.newPage();
  await page.setViewportSize({width:1800,height:900});
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(()=>page.locator('.tile').count()).toBe(24);
  await page.locator('body').click({position:{x:4,y:200},modifiers:['Alt','Shift']});
  const boxes=await page.locator('.tile').evaluateAll(elements=>elements.map(element=>element.getBoundingClientRect().toJSON()));
  const cdp=await page.context().newCDPSession(page);
  const events:Array<{name:string;ts:number;dur?:number;ph?:string}>=[];
  cdp.on('Tracing.dataCollected',({value})=>events.push(...value as unknown as Array<{name:string;ts:number;dur?:number;ph?:string}>));
  await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,benchmark',transferMode:'ReportEvents'});
  await page.mouse.move(boxes[0].x+boxes[0].width/2,boxes[0].y+boxes[0].height/2);
  await page.mouse.down();
  await page.mouse.move(boxes[0].x+boxes[0].width/2+12,boxes[0].y+boxes[0].height/2,{steps:3});
  for(let index=0;index<45;index++){
   const target=boxes[index%Math.min(boxes.length,8)];
   await page.mouse.move(target.x+target.width/2,Math.min(760,target.y+target.height/2+index*4),{steps:2});
   await page.waitForTimeout(14);
  }
  await page.mouse.up();
  const complete=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
  await cdp.send('Tracing.end');
  await complete;
  const names=['BeginFrame','BeginMainFrame','Commit','CompositeLayers','DrawFrame','DrawLazyFrame','Animation'];
  const counts=Object.fromEntries(names.map(name=>[name,events.filter(event=>event.name===name).length]));
  const frameStats=Object.fromEntries(['BeginFrame','DrawFrame'].map(name=>{
   const times=[...new Set(events.filter(event=>event.name===name&&event.ph==='I').map(event=>event.ts))].sort((a,b)=>a-b);
   const deltas=times.slice(1).map((time,index)=>time-times[index]).sort((a,b)=>a-b);
   return [name,{count:times.length,spanMs:times.length?(times[times.length-1]-times[0])/1000:0,medianMs:deltas.length?deltas[Math.floor(deltas.length/2)]/1000:0,p95Ms:deltas.length?deltas[Math.floor(deltas.length*.95)]/1000:0,maxMs:deltas.length?deltas[deltas.length-1]/1000:0}];
  }));
  const related=Object.entries(events.reduce<Record<string,number>>((result,event)=>{if(/frame|draw|composite|raster|present|swap/i.test(event.name))result[event.name]=(result[event.name]||0)+1;return result;},{})).sort((a,b)=>b[1]-a[1]).slice(0,20);
  console.info('Yius-tab compositor drag trace',JSON.stringify({counts,frameStats,related}));
  expect(frameStats.BeginFrame.count).toBeGreaterThan(100);
  expect(frameStats.BeginFrame.medianMs).toBeLessThan(10);
  expect(frameStats.DrawFrame.count).toBeGreaterThan(100);
  expect(frameStats.DrawFrame.medianMs).toBeLessThan(10);
  expect(frameStats.DrawFrame.p95Ms).toBeLessThan(17);
  await page.close();
 });

});
