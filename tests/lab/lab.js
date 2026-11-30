import {scenarios,syncScenarios} from './scenarios.js';

const iframe=document.getElementById('preview');
const list=document.getElementById('scenario-list');
const theme=document.getElementById('theme');
const language=document.getElementById('language');
const viewport=document.getElementById('viewport');
const runAll=document.getElementById('run-all');
const title=document.getElementById('scenario-title');
const status=document.getElementById('scenario-status');
const summary=document.getElementById('summary');
const facts=document.getElementById('facts');
const eventLog=document.getElementById('event-log');
let selected=null,lastResult=null,pendingResolve=null,runToken=0;

function button(scenario){
 const element=document.createElement('button');
 element.type='button';
 element.className='scenario';
 element.dataset.id=scenario.id;
 element.textContent=scenario.label;
 element.onclick=()=>loadScenario(scenario);
 return element;
}
for(const group of [...new Set(scenarios.map(scenario=>scenario.group))]){
 const heading=document.createElement('p');heading.className='group-title';heading.textContent=group;list.append(heading);
 for(const scenario of scenarios.filter(item=>item.group===group))list.append(button(scenario));
}

function frameURL(scenario){
 const frame=scenario.id.startsWith('icon-')?'source-frame.html':'sync-frame.html';
 const search=new URLSearchParams({scenario:scenario.id,theme:theme.value,lang:language.value});
 return `${frame}?${search}`;
}
function setViewport(){
 iframe.classList.toggle('mobile',viewport.value==='390');
 iframe.classList.toggle('wide',viewport.value==='1440');
}
function loadScenario(scenario){
 selected=scenario;title.textContent=scenario.label;status.textContent='运行中';status.className='';
 for(const item of list.querySelectorAll('.scenario'))item.classList.toggle('active',item.dataset.id===scenario.id);
 const promise=new Promise(resolve=>{pendingResolve=resolve;});
 iframe.src=frameURL(scenario);
 return promise;
}
function factsFor(result){
 const entries=result.type==='lab:sync'?[
  ['状态',result.choice?'等待选择':'普通同步'],
  ['按钮',result.buttons.map(item=>item.text).join(' / ')],
  ['卡片高度',`${result.cardHeight}px`],
  ['底部留空',`${Math.round(result.bottomGap)}px`],
  ['文字溢出',result.feedbackScrollHeight>result.feedbackHeight?'是':'否'],
  ['点击动作',result.action||'未点击']
 ]:[
  ['来源',result.branch],
  ['来源按钮转圈',result.rootSpinner?'是':'否'],
  ['浮窗转圈',result.popupSpinner?'是':'否'],
  ['浮窗文字',result.popupText||'（空）'],
  ['候选数量',String(result.candidateCount)],
  ['点击动作',result.action?JSON.stringify(result.action):'未点击']
 ];
 facts.replaceChildren(...entries.flatMap(([key,value])=>{const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=key;dd.textContent=value;return [dt,dd];}));
}
function validate(scenario,result){
 if(result.type==='lab:sync'){
  const texts=result.buttons.map(item=>item.text);
  return JSON.stringify(texts)===JSON.stringify(scenario.expectedButtons)&&result.bottomGap<=32.5&&result.feedbackScrollHeight<=result.feedbackHeight+1&&!result.statusText.includes('[');
 }
 return !result.rootSpinner&&result.popupSpinner===scenario.expectedSpinner&&result.candidateCount===scenario.expectedCandidates;
}
addEventListener('message',event=>{
 if(event.source!==iframe.contentWindow)return;
 const result=event.data;if(!result?.type?.startsWith('lab:'))return;
 lastResult=result;factsFor(result);eventLog.textContent=JSON.stringify(result,null,2);
 const pass=selected&&validate(selected,result);
 status.textContent=pass?'通过':'需要检查';status.className=pass?'pass':'fail';
 summary.textContent=pass?'当前场景符合预期。':'当前场景与预期不一致，请查看右侧数据。';
 if(pendingResolve){const resolve=pendingResolve;pendingResolve=null;resolve({result,pass});}
});

theme.onchange=()=>selected&&loadScenario(selected);
language.onchange=()=>selected&&loadScenario(selected);
viewport.onchange=setViewport;
runAll.onclick=async()=>{
 const token=++runToken,results=[];
 runAll.disabled=true;
 for(const scenario of scenarios){
  if(token!==runToken)break;
  const outcome=await Promise.race([loadScenario(scenario),new Promise(resolve=>setTimeout(()=>resolve({pass:false,result:{timeout:true}}),5000))]);
  results.push({id:scenario.id,...outcome});
 }
 const failed=results.filter(item=>!item.pass);
 summary.textContent=`共运行 ${results.length} 个场景，${results.length-failed.length} 个通过，${failed.length} 个失败。`;
 eventLog.textContent=JSON.stringify(results,null,2);
 status.textContent=failed.length?'需要检查':'全部通过';status.className=failed.length?'fail':'pass';
 runAll.disabled=false;
};

setViewport();
await loadScenario(syncScenarios.find(item=>item.id==='sync-complete'));
