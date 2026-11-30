const params=new URLSearchParams(location.search);
const frameworkLanguage=params.get('lang')||'zh_CN';
const theme=params.get('theme')||'dark';
document.documentElement.dataset.previewLanguage=frameworkLanguage;
document.documentElement.dataset.theme=theme;

const [{t,language,applyTranslations},{setStatusText},{createSyncStatusView},{scenarioById}]=await Promise.all([
 import('../../newtab/js/i18n.js'),
 import('../../ui/components/status-feedback.js'),
 import('../../options/sync-status-view.js'),
 import('./scenarios.js')
]);

const scenario=scenarioById(params.get('scenario'));
const settings={iconTemplate:'https://icons.example/{domain}',cloud:{enabled:scenario.id!=='sync-disabled',url:'https://dav.example/yius-tab.json'}};
const view=createSyncStatusView({t,setStatusText,language,getSettings:()=>settings});
applyTranslations();

let action=null;
function report(){
 const buttons=[...document.querySelectorAll('#cloud-status-card > .actions button')].map(button=>({id:button.id,text:button.textContent,disabled:button.disabled}));
 const card=document.getElementById('cloud-status-card');
 const feedback=document.getElementById('sync-feedback');
 const content=[document.querySelector('#cloud-status-card > h2'),document.querySelector('#cloud-status-card > .actions'),feedback,document.getElementById('sync-delete-guard')].filter(element=>element&&!element.hidden);
 const contentBottom=Math.max(...content.map(element=>element.getBoundingClientRect().bottom));
 const result={
  scenario:scenario.id,
  choice:view.needsChoice(view.current()),
  buttons,
  action,
  heading:document.querySelector('h2').textContent,
  statusText:document.getElementById('sync-status').textContent,
  cardHeight:card.getBoundingClientRect().height,
  bottomGap:card.getBoundingClientRect().bottom-contentBottom,
  feedbackHeight:feedback.clientHeight,
  feedbackScrollHeight:feedback.scrollHeight,
  language:language()
 };
 window.__lab={scenario,settings,view,result};
 parent.postMessage({type:'lab:sync',...result},'*');
}

document.getElementById('sync-now').addEventListener('click',()=>{action=view.needsChoice()?'keep-local':'sync-now';report();});
document.getElementById('sync-test').addEventListener('click',()=>{action=view.needsChoice()?'keep-remote':'check-connection';report();});
document.getElementById('sync-confirm-delete').addEventListener('click',()=>{action='confirm-delete';report();});
view.render(scenario.state);
await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
report();
