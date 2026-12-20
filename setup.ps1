param([switch]$CheckOnly,[switch]$Update)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Refresh-Tools {
 $env:Path="$env:Path;$([Environment]::GetEnvironmentVariable('Path','Machine'));$([Environment]::GetEnvironmentVariable('Path','User'));$env:APPDATA\npm;$HOME\.local\bin;$HOME\.grok\bin;$env:LOCALAPPDATA\agy\bin"
}
function Install-WindowsTool($id){
 if(!(Get-Command winget.exe -ErrorAction SilentlyContinue)){throw "Install Microsoft App Installer (winget), then run setup again for $id."}
 winget.exe install --exact --id $id --source winget
 Refresh-Tools
}
Refresh-Tools
if($Update){
 if(!(Test-Path .git)){throw 'For ZIP updates extract the latest ZIP over this folder and run Install-Grapefruit.bat again.'}
 git.exe pull --ff-only
 if($LASTEXITCODE){throw 'Git update failed. No installation attempted.'}
 & "$PSScriptRoot\setup.ps1"
 return
}
if(!(Get-Command node.exe -ErrorAction SilentlyContinue)){
 if($CheckOnly){throw 'Node.js missing'}
 Install-WindowsTool OpenJS.NodeJS.LTS
}
if([int](node.exe -p "process.versions.node.split('.')[0]") -lt 22){throw 'Install Node.js 22 or newer and reopen setup.'}
if(!(Get-Command npm.cmd -ErrorAction SilentlyContinue)){throw 'Install Node.js with npm included.'}
if(!$CheckOnly){
 npm.cmd ci --ignore-scripts --no-audit --no-fund
 if($LASTEXITCODE){throw 'Dependency installation failed.'}
}
node.exe server.cjs --check
if($LASTEXITCODE){throw 'Terminal check failed.'}
$missing=@('claude.exe','grok.exe','agy.exe','codex.cmd','gemini.cmd') | Where-Object {!(Get-Command -Name @($_,($_ -replace '\.cmd$','.exe')) -ErrorAction SilentlyContinue)}
Write-Host "Missing CLI tools: $($missing -join ', ')"
if($CheckOnly){return}
if($missing -and (Read-Host 'Install all missing AI tools using winget, npm and official Grok and Antigravity scripts? [y/N]') -eq 'y'){
 foreach($tool in $missing){
  try{
   switch($tool){
    'claude.exe' {Install-WindowsTool Anthropic.ClaudeCode}
    'codex.cmd' {npm.cmd install -g --ignore-scripts @openai/codex}
    'gemini.cmd' {npm.cmd install -g --ignore-scripts @google/gemini-cli}
    default {
     $url=if($tool -eq 'agy.exe'){'https://antigravity.google/cli/install.ps1'}else{'https://x.ai/cli/install.ps1'}
     $file=Join-Path $env:TEMP "$([guid]::NewGuid()).ps1"
     try{
      Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $file
      powershell.exe -NoProfile -ExecutionPolicy Bypass -File $file
     }finally{if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file}}
    }
   }
   Refresh-Tools
  }catch{Write-Warning $_}
  if(!(Get-Command $tool -ErrorAction SilentlyContinue)){Write-Warning "$tool still missing. Reopen setup or install it separately."}
 }
}
$old=[Environment]::GetEnvironmentVariable('Path','User')
if(($old -split ';') -notcontains $PSScriptRoot){
 [Environment]::SetEnvironmentVariable('Path',("$old;"+$PSScriptRoot).TrimStart(';'),'User')
}
Write-Host 'Ready. Keep this folder in place. Open a fresh terminal in your project and type grapefruit.'


