# Prepares a private-network reset command; does NOT connect, deploy or change Railway.
param([switch]$Apply, [switch]$BackupConfirmed, [string]$Confirm = '', [switch]$IncludeWalkIns)
$ErrorActionPreference = 'Stop'
if ($Apply -and (!$BackupConfirmed -or $Confirm -cne 'RESET-AUTHORIZED-TEST-CASES')) {
    throw 'Apply requires an approved test-only reset, verified backup, maintenance window and -Confirm RESET-AUTHORIZED-TEST-CASES.'
}
$plan = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'caseResetPlanV61.mjs')))
$reset = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'resetCasesV61.mjs')))
$flags = if ($Apply) { "`"--apply`",`"--backup-confirmed`",`"--confirm=RESET-AUTHORIZED-TEST-CASES`"" } else { '"--dry-run"' }
if ($IncludeWalkIns) { $flags += ',"--include-walkins"' }
# Hard guard: the old awake-expression staging backend only. Never silently select production/new project.
$js = @"
const fs=require("node:fs"),path=require("node:path"),cp=require("node:child_process");
const e=process.env;
if(e.RAILWAY_PROJECT_ID!=="49db7640-14f6-42c2-91b9-73e79f93db3c" || e.RAILWAY_ENVIRONMENT_ID!=="9f476998-b1af-40f1-a343-6897bf41bab5" || e.RAILWAY_SERVICE_ID!=="88cd0578-4949-4e31-a340-3e5b0d557d63") throw Error("Wrong Railway target. No changes made.");
const url=e.DATABASE_URL||e.MYSQL_URL;
const host=new URL(url).hostname;
if(!host.endsWith(".railway.internal")) throw Error("Expected a private Railway MySQL host. Verify configuration before continuing.");
require.resolve("mysql2/promise");
const dir=fs.mkdtempSync(path.join(process.cwd(),".case-reset-v61-"));
try {
  fs.writeFileSync(path.join(dir,"caseResetPlanV61.mjs"),Buffer.from("$plan","base64"));
  fs.writeFileSync(path.join(dir,"resetCasesV61.mjs"),Buffer.from("$reset","base64"));
  cp.execFileSync(process.execPath,[path.join(dir,"resetCasesV61.mjs"),"--expect-host="+host,$flags],{stdio:"inherit",env:{...e,MINDTRACK_RESET_DATABASE_URL:url,MINDTRACK_RESET_DB_SSL:e.DB_SSL||"false"}});
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
"@
$encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($js), [Base64FormattingOptions]::InsertLineBreaks) -replace "`r`n", "`n"
# Short lines avoid terminal canonical input limits during an SSH clipboard paste.
$command = "cd /app && base64 -d <<'MINDTRACK_RESET_PAYLOAD' | node --input-type=commonjs`n$encoded`nMINDTRACK_RESET_PAYLOAD"
Set-Clipboard -Value $command
Write-Host 'Private-network command copied. Open SSH to old awake-expression / staging / mindtrack-psu-web, paste once, then press Enter.'
if (!$Apply) { Write-Host 'DRY RUN ONLY. Counts only. No database changes.' }
