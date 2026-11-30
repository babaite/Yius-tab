const colors=new Map();
let colorCanvas,mixCanvas;

function hex(channels){
 return '#'+channels.map(value=>Math.max(0,Math.min(255,Math.round(value))).toString(16).padStart(2,'0')).join('');
}
function channels(value){
 const match=/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value);
 return match?match.slice(1).map(channel=>parseInt(channel,16)):[0,0,0];
}
function relativeLuminance(value){
 return channels(value).reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0)/255;
}
function contrast(first,second){
 const high=Math.max(first,second),low=Math.min(first,second);return (high+.05)/(low+.05);
}
function tonalMix(source,target,sourceWeight){
 try{
  mixCanvas??=document.createElement('canvas');mixCanvas.width=mixCanvas.height=1;const ctx=mixCanvas.getContext('2d',{willReadFrequently:true});
  ctx.clearRect(0,0,1,1);ctx.fillStyle=`color-mix(in oklch, ${source} ${sourceWeight}%, ${target})`;ctx.fillRect(0,0,1,1);
  const pixel=ctx.getImageData(0,0,1,1).data;return hex([pixel[0],pixel[1],pixel[2]]);
 }catch{return sourceWeight<50?'#f5f5f4':'#111214';}
}

export function colorAlpha(value){
 if(!value)return 0;
 try{
  colorCanvas??=document.createElement('canvas');colorCanvas.width=colorCanvas.height=1;const ctx=colorCanvas.getContext('2d',{willReadFrequently:true});
  ctx.clearRect(0,0,1,1);ctx.fillStyle='rgba(0,0,0,0)';ctx.fillStyle=value;ctx.fillRect(0,0,1,1);
  return ctx.getImageData(0,0,1,1).data[3];
 }catch{return 0;}
}

export function transparentColor(value){return colorAlpha(value)<16;}

export function suggestedBackgroundForImageURL(url){
 if(!url)return Promise.resolve(null);
 if(colors.has(url))return colors.get(url);
 const pending=(async()=>{
  const image=new Image();image.src=url;image.decoding='async';
  try{await image.decode();}catch{return null;}
  const size=64,canvas=document.createElement('canvas');canvas.width=canvas.height=size;const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const scale=Math.min(size/image.naturalWidth,size/image.naturalHeight),width=image.naturalWidth*scale,height=image.naturalHeight*scale,left=(size-width)/2,top=(size-height)/2;
  ctx.clearRect(0,0,size,size);ctx.drawImage(image,left,top,width,height);
  const data=ctx.getImageData(0,0,size,size).data;
  let minX=size,minY=size,maxX=-1,maxY=-1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(data[(y*size+x)*4+3]>24){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  if(maxX<minX||maxY<minY)return null;
  let red=0,green=0,blue=0,weight=0,chromaticWeight=0;
  const bins=Array.from({length:24},()=>0),binRed=Array(24).fill(0),binGreen=Array(24).fill(0),binBlue=Array(24).fill(0);
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
   const at=(y*size+x)*4,alpha=data[at+3]/255;if(alpha<.12)continue;
   const r=data[at],g=data[at+1],b=data[at+2],max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
   red+=r*alpha;green+=g*alpha;blue+=b*alpha;weight+=alpha;
   if(delta<18||max<40)continue;
   let hue=max===r?(g-b)/delta+(g<b?6:0):max===g?(b-r)/delta+2:(r-g)/delta+4;hue=(hue*60)%360;
   const bin=Math.min(23,Math.floor(hue/15)),binWeight=(delta/max)*alpha;
   bins[bin]+=binWeight;binRed[bin]+=r*binWeight;binGreen[bin]+=g*binWeight;binBlue[bin]+=b*binWeight;chromaticWeight+=binWeight;
  }
  if(!weight)return null;
  const visibleColor=hex([red/weight,green/weight,blue/weight]),visibleLuminance=relativeLuminance(visibleColor),monochrome=chromaticWeight/weight<.08;
  if(monochrome)return {color:visibleLuminance<.5?'#f5f5f4':'#111214',monochrome:true};
  const dominant=Math.max(...bins),index=bins.indexOf(dominant);
  const source=dominant>0?hex([binRed[index]/dominant,binGreen[index]/dominant,binBlue[index]/dominant]):visibleColor;
  const sourceLuminance=relativeLuminance(source),background=sourceLuminance<.56?tonalMix(source,'#fff',12):tonalMix(source,'#000',22);
  const contrasted=contrast(sourceLuminance,relativeLuminance(background))>=2.2;
  return {color:contrasted?background:(sourceLuminance<.5?'#f5f5f4':'#111214'),monochrome:false};
 })();
 colors.set(url,pending);return pending;
}
