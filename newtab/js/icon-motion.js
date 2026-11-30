const states=new WeakMap();

export async function presentIcon(slot,next,key,{animate=true}={}){
 let state=states.get(slot);if(!state){state={version:0,key:null,timer:0};states.set(slot,state);}
 if(state.key===key)return;state.key=key;const version=++state.version;
 const image=next.querySelector('img');if(image)try{await image.decode();}catch{if(version===state.version)state.key=null;return;}
 if(version!==state.version)return;
 clearTimeout(state.timer);slot.querySelectorAll('.icon-outgoing').forEach(el=>el.remove());
 const previous=slot.firstElementChild;
 if(!animate||!previous||matchMedia('(prefers-reduced-motion: reduce)').matches){slot.replaceChildren(next);slot.classList.remove('is-changing');return;}
 previous.classList.remove('icon-incoming');previous.classList.add('icon-outgoing');next.classList.add('icon-incoming');slot.append(next);slot.classList.remove('is-changing');

 void slot.offsetWidth;slot.classList.add('is-changing');
 state.timer=setTimeout(()=>{if(version!==state.version)return;slot.replaceChildren(next);next.classList.remove('icon-incoming');slot.classList.remove('is-changing');},360);
}

const fingerprints=new WeakMap();
export function artworkFingerprint(blob){if(!fingerprints.has(blob))fingerprints.set(blob,blob.arrayBuffer().then(bytes=>crypto.subtle.digest('SHA-256',bytes)).then(hash=>[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('')));return fingerprints.get(blob);}
