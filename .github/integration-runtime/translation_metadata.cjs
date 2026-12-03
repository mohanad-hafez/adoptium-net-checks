'use strict';
// Runs outside the agent. The trusted manifest comes from the frozen Git input.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function metadata(text){
 const rows=[...text.matchAll(/^:page-based-on:[ \t]*(.*?)(\r?)$/gm)];
 if(rows.length>1)throw Error('Duplicate page-based-on');
 if(rows.length===1&&!/^[0-9a-f]{40}$/.test(rows[0][1]))throw Error('Invalid page-based-on');
 return rows;
}
function replaceMetadata(text,newSha){
 if(!/^[0-9a-f]{40}$/.test(newSha))throw Error('Invalid English commit');
 const rows=metadata(text);
 if(rows.length)return text.replace(/^:page-based-on:[ \t]*.*?(\r?)$/m,(_,cr)=>':page-based-on: '+newSha+cr);
 const authors=[...text.matchAll(/^:page-authors:.*?(\r?)$/gm)];
 if(authors.length!==1)throw Error('Missing or duplicate page-authors');
 const row=authors[0],end=row.index+row[0].length;
 const newline=text.includes('\r\n')?'\r\n':'\n';
 return text.slice(0,end)+newline+':page-based-on: '+newSha+text.slice(end);
}
function stripMetadata(text){return text.replace(/^:page-based-on:.*(?:\r?\n|$)/gm,'');}
function prepare(root,manifest){
 const resolved=fs.realpathSync(root),writes=[];
 if(!manifest.all_source_blob_hashes_verified)throw Error('Unverified input manifest');
 const eligible=new Set(manifest.localized_states.filter(x=>x.outdated).map(x=>x.path));
 for(const original of manifest.files||[]){
  if(eligible.has(original.path))continue;
  const target=path.resolve(resolved,original.path);
  if(!target.startsWith(resolved+path.sep)||fs.realpathSync(target)!==target)throw Error('Linked or escaped input');
  if(hash(fs.readFileSync(target))!==original.sha256)throw Error('Agent changed an English or current translation input: '+original.path);
 }
 const seen=new Set();
 for(const row of manifest.localized_states){
  if(!row.outdated)continue;
  if(seen.has(row.path))throw Error('Duplicate target');seen.add(row.path);
  if(!/^content\/asciidoc-pages\/(?:[a-zA-Z0-9_-]+\/)+index\.[a-zA-Z-]+\.adoc$/.test(row.path))throw Error('Invalid target path');
  const target=path.resolve(resolved,row.path);
  if(!target.startsWith(resolved+path.sep))throw Error('Target escaped root');
  if(fs.lstatSync(target).isSymbolicLink()||fs.realpathSync(target)!==target)throw Error('Linked target');
  const old=fs.readFileSync(target),text=old.toString('utf8');
  if(!Buffer.from(text,'utf8').equals(old))throw Error('Invalid UTF-8');
  const rows=metadata(text),expected=row.page_based_on_matches;
  if(JSON.stringify(rows.map(x=>x[1]))!==JSON.stringify(expected))throw Error('Agent altered metadata before code step: '+row.path);
  const updated=replaceMetadata(text,row.new_english_sha);
  if(stripMetadata(updated)!==stripMetadata(text))throw Error('Non-metadata content changed');
  writes.push({target,path:row.path,bytes:Buffer.from(updated),before_sha256:hash(old),after_sha256:hash(Buffer.from(updated)),new_english_sha:row.new_english_sha});
 }
 return writes;
}
function apply(root,manifest){
 // Validate every target before the first write. An interrupted write is retained as a failure.
 const writes=prepare(root,manifest);
 for(const row of writes)fs.writeFileSync(row.target,row.bytes);
 return writes.map(({target,bytes,...row})=>row);
}
function applyCompleted(root,manifest,completion,recovered){
 // Completion is an agent declaration. These checks bind it to the exact files
 // and English diffs; they do not establish translation quality.
 if(completion.source_ref!==manifest.source_ref||recovered.source_ref!==manifest.source_ref)throw Error('Completion source mismatch');
 const expected=manifest.localized_states.filter(x=>x.outdated);
 if(!Array.isArray(completion.files)||completion.files.length!==expected.length)throw Error('Incomplete translation stage');
 const seen=new Set();
 for(const row of completion.files){
  if(seen.has(row.path))throw Error('Duplicate completion');seen.add(row.path);
  const source=expected.find(x=>x.path===row.path);
  const diff=recovered.diffs.find(x=>x.path===row.path);
  if(!source||!diff||row.status!=='completed')throw Error('Unfinished or unexpected translation');
  if(diff.old_sha!==source.page_based_on_matches[0]||diff.new_sha!==source.new_english_sha||row.english_diff_sha256!==diff.sha256)throw Error('English diff mismatch');
  const file=manifest.files.find(x=>x.path===row.path);
  if(!file||row.input_sha256!==file.sha256)throw Error('Translation input mismatch');
 }
 // prepare verifies paths, unchanged inputs, and all metadata before any write.
 const writes=prepare(root,manifest);
 for(const w of writes){
  const row=completion.files.find(x=>x.path===w.path);
  if(row.output_sha256!==w.before_sha256)throw Error('Translation output mismatch');
 }
 for(const w of writes)fs.writeFileSync(w.target,w.bytes);
 return writes.map(({target,bytes,...row})=>row);
}
if(require.main===module){
 const [root,manifestPath,completionPath,recoveredPath,receipt]=process.argv.slice(2);
 if(!root||!manifestPath||!completionPath||!recoveredPath||!receipt)throw Error('Usage: node translation_metadata.cjs ROOT MANIFEST COMPLETION VERIFIED_DIFFS RECEIPT');
 const manifest=JSON.parse(fs.readFileSync(manifestPath));
 const updates=applyCompleted(root,manifest,JSON.parse(fs.readFileSync(completionPath)),JSON.parse(fs.readFileSync(recoveredPath)));
 fs.writeFileSync(receipt,JSON.stringify({at:new Date().toISOString(),source_ref:manifest.source_ref,updates,model_calls:0},null,2));
}
module.exports={metadata,replaceMetadata,stripMetadata,prepare,apply,applyCompleted};
