import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';

const labDirectory=fileURLToPath(new URL('.',import.meta.url));
const siteRoot=resolve(labDirectory,'../..');
const mime={
 '.css':'text/css; charset=utf-8',
 '.html':'text/html; charset=utf-8',
 '.js':'text/javascript; charset=utf-8',
 '.json':'application/json; charset=utf-8',
 '.mjs':'text/javascript; charset=utf-8',
 '.png':'image/png',
 '.svg':'image/svg+xml',
 '.woff2':'font/woff2'
};

export function startLabServer({port=0,host='127.0.0.1'}={}){
 const server=createServer(async(request,response)=>{
  try{
   const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
   const requested=resolve(siteRoot,'.'+pathname);
   if(requested!==siteRoot&&!requested.startsWith(siteRoot+sep))throw new Error('outside root');
   let file=requested;
   const info=await stat(file);
   if(info.isDirectory())file=resolve(file,'index.html');
   const body=await readFile(file);
   response.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
   response.end(body);
  }catch{
   response.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});
   response.end('Not found');
  }
 });
 return new Promise((resolveServer,reject)=>{
  server.once('error',reject);
  server.listen(port,host,()=>{
   const address=server.address(),url=`http://${host}:${address.port}/tests/lab/`;
   resolveServer({server,url,close:()=>new Promise((resolveClose,rejectClose)=>server.close(error=>error?rejectClose(error):resolveClose()))});
  });
 });
}

const invokedDirectly=Boolean(process.argv[1])&&import.meta.url===pathToFileURL(process.argv[1]).href;
if(invokedDirectly){
 const {url}=await startLabServer({port:4173});
 console.log(`Scenario Lab: ${url}`);
 if(process.argv.includes('--open')){
  const command=process.platform==='darwin'?'open':process.platform==='win32'?'cmd':'xdg-open';
  const args=process.platform==='win32'?['/c','start','',url]:[url];
  spawn(command,args,{detached:true,stdio:'ignore'}).unref();
 }
}
