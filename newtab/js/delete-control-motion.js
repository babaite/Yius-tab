import {motionMs} from '../../ui/motion.js';

const enterEasing='cubic-bezier(.16,1,.3,1)';
const exitEasing='cubic-bezier(.4,0,1,1)';
const prefersReducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

function cancelAnimations(button){
 for(const animation of button.getAnimations())animation.cancel();
}

export function concealDeleteControl(button){
 if(!button)return;
 cancelAnimations(button);
 button.dataset.deleteMotion='hidden';
 button.style.visibility='hidden';
}

export function showDeleteControl(button){
 if(!button)return;
 const state=button.dataset.deleteMotion;
 if(state==='shown'){
  button.style.visibility='visible';
  return;
 }
 cancelAnimations(button);
 button.dataset.deleteMotion='showing';
 button.style.visibility='visible';
 if(prefersReducedMotion()){
  button.dataset.deleteMotion='shown';
  return;
 }
 const animation=button.animate([{transform:'scale(.62)'},{transform:'scale(1)'}],{duration:motionMs('time-160',160),easing:enterEasing});
 animation.finished.catch(()=>{}).finally(()=>{
  if(button.dataset.deleteMotion==='showing')button.dataset.deleteMotion='shown';
 });
}

export function hideDeleteControl(button){
 if(!button)return Promise.resolve();
 cancelAnimations(button);
 button.style.visibility='visible';
 if(prefersReducedMotion()){
  concealDeleteControl(button);
  return Promise.resolve();
 }
 button.dataset.deleteMotion='hiding';
 const animation=button.animate([{transform:'scale(1)'},{transform:'scale(0)'}],{duration:motionMs('time-180',180),easing:exitEasing});
 return animation.finished.catch(()=>{}).finally(()=>{
  if(button.dataset.deleteMotion==='hiding'){
   button.dataset.deleteMotion='hidden';
   button.style.visibility='hidden';
  }
 });
}
