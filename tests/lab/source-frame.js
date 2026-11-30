const params=new URLSearchParams(location.search);
const frameworkLanguage=params.get('lang')||'zh_CN';
const theme=params.get('theme')||'dark';
document.documentElement.dataset.previewLanguage=frameworkLanguage;
document.documentElement.dataset.theme=theme;

const [{t,applyTranslations,uiError},{createSourceMenu},{scenarioById}]=await Promise.all([
 import('../../newtab/js/i18n.js'),
 import('../../newtab/js/source-menu.js'),
 import('./scenarios.js')
]);
const scenario=scenarioById(params.get('scenario'));
applyTranslations();
document.getElementById('source-label').textContent=t('iconSource');
const dialog=document.getElementById('settings');
if(!dialog.open)dialog.showModal();

const items={
 website:Array.from({length:4},(_,index)=>({glyph:String.fromCharCode(65+index),width:64+index*16,height:64+index*16,url:`https://example.com/icon-${index}.png`})),
 'app-store':[
  {glyph:'A',width:512,height:512,url:'https://example.com/app-a.png',appName:'Example Notes',region:'cn',regions:['cn','us']},
  {glyph:'B',width:512,height:512,url:'https://example.com/app-b.png',appName:'Example Calendar',region:'us',regions:['us']},
  {glyph:'C',width:256,height:256,url:'https://example.com/app-c.png',appName:'Example Photos',region:'cn',regions:['cn']}
 ]
};
let action=null;
const menu=createSourceMenu({
 select:document.getElementById('source'),
 dialog,
 current:()=>'auto',
 beforeOpen:()=>{},
 loadCandidates:branch=>{
  if(scenario.mode==='loading')return new Promise(()=>{});
  if(scenario.mode==='error')throw uiError('imageTimeout');
  if(scenario.mode==='empty')return [];
  return structuredClone(items[branch]||[]);
 },
 onSelect:(kind,item)=>{action={kind,item};report();}
});

function report(){
 const root=document.getElementById('source-menu');
 const child=document.getElementById('source-submenu');
 const branchButton=root?.querySelector(`[data-source="${scenario.branch}"]`);
 const spinner=child?.querySelector('.source-empty.is-loading');
 const result={
  scenario:scenario.id,
  branch:scenario.branch,
  action,
  rootSpinner:Boolean(branchButton?.classList.contains('is-loading')),
  popupSpinner:Boolean(spinner),
  popupText:child?.querySelector('.source-empty')?.textContent??'',
  candidateCount:child?.querySelectorAll('.source-candidate').length??0,
  menuOpen:Boolean(root&&!root.hidden)
 };
 window.__lab={scenario,menu,result};
 parent.postMessage({type:'lab:icon',...result},'*');
}

void menu.browse(scenario.branch);
await new Promise(resolve=>setTimeout(resolve,80));
report();
