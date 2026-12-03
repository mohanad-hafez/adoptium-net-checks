'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto'),{execFileSync}=require('child_process');
function importHistory(bundle,proofFile,manifestFile,diffsFile,source,receipt){
 const proof=JSON.parse(fs.readFileSync(proofFile)),manifest=JSON.parse(fs.readFileSync(manifestFile)),diffs=JSON.parse(fs.readFileSync(diffsFile));
 const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
 assert.equal(hash(fs.readFileSync(bundle)),proof.sha256);assert.equal(proof.source_ref,manifest.source_ref);assert.equal(diffs.source_ref,manifest.source_ref);
 assert(!fs.existsSync(receipt),'Prior input receipt exists');
 const git=(...a)=>execFileSync('git',['-C',source,...a],{maxBuffer:40*1024*1024});
 assert.equal(git('rev-parse','HEAD').toString().trim(),manifest.source_ref);
 assert.equal(git('status','--porcelain').toString(),'');
 git('fetch','--no-tags',path.resolve(bundle),...proof.refs.map(r=>r.name+':refs/integration-input/'+r.name.slice('refs/heads/'.length)));
 git('config','core.abbrev',proof.common_git_config['core.abbrev']);
 assert.equal(git('rev-parse','--is-shallow-repository').toString().trim(),'false');
 for(const r of manifest.files)assert.equal(hash(fs.readFileSync(path.join(source,r.path))),r.sha256,r.path);
 for(const r of manifest.english_history)assert.equal(git('log','-1','--format=%H','--',r.path).toString().trim(),r.last_commit,r.path);
 for(const r of diffs.diffs)assert.equal(hash(git('diff',r.old_sha+'..'+r.new_sha,'--',r.english)),r.sha256,r.path);
 const result={at:new Date().toISOString(),source_ref:manifest.source_ref,bundle_sha256:proof.sha256,working_inputs:manifest.files.length,english_histories:manifest.english_history.length,english_diffs:diffs.diffs.length,clean:git('status','--porcelain').toString()==='',model_calls:0};
 fs.writeFileSync(receipt,JSON.stringify(result,null,2),{flag:'wx'});return result;
}
if(require.main===module){const args=process.argv.slice(2);assert.equal(args.length,6);console.log(JSON.stringify(importHistory(...args)));}
module.exports={importHistory};
