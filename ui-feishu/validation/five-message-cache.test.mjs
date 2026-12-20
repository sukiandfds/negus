import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createMediaService } from '../../windows/server/media/media-service.mjs';
import { createMediaRoutes } from '../../windows/server/media/routes.mjs';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
const require = createRequire(realpathSync(new URL('../node_modules/vite/package.json', import.meta.url)));
const { chromium } = require(require.resolve('playwright',{paths:[new URL('..',import.meta.url).pathname,
  homedir()+'/.cache/codex-runtimes/codex-primary-runtime/dependencies/node']}));

test('list restores five from IndexedDB before the conditional response, archived pages persist and images stay closed', async t => {
  const bundle = await require('esbuild').build({stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import {useConversationSession} from './shared/features/conversations/hooks/useConversationSession';
    import {usePageSnapshot} from './shared/features/project-directory/hooks/usePageSnapshot';
    import {readHistoryCache,flushConversationSnapshot} from './shared/features/conversations/data/conversationSnapshot';
    import {pinStore} from './shared/features/project-directory/data/conversationPins';
    import {RenderedImage} from './shared/features/conversations/rendering/RenderedImage';
    const archive=location.search==='?archive';
    const sessions=Array.from({length:26},(_,i)=>({threadId:'t'+i,title:'row'+i,archived:archive,
      sourceRevision:'r1',updatedAt:new Date(1700000000000-i*1000).toISOString()}));
    const directory={projects:[],statusByThread:{},contextByThread:{},loading:false};
    const rooms=[];
    pinStore.apply({revision:1,times:{t24:1}});
    function List(){
      const c=useConversationSession({selectedId:'t23',sessions,cachedSessions:[],partialSessionIds:[]});
      const view=usePageSnapshot({...c,sessions,archivedView:archive,initialSyncReady:true},directory,rooms,'','');
      const {session,syncing}=view.conversations;
      window.inspect=async()=>{await flushConversationSnapshot();return Promise.all(sessions.map(async s=>(await readHistoryCache(s.threadId,true))?.session.messages.length))};
      window.state=c;
      return <main data-ready={!syncing}>{sessions.map(row=><button key={row.threadId} onClick={()=>c.selectSession(row.threadId)}>{row.title}</button>)}
        {session?.messages.map(m=><article key={m.id}>{m.text}{m.source&&<RenderedImage source={m.source} alt="image"/>}</article>)}</main>;
    }
    createRoot(document.body).render(<List/>);`,loader:'tsx',resolveDir:new URL('..',import.meta.url).pathname},
    bundle:true,write:false,jsx:'automatic',loader:{'.module.css':'empty','.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const root=await mkdtemp(join(tmpdir(),'negus-five-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const file=join(root,'image.png');
  const sharp=createRequire(new URL('../../windows/server/media/media-service.mjs',import.meta.url))('sharp');
  await sharp({create:{width:640,height:300,channels:3,background:'red'}}).png().toFile(file);
  const media=createMediaService({uploadRoot:join(root,'uploads')});
  const ref=media.reference(file);
  const serve=createMediaRoutes(media);
  const server=createServer((req,res)=>serve(req,res,new URL(req.url,'http://localhost')));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror',error=>console.error(error.message));
  const bodies=[], reads=[], images=[];
  let gate, revision='r1';
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<body></body>'});
    if(url.pathname.startsWith('/api/media/')) {images.push(url.pathname+url.search);return route.continue()}
    if(url.pathname!=='/api/session')return route.fulfill({json:{}});
    const id=url.searchParams.get('threadId'), limit=Number(url.searchParams.get('limit'));
    const version=id==='t24'?revision:'r1';
    reads.push([id,limit]);
    if(gate)await gate;
    const same=url.searchParams.get('sourceRevision')===version;
    if(!same)bodies.push(id);
    const messages=id==='t25'?[]:Array.from({length:5},(_,i)=>({id:id+'-'+i,role:'assistant',text:id+' reply '+i,
      source:id==='t24'&&i===4?ref.url:undefined}));
    await route.fulfill({json:{sourceRevision:version,historyFormatVersion:5,status:{threadId:id,active:false,phase:'idle'},queue:[],
      session:same?null:{threadId:id,sourceRevision:version,messages,hasMore:!!messages.length,nextBefore:30}}});
  });
  const open=async search=>{await page.goto(origin+'/'+search);await page.addScriptTag({content:bundle.outputFiles[0].text})};
  const finish=async()=>{await page.waitForSelector('main[data-ready=true]');return page.evaluate(()=>window.inspect())};
  await open('');
  const counts=[...Array(25).fill(5),0];
  assert.deepEqual(await finish(),counts);
  assert.equal(reads[0][0],'t23');
  assert.equal(bodies.length,26);
  assert.ok(reads.every(([,limit])=>limit===5));
  bodies.length=0;
  let release;
  gate=new Promise(resolve=>{release=resolve});
  await open('');
  await page.getByText('t23 reply 4').waitFor();
  assert.equal(await page.locator('article').count(),5);
  release(); gate=null;
  assert.deepEqual(await finish(),counts);
  assert.deepEqual(bodies,[]);
  revision='r2';
  await open('?archive');
  assert.deepEqual(await finish(),counts);
  assert.deepEqual(bodies,['t24']);
  await open('');
  assert.deepEqual(await finish(),counts);
  assert.deepEqual(bodies,['t24']);
  assert.deepEqual(images,[]);
  await page.getByRole('button',{name:'row24',exact:true}).click();
  await page.getByText('t24 reply 4').waitFor();
  await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth===320);
  assert.ok(images.includes(ref.url+'?preview=1'));
  await page.evaluate(async()=>{
    const {store}=window.state;
    store.addMessage('t24',{id:'optimistic-err',role:'user',submissionId:'err',text:'retry',deliveryState:'failed'});
  });
  await page.getByText('retry').waitFor();
  assert.equal((await finish())[24],6);
  await open('');
  await finish();
  await page.getByRole('button',{name:'row24',exact:true}).click();
  await page.getByText('retry').waitFor();
  assert.equal(await page.locator('article').count(),6);
});
