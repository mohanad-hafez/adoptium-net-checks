'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const {applyCompleted}=require('./translation_metadata.cjs');
async function orchestrate(io){
 const record={started_at:new Date(io.now()).toISOString(),status:'running',phases:[],code:[]};let previous='';
 const save=()=>io.save(structuredClone(record));
 const budget=()=>{if(io.now()>=io.deadline)throw Error('Source sixty-minute deadline reached');};
 async function model(kind,context){
  budget();const row={kind,started_at:new Date(io.now()).toISOString()};record.phases.push(row);save();
  try{await io.model({kind,context,resume:kind==='publish'});row.status='returned';}catch(e){row.status='failed';row.error=e.message;throw e;}finally{row.finished_at=new Date(io.now()).toISOString();save();}
  const raw=io.outputs();if(!raw.startsWith(previous))throw Error('Source output history changed');previous=raw;
  return raw.split(/\r?\n/).filter(x=>x.trim()).map(x=>{const r=JSON.parse(x);if(!r||typeof r.type!=='string')throw Error('Invalid source output');return{...r,type:r.type.replaceAll('-','_')};});
 }
 try{
  const prepared=await model('translate',null);
  if(prepared.some(x=>['create_pull_request','noop','report_incomplete'].includes(x.type)))throw Error('Translation did not reach the required metadata handoff');
  const ready=prepared.filter(x=>x.type==='record_translation_ready');if(ready.length!==1||typeof ready[0].completion!=='string')throw Error('Missing translation completion declaration');
  const completion=JSON.parse(ready[0].completion);budget();
  const code={started_at:new Date(io.now()).toISOString()};record.code.push(code);save();
  code.result=await io.code(completion);code.finished_at=new Date(io.now()).toISOString();save();
  const final=await model('publish',code.result);
  if(final.filter(x=>x.type==='record_translation_ready').length!==1)throw Error('Repeated translation handoff');
  if(final.some(x=>['noop','report_incomplete'].includes(x.type)))throw Error('Source translation task remained incomplete');
  if(final.filter(x=>x.type==='create_pull_request').length!==io.expectedLocaleCount)throw Error('Expected one source PR intent per locale');
  record.branch_checks=await io.verifyFinal(final.filter(x=>x.type==='create_pull_request'));record.status='publication_requested';record.finished_at=new Date(io.now()).toISOString();save();return record;
 }catch(e){record.status='failed';record.error=e.message;record.finished_at=new Date(io.now()).toISOString();save();throw e;}
}
async function main(argv=process.argv.slice(2)){
 const [command,...args]=argv,at=args.indexOf('--prompt-file');if(!command||at<0||!args[at+1])throw Error('Missing native prompt binding');
 const source=process.env.TRANSLATION_SOURCE_ROOT,queue=process.env.GH_AW_SAFE_OUTPUTS;
 if(!source||!queue||process.env.GH_AW_ENGINE_CWD!==source)throw Error('Missing exact native source directory');
 const manifest=JSON.parse(fs.readFileSync(process.env.TRANSLATION_MANIFEST));
 const recovered=JSON.parse(fs.readFileSync(process.env.TRANSLATION_VERIFIED_DIFFS));
 const config=JSON.parse(fs.readFileSync(process.env.GH_AW_AWF_CONFIG_PATH));
 if(config.container.agentTimeout!==60||config.apiProxy.maxRuns!==160||config.apiProxy.modelFallback?.enabled!==false||config.apiProxy.enableTokenSteering!==false)throw Error('Common source runtime differs');
 if(fs.existsSync(queue)&&fs.readFileSync(queue,'utf8').trim())throw Error('Prior source output queue exists');
 const expected=manifest.localized_states.filter(x=>x.outdated),allowed=new Set(expected.map(x=>x.path));
 const git=(...a)=>cp.execFileSync('git',['-C',source,...a],{encoding:'utf8',maxBuffer:4*1024*1024});
 function scope(){
  if(git('ls-files','--others','--exclude-standard').trim())throw Error('Unexpected untracked source files');
  for(const p of git('diff','--name-only',manifest.source_ref).split(/\r?\n/).filter(Boolean))if(!allowed.has(p))throw Error('Out-of-scope source edit: '+p);
 }
 const original=fs.readFileSync(args[at+1],'utf8'),dir='/tmp/gh-aw/translation-controller',deadline=Date.now()+3600000,session=crypto.randomUUID();fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'conversation.json'),JSON.stringify({session_id:session}),{flag:'wx'});
 const {phaseArguments}=require('./lock_phase_controller.cjs');
 const model=async phase=>{
  const promptFile=path.join(dir,phase.kind+'-prompt.txt');
  const instruction=phase.resume?'The workflow has updated the page-based-on attributes directly. Continue the same source task from PR creation. Preserve all six translated files and the source quality rules. Create one draft PR per locale with the original title/body requirements and mapped owned reviewers. Do not repeat metadata updates or record_translation_ready. Actual code result:\n'+JSON.stringify(phase.context):'Follow the complete source translation instructions, except stop before updating page-based-on attributes or requesting any PR. Determine every outdated translation and its actual English diff. Translate all six outdated files while keeping their page-based-on attributes unchanged. Then call record_translation_ready once with completion containing a JSON string: {source_ref,files:[{path,status:"completed",input_sha256,output_sha256,english_diff_sha256}]}. Include every outdated file exactly once. Compute input hashes from the frozen originals and output hashes from your actual translated bytes. English diff hashes refer to the frozen native diff bytes. Do not declare completion if any file is unfinished. The workflow will validate the declaration, update only metadata directly, and resume this exact conversation for PR creation.';
  fs.writeFileSync(promptFile,(phase.resume?'':original+'\n\n')+'## Workflow-controlled phase\n'+instruction+'\n',{flag:'wx'});
  const offset=fs.existsSync(queue)?fs.statSync(queue).size:0,started=Date.now();
  const child=cp.spawnSync(process.execPath,[path.join(__dirname,'lock_native_phase_harness.cjs'),command,...phaseArguments(args,promptFile,session,phase.resume)],{cwd:source,env:{...process.env,GH_AW_PHASE_SAFE_OUTPUT_OFFSET:String(offset),GH_AW_HARNESS_MAX_RETRIES:'0'},stdio:'inherit',timeout:Math.max(1,deadline-Date.now()),killSignal:'SIGTERM'});
  const {captureNativeTelemetry,verifyNativeTelemetry}=require('./lock_phase_evidence.cjs');let evidence;try{evidence=captureNativeTelemetry(dir,phase.kind);}catch(e){if(!child.error&&child.status===0)throw e;}
  if(child.error)throw child.error;if(child.status!==0)throw Error('Native translation phase failed: '+String(child.status||child.signal));verifyNativeTelemetry(evidence,{notBeforeMs:started,strategy:phase.resume?'resume':'restart'});scope();
 };
 const code=async completion=>{scope();const start=process.hrtime.bigint();const updates=applyCompleted(source,manifest,completion,recovered);const result={updates,seconds:Number(process.hrtime.bigint()-start)/1e9,direct_model_calls:0};fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(result,null,2),{flag:'wx'});return result;};
 const verifyFinal=async intents=>{
  scope();const seen=new Set(),locales=new Set(),checks=[];
  for(const item of intents){
   if(typeof item.branch!=='string'||!item.branch||item.branch.startsWith('-'))throw Error('Missing native PR branch');
   const ref='refs/heads/'+item.branch;git('check-ref-format',ref);
   const commit=git('rev-parse','--verify',ref+'^{commit}').trim();
   if(git('merge-base',manifest.source_ref,commit).trim()!==manifest.source_ref)throw Error('PR branch has a different source base');
   const changed=git('diff','--name-only',manifest.source_ref,commit).split(/\r?\n/).filter(Boolean);
   if(!changed.length)throw Error('Empty source translation PR');
   const group=new Set();
   for(const p of changed){
    const r=expected.find(x=>x.path===p);if(!r||seen.has(p))throw Error('Repeated or out-of-scope translation PR file');
    const text=git('cat-file','blob',commit+':'+p),matches=[...text.matchAll(/^:page-based-on:[ \t]*(.*?)(\r?)$/gm)];
    if(matches.length!==1||matches[0][1]!==r.new_english_sha)throw Error('Final source metadata mismatch');
    seen.add(p);group.add(r.locale);
   }
   if(group.size!==1||locales.has([...group][0]))throw Error('Expected one independent source PR per locale');
   locales.add([...group][0]);checks.push({branch:item.branch,commit,locale:[...group][0],files:changed});
  }
  if(seen.size!==expected.length)throw Error('Some translated files have no PR intent');
  return checks;
 };
 return orchestrate({now:Date.now,deadline,model,code,verifyFinal,expectedLocaleCount:new Set(expected.map(x=>x.locale)).size,outputs:()=>fs.existsSync(queue)?fs.readFileSync(queue,'utf8'):'',save:r=>fs.writeFileSync(path.join(dir,'RESULT.json'),JSON.stringify(r,null,2))});
}
if(require.main===module)main().catch(e=>{process.stderr.write('translation-controller: '+e.message+'\n');process.exitCode=1;});
module.exports={orchestrate,main};
