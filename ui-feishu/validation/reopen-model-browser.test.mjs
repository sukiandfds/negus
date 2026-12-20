import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createModelExecutionRecords } from '../../windows/server/models/model-execution-records.mjs';
import { employeeSelection, employeeContext } from '../../windows/server/employees/employee-model.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || '/Users/hans/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const home = mkdtempSync(path.join(tmpdir(),'model-reopen-'));
const oldHome = process.env.HOME;
process.env.HOME = home;
mkdirSync(path.join(home,'.codex'));
writeFileSync(path.join(home,'.codex/negus-models.json'),JSON.stringify({models:[{slug:'gpt-6.3-astra',default_reasoning_level:'low',supported_reasoning_levels:[{effort:'low'}]}]}));
const records = createModelExecutionRecords(path.join(home,'test.sqlite'));
const profile = {mainThreadId:'employee',model:'gpt-6.3-astra',modelProviderId:'current',reasoningEffort:'low'};
records.active({...profile,threadId:'employee',turnId:'a',submissionId:'a'});
records.recordOutput('employee','a');
records.terminal('employee','a',null,{completed:true});
records.active({...profile,model:'gpt-6.2-sol',threadId:'employee',turnId:'b',submissionId:'b'});
records.terminal('employee','b',new Error('failed'),{failed:true});
const context = employeeContext(profile,null,await employeeSelection(profile,records));
records.rememberSuccess('ordinary',{model:'ccswitch_test::gpt-6.3-astra',reasoningEffort:'low'});
records.rememberSuccess('explicit',{model:'gpt-6.3-astra',reasoningEffort:'high'});
records.close();
const ordinary = records.lastSuccess('ordinary');
assert.equal(records.lastSuccess('explicit').reasoningEffort,'high');
records.close();
process.env.HOME = oldHome;
const vite=await createServer({root:path.resolve('ui-feishu'),configFile:false,optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','lucide-react']},esbuild:{jsx:'automatic'},define:{__APP_BUILD_ID__:'"reopen"'},server:{host:'127.0.0.1',port:0}});
await vite.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
  const page=await browser.newPage({viewport:{width:410,height:900}});
  page.setDefaultTimeout(3000);await page.route(vite.resolvedUrls.local[0]+'api/**',r=>r.fulfill({json:{providerId:'current',model:'gpt-6.2-sol',effort:'medium',archivedProviderIds:[]}}));
  await page.route('**/test-reopen',r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));
  await page.goto(vite.resolvedUrls.local[0]+'test-reopen?agent=employee');
  page.on('pageerror',e=>console.error(e.message));
  await page.evaluate(async()=>{
    const {createElement:h}=(await import('/node_modules/.vite/deps/react.js')).default;
    const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js')).default;
    const {useConversationModel}=await import('/shared/features/conversations/hooks/useConversationModel.ts');
    const {ModelSettingsControl}=await import('/shared/features/models/components/ModelSettingsControl.tsx');
    const {acceptSavedDefaults}=await import('/shared/features/models/model/modelDefaults.ts');
    acceptSavedDefaults({providerId:'current',model:'gpt-6.2-sol',effort:'medium',archivedProviderIds:[]});
    const root=createRoot(document.querySelector('#root'));
    function App({id,context}){
      const session=id==='unknown'?null:{conversationKind:id==='employee'?'direct':'ordinary',messages:[],
        model:'gpt-6.3-astra',reasoningEffort:'low',explicitInitialModel:id==='chosen'};
      const {controls:c}=useConversationModel({selectedId:id,composerKey:id,selectedIdRef:{current:id},loadingSession:!context,session,store:{synced:new Set(context?[id]:[])}},{},{ready:!!context,status:{threadId:id,...context}},{active:false},{current:null},'');
      return h(ModelSettingsControl,{models:c.models,currentModel:c.visibleModel,currentEffort:c.visibleEffort,onModelChange:c.changeModel});
    }
    window.show=(id,context)=>root.render(h(App,{id,context}));
  });
  const show=async(id,context)=>{await page.evaluate(([id,c])=>window.show(id,c),[id,context]);await page.waitForFunction(()=>document.querySelector('button'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return page.locator('body').innerText()};
  const pending=await show('employee');
  await page.evaluate(()=>history.replaceState(null,'','?thread=employee'));
  assert.doesNotMatch(await show('unknown'),/Sol/);
  const saved=await show('employee',context);
  const normal=await show('ordinary',{lastSuccessfulSettings:ordinary});
  console.log({pending,saved,normal});
  assert.doesNotMatch(pending,/Sol/);
  assert.match(saved,/Astra · Low/);
  assert.match(normal,/Astra · Low/);
  assert.match(await show('chosen',{lastSuccessfulSettings:null}),/Astra · Low/);
  assert.match(await show('default',{lastSuccessfulSettings:null}),/Sol/);
  assert.match(await show('employee',{lastSuccessfulSettings:null}),/Sol/);
}finally{await browser.close();await vite.close();rmSync(home,{recursive:true,force:true})}
