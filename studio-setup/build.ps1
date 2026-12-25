# Build only what Obimo needs. No client configuration or personal library. -Check adds the test in tools/check-setup.cs.
param([string]$Out,[switch]$Check)
$ErrorActionPreference='Stop'
$base=Split-Path $PSScriptRoot
$work=Join-Path $env:TEMP ('Obimo-'+[guid]::NewGuid().ToString('N'))
New-Item $work -ItemType Directory|Out-Null
$names=@('obimo.html','studio.js','vessel.css','Excalifont-Regular.woff2','excalifont-license.txt','studio-sources.js','studio-camera.js','studio-frame.js','studio-recording.js','studio-hotkeys.js','geist.woff2','geist-license.txt','studio.css','studio-icons.js','LUCIDE-LICENSE.txt','obimo.lua','obimo-color.lua','studio.svg','studio-wordmark.js','studio-welcome.js','studio-update.js','studio-setup/Excalifont-Regular.ttf','studio-setup/studio.ico','studio-setup/COPYING','studio-setup/Setup.cs','studio-setup/Factory.cs','studio-setup/app.manifest','studio-setup/build.ps1')
# In a Git copy only the files that belong to Obimo, in a downloaded ZIP everything in the two folders.
$names+=if(Test-Path (Join-Path $base '.git')){& git -C $base ls-files backgrounds plates}else{Get-ChildItem (Join-Path $base 'backgrounds'),(Join-Path $base 'plates') -File -Recurse|ForEach-Object{$_.FullName.Substring($base.Length+1)}}
foreach($name in $names){
 $file=Join-Path $work $name
 New-Item -Path (Split-Path $file) -ItemType Directory -Force|Out-Null
 Copy-Item -LiteralPath (Join-Path $base $name) -Destination $file
}
$dir=if($Out){$Out}else{Join-Path $base 'dist'}
New-Item $dir -ItemType Directory -Force|Out-Null
$zip=Join-Path $dir 'Obimo-Setup.zip'
Compress-Archive -Path "$work\*" -DestinationPath $zip -Force
$exe=Join-Path $dir 'Obimo-Setup.exe'
$code=@("$PSScriptRoot\Setup.cs","$PSScriptRoot\Factory.cs");if($Check){$code+='/define:CHECK',(Join-Path $base 'tools\check-setup.cs')}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "/resource:$zip,studio" "/resource:$PSScriptRoot\Excalifont-Regular.ttf,font" "/resource:$PSScriptRoot\press.wav,press" "/resource:$PSScriptRoot\release.wav,release" "/resource:$PSScriptRoot\ready.wav,ready" "/win32icon:$PSScriptRoot\studio.ico" "/win32manifest:$PSScriptRoot\app.manifest" "/out:$exe" $code
if($LASTEXITCODE){throw 'Obimo build failed'}
Remove-Item -LiteralPath $work -Recurse -Force
if(!$Check){Remove-Item -LiteralPath $zip}
Get-Item $exe|Select-Object FullName,Length
