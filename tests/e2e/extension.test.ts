import {beforeAll,describe,expect,it} from 'vitest';
import type {Worker} from 'playwright';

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

 it('renders bookmarks in the new-tab grid',async()=>{
  const folderId=await managedFolderId(),title=`E2E grid ${Date.now()}`;
  await worker.evaluate(async({folderId,title})=>{
   await chrome.bookmarks.create({parentId:folderId,title,url:'https://example.com/'});
  },{folderId,title});
  const page=await context.newPage();
  await page.goto(extensionURL('newtab/index.html'));
  await expect.poll(async()=>page.locator('.tile .label').allTextContents()).toContain(title);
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

 it('removes a batch of bookmarks from the browser tree',async()=>{
  const folderId=await managedFolderId(),prefix=`E2E delete ${Date.now()}`;
  const ids=await worker.evaluate(async({folderId,prefix})=>{
   const nodes=await Promise.all([1,2,3].map(index=>chrome.bookmarks.create({parentId:folderId,title:prefix+' '+index,url:`https://example.com/${index}`})));
   await Promise.all(nodes.map(node=>chrome.bookmarks.remove(node.id)));
   return nodes.map(node=>node.id);
  },{folderId,prefix});
  const remaining=await worker.evaluate(async ids=>{
   const results=await Promise.all(ids.map(id=>chrome.bookmarks.get(id).catch(()=>null)));
   return results.filter(Boolean);
  },ids);
  expect(remaining).toEqual([]);
 });
});
