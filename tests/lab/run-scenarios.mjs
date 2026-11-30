import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {syncScenarios,iconScenarios} from './scenarios.js';
import {startLabServer} from './server.mjs';

const outputDirectory=resolve('test-results','scenario-lab');
await mkdir(outputDirectory,{recursive:true});
const {server,url,close}=await startLabServer();
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
const results=[];

async function capture(id,frame,theme,lang){
 const target=new URL(frame,url);
 target.searchParams.set('scenario',id);
 target.searchParams.set('theme',theme);
 target.searchParams.set('lang',lang);
 await page.goto(target.href);
 await page.waitForFunction(()=>Boolean(globalThis.__lab?.result));
 const result=await page.evaluate(()=>structuredClone(globalThis.__lab.result));
 const width=page.viewportSize()?.width||0;
 await page.screenshot({path:resolve(outputDirectory,`${theme}-${lang}-${width}-${id}.png`),fullPage:true});
 return result;
}

function syncFailure(scenario,result,{checkButtons=true}={}){
 const labels=result.buttons.map(button=>button.text);
 const errors=[];
 if(checkButtons&&JSON.stringify(labels)!==JSON.stringify(scenario.expectedButtons))errors.push(`buttons=${labels.join(' / ')}`);
 if(labels.length!==2)errors.push(`buttonCount=${labels.length}`);
 if(!result.heading)errors.push('card heading missing');
 if(result.cardHeight!==336)errors.push(`cardHeight=${result.cardHeight}`);
 if(result.feedbackScrollHeight>result.feedbackHeight+1)errors.push('feedback overflow');
 if(result.statusText.includes('['))errors.push('internal code visible');
 return errors;
}

function iconFailure(scenario,result){
 const errors=[];
 if(result.rootSpinner)errors.push('source row still shows a spinner');
 if(result.popupSpinner!==scenario.expectedSpinner)errors.push(`popupSpinner=${result.popupSpinner}`);
 if(result.candidateCount!==scenario.expectedCandidates)errors.push(`candidates=${result.candidateCount}`);
 return errors;
}

try{
 await page.goto(url);
 await page.click('#run-all');
 await page.waitForFunction(()=>['全部通过','需要检查'].includes(document.getElementById('scenario-status').textContent),null,{timeout:60000});
 const dashboardStatus=await page.locator('#scenario-status').textContent();
 results.push({kind:'dashboard',viewport:'interactive',id:'run-all',pass:dashboardStatus==='全部通过',errors:dashboardStatus==='全部通过'?[]:[dashboardStatus],result:{status:dashboardStatus}});
 await page.screenshot({path:resolve(outputDirectory,'scenario-dashboard.png'),fullPage:true});
 for(const viewport of [{name:'desktop',width:900,height:700},{name:'mobile',width:390,height:844}]){
  await page.setViewportSize({width:viewport.width,height:viewport.height});
  for(const scenario of syncScenarios){
   const result=await capture(scenario.id,'/tests/lab/sync-frame.html','dark','zh_CN');
   const errors=syncFailure(scenario,result);
   results.push({kind:'sync',viewport:viewport.name,id:scenario.id,pass:errors.length===0,errors,result});
  }
  for(const scenario of iconScenarios){
   const result=await capture(scenario.id,'/tests/lab/source-frame.html','dark','zh_CN');
   const errors=iconFailure(scenario,result);
   results.push({kind:'icon',viewport:viewport.name,id:scenario.id,pass:errors.length===0,errors,result});
  }
 }
 for(const lang of ['zh_TW','en','ja','ko']){
  await page.setViewportSize({width:390,height:844});
  const result=await capture('sync-remote-reset','/tests/lab/sync-frame.html','light',lang);
  const errors=syncFailure(syncScenarios.find(item=>item.id==='sync-remote-reset'),result,{checkButtons:false});
  results.push({kind:'localization',viewport:'mobile',id:`sync-remote-reset-${lang}`,pass:errors.length===0,errors,result});
 }
 await page.setViewportSize({width:390,height:844});
 const lightConflict=await capture('sync-conflict-many','/tests/lab/sync-frame.html','light','zh_CN');
 results.push({kind:'theme',viewport:'mobile',id:'sync-conflict-many-light',pass:syncFailure(syncScenarios.find(item=>item.id==='sync-conflict-many'),lightConflict).length===0,errors:syncFailure(syncScenarios.find(item=>item.id==='sync-conflict-many'),lightConflict),result:lightConflict});
}finally{
 await browser.close();
 await close();
 server.closeAllConnections?.();
}

const failed=results.filter(item=>!item.pass);
const report={generatedAt:new Date().toISOString(),passed:results.length-failed.length,failed:failed.length,results};
await writeFile(resolve(outputDirectory,'report.json'),JSON.stringify(report,null,2));
console.log(`Scenario Lab: ${report.passed} passed, ${report.failed} failed`);
if(failed.length){
 for(const failure of failed)console.error(`${failure.viewport}/${failure.id}: ${failure.errors.join(', ')}`);
 process.exitCode=1;
}
