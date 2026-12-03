---
{
  "name": "Translations code v1",
  "run-name": "Translations code ${{ inputs.trial_id }}",
  "on": {
    "workflow_dispatch": {
      "inputs": {
        "trial_id": {
          "description": "Trial identity",
          "type": "string",
          "required": true
        }
      }
    },
    "push": {
      "branches": [
        "integrated-translations-full-20261203-v1"
      ]
    },
    "status-comment": false,
    "reaction": "none",
    "roles": "all"
  },
  "if": "github.event_name == 'workflow_dispatch' && github.repository == 'mohanad-hafez/adoptium-net-checks' && github.ref_name == 'integrated-translations-full-20261203-v1'",
  "runs-on": "ubuntu-24.04",
  "timeout-minutes": 60,
  "permissions": {
    "contents": "read",
    "issues": "read",
    "pull-requests": "read",
    "actions": "read",
    "copilot-requests": "write"
  },
  "concurrency": {
    "group": "integrated-translations-full-v1",
    "cancel-in-progress": false,
    "job-discriminator": "${{ github.run_id }}"
  },
  "engine": {
    "id": "copilot",
    "model": "gpt-4.1",
    "harness": {
      "use": "translation_phase_controller.cjs",
      "max-retries": 0
    },
    "env": {
      "TRANSLATION_SOURCE_ROOT": "${{ github.workspace }}/translation-source",
      "TRANSLATION_MANIFEST": "${{ runner.temp }}/gh-aw/actions/translation-manifest.json",
      "TRANSLATION_VERIFIED_DIFFS": "${{ runner.temp }}/gh-aw/actions/translation-diffs.json",
      "GH_AW_ENGINE_CWD": "${{ github.workspace }}/translation-source",
      "GH_AW_AWF_CONFIG_PATH": "${{ runner.temp }}/gh-aw/awf-config.json"
    }
  },
  "sandbox": {
    "agent": {
      "model-fallback": false,
      "token-steering": false
    }
  },
  "max-turns": 160,
  "network": {
    "allowed": [
      "defaults"
    ]
  },
  "tools": {
    "cli-proxy": true,
    "github": {
      "min-integrity": "none",
      "allowed-repos": [
        "mohanad-hafez/adoptium-net-checks"
      ],
      "mode": "gh-proxy",
      "toolsets": [
        "default"
      ]
    },
    "edit": true,
    "bash": true
  },
  "safe-outputs": {
    "create-issue": false,
    "create-pull-request": {
      "max": 5,
      "expires": "30d",
      "title-prefix": "[translation] ",
      "labels": [
        "translation",
        "help wanted"
      ],
      "reviewers": [
        "mohanad-hafez"
      ],
      "draft": true,
      "base-branch": "integrated-translations-full-20261203-v1",
      "target-repo": "mohanad-hafez/adoptium-net-checks",
      "allowed-repos": [
        "mohanad-hafez/adoptium-net-checks"
      ],
      "auto-merge": false,
      "fallback-as-issue": false
    },
    "noop": {
      "report-as-issue": false
    },
    "report-missing-tool": {
      "create-issue": false
    },
    "report-incomplete": {
      "create-issue": false
    },
    "report-failure-as-issue": false,
    "threat-detection": {
      "engine": {
        "id": "copilot",
        "model": "gpt-4.1",
        "max-turns": 3,
        "env": {
          "GH_AW_ENGINE_CWD": "${{ github.workspace }}"
        }
      },
      "report-as-issue": false,
      "continue-on-error": false
    },
    "jobs": {
      "record-translation-ready": {
        "description": "Record the completed translation files. The trusted controller updates their metadata.",
        "permissions": {
          "contents": "read"
        },
        "runs-on": "ubuntu-24.04",
        "inputs": {
          "completion": {
            "description": "JSON containing source_ref and all completed file paths with input, output and English-diff SHA256 values",
            "type": "string",
            "required": true,
            "max-length": 10000
          }
        },
        "output": "Translation phase recorded.",
        "steps": [
          {
            "uses": "actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3",
            "with": {
              "script": "const fs=require('fs');const x=JSON.parse(fs.readFileSync(process.env.GH_AW_AGENT_OUTPUT,'utf8'));const rows=x.items.filter(y=>y.type==='record_translation_ready');if(rows.length!==1)throw Error('Invalid translation handoff count');const c=JSON.parse(rows[0].completion);if(c.source_ref!=='378af8c016fe7dc55b20ccbf24847c661f65ce7c'||!Array.isArray(c.files)||c.files.length!==6)throw Error('Incomplete translation declaration');"
            }
          }
        ],
        "if": "(!cancelled()) && needs.agent.result == 'success' && needs.detection.result == 'success' && needs.detection.outputs.detection_success == 'true' && contains(needs.agent.outputs.output_types, 'record_translation_ready')"
      }
    }
  },
  "steps": [
    {
      "name": "Stage verified runtime and recover exact source history",
      "uses": "actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3",
      "with": {
        "script": "const fs=require('fs'),path=require('path'),c=require('crypto'),cp=require('child_process'),assert=require('assert/strict'),hash=b=>c.createHash('sha256').update(b).digest('hex');const actions=process.env.RUNNER_TEMP+'/gh-aw/actions';assert.equal(hash(fs.readFileSync(actions+'/copilot_harness.cjs')),'d2fb9894d0ec0b7ab70880a455491b3a2bfa64fb81f01ed02de0fba3112bb2b6');for(const [n,h]of Object.entries({\"import_translation_history.cjs\":\"a48da1cd61db089beac4d8a44f21a439d5fc5da357f116abfb54b8fad154b467\",\"integrated_auto_harness.cjs\":\"02f7b5694a43afaa337ebb85f71f8e254e58dd1ac185f72a71ad9289a22eff36\",\"LICENSE.gh-aw\":\"2510b446bc1f0cf9702453075d20cd88631e20e5642658edb7325d9c1eb534f7\",\"lock_native_phase_harness.cjs\":\"cb69721038e819202f7cd67d4002fcbe741063c6867a1cc74bae6cfafbf18e13\",\"lock_phase_controller.cjs\":\"3b398deb145df67f910be5c34a1f95a46f4c4d567be8300dab31fdeed6a855e7\",\"lock_phase_evidence.cjs\":\"123160830d886ea9ead231b9ec2bf35d1083a10c5f68f51e3cd3b7f41172b6d0\",\"lock_phase_output_scope.cjs\":\"6721e698b15bb4ffef18f2d3a0efbcc32dfa99f602efd9fcd6cdb0f6d737a60f\",\"translation-diffs.json\":\"4ec991946c26598b425386a4044e15ce0ea30fa5bb2a5a5f582955f6e06409b4\",\"translation-history.json\":\"a9bbb3c7f1c53140fbac47463fe9de26d804e512c0e25dde7e1b1604b77b4151\",\"translation-manifest.json\":\"36beccce6640837123d936e7b565c29eb514e84288493b6b6820353a70295768\",\"translation_metadata.cjs\":\"af49c98ba7eefba56f96b37c52128461bcea0cbbc73b7f5e355f7c8b01f7b723\",\"translation_phase_controller.cjs\":\"a23b79544d804617dbc9e410b59e2812bc7950f91f3675e81447729490a95057\"})){const b=fs.readFileSync(process.env.GITHUB_WORKSPACE+'/.github/integration-runtime/'+n);assert.equal(hash(b),h,n);fs.copyFileSync('.github/integration-runtime/'+n,actions+'/'+n);}const bundle=process.env.RUNNER_TEMP+'/translation-source.bundle';cp.execFileSync('curl',['--fail','--location','--retry','0','--output',bundle,\"https://github.com/mohanad-hafez/adoptium-net-checks/releases/download/translation-inputs-20261203-v1/captured-source-history.bundle\"],{stdio:'inherit',timeout:180000});assert.equal(hash(fs.readFileSync(bundle)),\"cfd70d1769ecf2cc42a357a8a3ae3fba983f4a52272e3eab4bb84690c23d06ae\");require(actions+'/import_translation_history.cjs').importHistory(bundle,actions+'/translation-history.json',actions+'/translation-manifest.json',actions+'/translation-diffs.json',process.env.GITHUB_WORKSPACE+'/translation-source',process.env.RUNNER_TEMP+'/translation-input-before.json');"
      }
    },
    {
      "name": "Run source outdated-translation precheck",
      "working-directory": "translation-source",
      "run": "set -euo pipefail\nfound=false\nfor dir in $(find content/asciidoc-pages -name \"index.adoc\" -exec dirname {} \\;); do\n  english=\"$dir/index.adoc\"\n  sha=$(git log -1 --format=%H \"$english\")\n  for localized in \"$dir\"/index.*.adoc; do\n    [ -f \"$localized\" ] || continue\n    based_on=$(grep -oP '(?<=:page-based-on:\\s)\\S+' \"$localized\" || true)\n    if [ \"$based_on\" != \"$sha\" ]; then\n      found=true\n      break 2\n    fi\n  done\ndone\necho \"has_outdated=$found\" >> \"$GITHUB_OUTPUT\"\n\n[ \"$found\" = true ]\n"
    }
  ],
  "post-steps": [
    {
      "name": "Capture actual translation source branches",
      "if": "always()",
      "uses": "actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3",
      "with": {
        "script": "const fs=require('fs'),path=require('path'),cp=require('child_process'),out=process.env.RUNNER_TEMP+'/translation-final',source=process.env.GITHUB_WORKSPACE+'/translation-source';fs.mkdirSync(out,{recursive:true});const git=(...a)=>cp.execFileSync('git',['-C',source,...a],{encoding:'utf8',maxBuffer:30*1024*1024});fs.writeFileSync(out+'/status.txt',git('status','--porcelain=v1','--untracked-files=all'));fs.writeFileSync(out+'/working.diff',git('diff','--binary',\"378af8c016fe7dc55b20ccbf24847c661f65ce7c\"));const branches=git('for-each-ref','--format=%(refname) %(objectname)','refs/heads').trim().split(/\\r?\\n/).filter(Boolean);fs.writeFileSync(out+'/branches.json',JSON.stringify(branches));for(const [i,row]of branches.entries()){const at=row.lastIndexOf(' '),sha=row.slice(at+1);if(!/^[0-9a-f]{40}$/.test(sha))throw Error('Invalid local branch');fs.writeFileSync(out+'/branch-'+i+'.diff',git('diff','--binary',\"378af8c016fe7dc55b20ccbf24847c661f65ce7c\",sha));}const before=process.env.RUNNER_TEMP+'/translation-input-before.json';if(fs.existsSync(before))fs.copyFileSync(before,out+'/input-before.json');"
      }
    },
    {
      "name": "Keep source and controller evidence",
      "if": "always()",
      "uses": "actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a",
      "with": {
        "name": "translation-v1-code-evidence",
        "path": "${{ runner.temp }}/translation-final\n/tmp/gh-aw/translation-controller",
        "if-no-files-found": "error"
      }
    }
  ],
  "checkout": [
    {
      "sparse-checkout": ".github",
      "fetch-depth": 1
    },
    {
      "repository": "mohanad-hafez/adoptium-net-checks",
      "ref": "378af8c016fe7dc55b20ccbf24847c661f65ce7c",
      "path": "./translation-source",
      "current": true,
      "fetch-depth": 0
    }
  ]
}
---
Run the complete source translation task in the owned mohanad-hafez/adoptium-net-checks repository. The source is adoptium/adoptium.net@378af8c016fe7dc55b20ccbf24847c661f65ce7c. Your working directory is the full original source repository at ${{ github.workspace }}/translation-source. All original relative paths and native Git commands refer to that directory. Publish only into experimental base integrated-translations-full-20261203-v1. Map the original named locale leads to mohanad-hafez. The configured owner reviewer is common to both versions, including Spanish. Do not notify upstream locale leads or write to any upstream repository. Preserve source formatting, page authors, quality rules, draft flags, one PR per locale, labels and description requirements. Do not push with shell commands. Use the native create_pull_request safe output. The exact archived Git objects are present; Git diff uses the same seven-digit index display in both versions.


# Update Outdated AsciiDoc Translations

You are a translation maintenance agent for the Eclipse Adoptium site. Your job
is to update localised AsciiDoc documentation files when the English source has changed.

## Context

This repository contains AsciiDoc documentation under `content/asciidoc-pages/`.
Each directory may have an English source file (`index.adoc`) and localised versions
(`index.de.adoc`, `index.fr.adoc`, `index.zh-CN.adoc`, `index.es.adoc`, etc.).

Each localised file contains a `:page-based-on:` attribute that records the Git commit
SHA of the English file it was last synced against. When the English file changes, this
SHA becomes stale.

## Locale Leads

Assign PRs for review to the appropriate locale lead:

- **de** (German): @hendrikebbers
- **fr** (French): @xavierfacq
- **zh-CN** (Simplified Chinese): @zdtsw

## Instructions

1. **Detect outdated translations**: For each directory under `content/asciidoc-pages/`,
   check if `index.adoc` exists. If so, get the latest Git commit hash for it using
   `git log -1 --format=%H <path>`. Then check each localised `index.<locale>.adoc`
   file and read its `:page-based-on:` attribute. If the attribute differs from the
   latest English commit hash, that localised file is outdated.

2. **Determine what changed**: For each outdated localised file, run:

   ```bash
   git diff <old-sha>..<new-sha> -- <english-file>
   ```

   to see exactly what changed in the English version since the translation was last updated.

3. **Update the translation**: Apply the equivalent changes to the localised file.
   - Preserve the AsciiDoc formatting, structure, headings, and attributes exactly.
   - Translate only the changed content into the target locale's language.
   - Keep the same level of formality and technical accuracy as the existing translation.
   - Do NOT translate proper nouns (Eclipse Adoptium, Temurin, AdoptOpenJDK, OpenJDK, etc.).
   - Do NOT translate code blocks, command examples, or URLs.
   - Do NOT modify the `:page-authors:` attribute.

4. **Update the `:page-based-on:` attribute** to the new English commit SHA.

5. **Create one PR per locale** with the title format:
   `[translation] Update <LOCALE> translation for <path>`
   Request review from the appropriate locale lead listed above.
   In the PR description, include:
   - A summary of what changed in the English source
   - The diff of the English changes for reference
   - A note that this is an AI-generated translation that needs human review

6. **If a localised file has no `:page-based-on:` attribute**, add one after the
   `:page-authors:` line, set to the current English commit SHA, and include the
   full file in the translation update.

7. **Quality guidelines**:
   - German (de): Use formal "Sie" form, standard Hochdeutsch
   - French (fr): Use formal "vous" form, standard French
   - Chinese (zh-CN): Use simplified Chinese characters
   - Spanish (es): Use Latin American neutral Spanish
   - Keep sentence structure natural in the target language rather than doing
     word-for-word translation
