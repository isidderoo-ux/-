# Donghae PC signage - remote login helper (runs on each Windows PC)
#
# Started by the start file (signage-<screen>.bat), which sets SG_URL, SG_SCREEN and SG_KEY
# and starts Chrome with --remote-debugging-port=9222 (local only).
#  - Every 10 seconds it tells the server which site the signage window shows,
#    whether that site wants a login, and when the login cookie seems to expire.
#  - While someone has "remote login" open in the admin page, it sends a picture of that
#    Chrome page about once a second, and types/clicks what the admin page sends.
#    Typed values are not saved anywhere on this PC.
#
# Keep this file ASCII only: Windows PowerShell 5.1 reads files without BOM in the local code page.

$ErrorActionPreference = 'Stop'
$Ver = '10'
$Server = $env:SG_URL
$Screen = $env:SG_SCREEN
$Key = $env:SG_KEY
$Port = 9222
if ($env:SG_PORT) { $Port = [int]$env:SG_PORT }
$Player = 'event.beommy.com/signage'
if ($env:SG_PLAYER) { $Player = $env:SG_PLAYER }
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}
if (-not $Server -or -not $Screen -or -not $Key) { Write-Host 'SG_URL, SG_SCREEN, SG_KEY are needed'; exit 1 }

# one copy per screen
$created = $false
$mutex = New-Object System.Threading.Mutex($true, ('Local\signage-agent-' + $Screen), [ref]$created)
if (-not $created) { exit 0 }

function Call-Server($body) {
  $json = $body | ConvertTo-Json -Depth 6 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $r = Invoke-WebRequest -Uri $Server -Method Post -Body $bytes -ContentType 'text/plain; charset=utf-8' -UseBasicParsing -TimeoutSec 40
  $text = $r.Content
  if ($text -is [byte[]]) { $text = [Text.Encoding]::UTF8.GetString($text) }
  return ($text | ConvertFrom-Json)
}

function Get-Pages {
  try {
    $list = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Port + '/json/list') -TimeoutSec 5
    return @($list | Where-Object { $_.type -eq 'page' -and $_.webSocketDebuggerUrl })
  } catch { return @() }
}

# ---- Chrome DevTools connection ----
$script:ws = $null
$script:wsUrl = ''
$script:msgId = 0
function Cdp-Close {
  if ($script:ws) { try { $script:ws.Dispose() } catch {} }
  $script:ws = $null
  $script:wsUrl = ''
}
function Cdp-Connect($url) {
  if ($script:ws -and $script:ws.State -eq [System.Net.WebSockets.WebSocketState]::Open -and $script:wsUrl -eq $url) { return }
  Cdp-Close
  $w = New-Object System.Net.WebSockets.ClientWebSocket
  $t = $w.ConnectAsync([Uri]$url, [Threading.CancellationToken]::None)
  if (-not $t.Wait(8000) -or $w.State -ne [System.Net.WebSockets.WebSocketState]::Open) { try { $w.Dispose() } catch {}; throw 'connect failed' }
  $script:ws = $w
  $script:wsUrl = $url
}
function Cdp($method, $params) {
  if (-not $params) { $params = @{} }
  $script:msgId++
  $id = $script:msgId
  $msg = @{ id = $id; method = $method; params = $params } | ConvertTo-Json -Depth 8 -Compress
  $b = [Text.Encoding]::UTF8.GetBytes($msg)
  $seg = New-Object 'ArraySegment[byte]' -ArgumentList @(, $b)
  $t = $script:ws.SendAsync($seg, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None)
  if (-not $t.Wait(8000)) { Cdp-Close; throw 'send timeout' }
  $buf = New-Object byte[] 262144
  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    $ms = New-Object IO.MemoryStream
    do {
      $s = New-Object 'ArraySegment[byte]' -ArgumentList @(, $buf)
      $rt = $script:ws.ReceiveAsync($s, [Threading.CancellationToken]::None)
      if (-not $rt.Wait(20000)) { Cdp-Close; throw 'receive timeout' }
      $res = $rt.Result
      if ($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) { Cdp-Close; throw 'closed' }
      $ms.Write($buf, 0, $res.Count)
    } while (-not $res.EndOfMessage)
    $o = [Text.Encoding]::UTF8.GetString($ms.ToArray()) | ConvertFrom-Json
    if ($o.id -eq $id) {
      if ($o.error) { throw ('cdp: ' + $o.error.message) }
      return $o.result
    }
  }
  Cdp-Close
  throw 'cdp timeout'
}
function Eval($expr) {
  $r = Cdp 'Runtime.evaluate' @{ expression = $expr; returnByValue = $true }
  if ($r.result) { return $r.result.value }
  return $null
}

# ---- picture of the page ----
$script:vw = 1280
$script:vh = 720
function Shot {
  $m = Cdp 'Page.getLayoutMetrics' $null
  $v = $m.cssVisualViewport
  if (-not $v) { $v = $m.visualViewport }
  $script:vw = [double]$v.clientWidth
  $script:vh = [double]$v.clientHeight
  # no clip/scale: with those, Chrome briefly resizes the page on the real screen (visible flicker)
  $r = Cdp 'Page.captureScreenshot' @{ format = 'jpeg'; quality = 40 }
  return @{ img = $r.data; w = [int]$script:vw; h = [int]$script:vh }
}

# small copy of the screen for the admin card (once a minute); on Windows shrunk with System.Drawing
function Small-Jpeg($b64) {
  try {
    Add-Type -AssemblyName System.Drawing -ErrorAction Stop
    $src = New-Object IO.MemoryStream(, [Convert]::FromBase64String($b64))
    $img = [System.Drawing.Image]::FromStream($src)
    $max = 480
    $k = [Math]::Min(1.0, $max / [double][Math]::Max($img.Width, $img.Height))
    $w = [Math]::Max(1, [int]($img.Width * $k)); $h = [Math]::Max(1, [int]($img.Height * $k))
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($img, 0, 0, $w, $h); $g.Dispose()
    $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]60)
    $out = New-Object IO.MemoryStream
    $bmp.Save($out, $enc, $ep); $bmp.Dispose(); $img.Dispose()
    return [Convert]::ToBase64String($out.ToArray())
  } catch {
    if ($b64.Length -lt 90000) { return $b64 }   # no System.Drawing (tests off Windows): send only if already small
    return ''
  }
}
# a QR-like picture on the page: a visible, roughly square canvas / img / svg at least 120px wide
$QrJs = "(function(){var l=document.querySelectorAll('canvas,img,svg,video');for(var i=0;i<l.length;i++){var r=l[i].getBoundingClientRect();if(r.width<120||r.height<120)continue;var q=r.width/r.height;if(q<0.75||q>1.33)continue;var s=getComputedStyle(l[i]);if(s.visibility==='hidden'||s.display==='none'||+s.opacity===0)continue;if(r.bottom<0||r.right<0||r.top>innerHeight||r.left>innerWidth)continue;return true}return false})()"
$script:tThumb = [DateTime]::MinValue
$script:noQrAt = [DateTime]::MinValue
$script:tSelfReload = [DateTime]::MinValue

# ---- what the admin page sent ----
$script:made = ''   # tab this helper opened (for login), can be closed again
$KeyInfo = @{
  Enter = @{ code = 'Enter'; vk = 13; text = "`r" }
  Backspace = @{ code = 'Backspace'; vk = 8; text = '' }
  Tab = @{ code = 'Tab'; vk = 9; text = '' }
  Escape = @{ code = 'Escape'; vk = 27; text = '' }
}
$script:tManual = [DateTime]::MinValue
function Do-Input($ev) {
  if (@('click', 'text', 'key', 'wheel', 'back', 'reload', 'nav') -contains [string]$ev.type) { $script:tManual = Get-Date }
  switch ($ev.type) {
    'click' {
      $x = [double]$ev.x * $script:vw
      $y = [double]$ev.y * $script:vh
      Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $x; y = $y } | Out-Null
      Cdp 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $x; y = $y; button = 'left'; clickCount = 1 } | Out-Null
      Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $x; y = $y; button = 'left'; clickCount = 1 } | Out-Null
    }
    'text' { Cdp 'Input.insertText' @{ text = [string]$ev.t } | Out-Null }
    'key' {
      $k = $KeyInfo[[string]$ev.k]
      if ($k) {
        $down = @{ type = 'rawKeyDown'; key = [string]$ev.k; code = $k.code; windowsVirtualKeyCode = $k.vk; nativeVirtualKeyCode = $k.vk }
        if ($k.text) { $down.type = 'keyDown'; $down.text = $k.text; $down.unmodifiedText = $k.text }
        Cdp 'Input.dispatchKeyEvent' $down | Out-Null
        Cdp 'Input.dispatchKeyEvent' @{ type = 'keyUp'; key = [string]$ev.k; code = $k.code; windowsVirtualKeyCode = $k.vk; nativeVirtualKeyCode = $k.vk } | Out-Null
      }
    }
    'wheel' {
      Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseWheel'; x = $script:vw / 2; y = $script:vh / 2; deltaX = 0; deltaY = [double]$ev.dy } | Out-Null
    }
    'back' { Eval 'history.back()' | Out-Null }
    'reload' { Cdp 'Page.reload' $null | Out-Null }
    'nav' {
      if ($script:site) {
        Cdp 'Page.navigate' @{ url = [string]$ev.url } | Out-Null
      } else {
        $t = Invoke-RestMethod -Method Put -Uri ('http://127.0.0.1:' + $Port + '/json/new?' + [string]$ev.url) -TimeoutSec 5
        $script:made = $t.id
        Start-Sleep -Milliseconds 1500
      }
    }
    'otp' { $script:code = [string]$ev.code; $script:fast = $true }
    'otpResend' { $script:resend = $true; $script:fast = $true }
    'cred' { Save-Cred ([string]$ev.u) ([string]$ev.p); $script:tLogin = $Never }
    'credClear' { if (Test-Path $CredFile) { Remove-Item -Force $CredFile } }
    'close' {
      if ($script:made) {
        try { Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Port + '/json/close/' + $script:made) -TimeoutSec 5 | Out-Null } catch {}
        $script:made = ''
        Cdp-Close
      }
    }
  }
}

# ---- login state of the site ----
# login wanted = a visible password box, or a visible code box (text-message / OTP step)
$NeedJs = "(function(){var re=/otp|one-time|code|cert|auth|sms|verif|\uC778\uC99D/i;var p=document.querySelectorAll('input');for(var i=0;i<p.length;i++){var e=p[i];if(e.offsetParent===null||e.type==='hidden')continue;if(e.type==='password')return true;var t=[e.name,e.id,e.placeholder,e.autocomplete,e.getAttribute('aria-label')].join(' ');if(re.test(t))return true}return false})()"
$script:exp = 0
$script:expAt = [DateTime]::MinValue
function Login-Exp($url) {
  if (((Get-Date) - $script:expAt).TotalMinutes -lt 5) { return $script:exp }
  $script:expAt = Get-Date
  $script:exp = 0
  try {
    $r = Cdp 'Network.getCookies' @{ urls = @($url) }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $best = 0
    foreach ($c in $r.cookies) {
      if ($c.name -match 'sess|token|auth|sid|jwt|login' -and $c.expires -gt $now) {
        if ($best -eq 0 -or $c.expires -lt $best) { $best = $c.expires }
      }
    }
    if ($best -gt 0) { $script:exp = [int64]($best * 1000) }
  } catch {}
  return $script:exp
}

# ---- automatic login for the QR site ----
# ID/password are kept only on this PC, encrypted by Windows for this user (Export-Clixml / DPAPI).
# The text-message code comes from Telegram (the server hands it over), one PC at a time.
$CredDir = $env:LOCALAPPDATA
if (-not $CredDir) { $CredDir = [IO.Path]::GetTempPath() }
$CredFile = Join-Path $CredDir 'signage-cred.xml'
$PlainTest = ($PSVersionTable.PSEdition -eq 'Core' -and -not $IsWindows)   # only for tests off Windows
function Save-Cred($u, $p) {
  if ($PlainTest) { @{ u = $u; p = $p } | ConvertTo-Json | Set-Content -Path $CredFile; return }
  $sec = ConvertTo-SecureString ([string]$p) -AsPlainText -Force
  New-Object System.Management.Automation.PSCredential([string]$u, $sec) | Export-Clixml -Path $CredFile
}
function Load-Cred {
  if (-not (Test-Path $CredFile)) { return $null }
  try {
    if ($PlainTest) { $o = Get-Content -Raw $CredFile | ConvertFrom-Json; return @{ u = $o.u; p = $o.p } }
    $c = Import-Clixml -Path $CredFile
    return @{ u = $c.UserName; p = $c.GetNetworkCredential().Password }
  } catch { return $null }
}

# Looks at the page and marks the parts to use with data-sgk. Korean words are \u escapes (file stays ASCII):
# login, auth-done, get-code, get-code-again, QR-send, text(message), device-name column
$StageJs = @'
(function(){
var DEV=__DEVICE__;
function vis(e){if(!e)return false;var r=e.getBoundingClientRect();var s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';}
function txt(e){return ((e&&(e.innerText||e.value))||'').replace(/\s+/g,'');}
function mark(e,k){var o=document.querySelectorAll('[data-sgk="'+k+'"]');for(var i=0;i<o.length;i++)o[i].removeAttribute('data-sgk');if(e)e.setAttribute('data-sgk',k);return !!e;}
var btns=[].slice.call(document.querySelectorAll('button,a,input[type=submit],input[type=button],[role=button]')).filter(vis);
function btn(t){var i;for(i=0;i<btns.length;i++){if(txt(btns[i])===t)return btns[i];}for(i=0;i<btns.length;i++){if(txt(btns[i]).indexOf(t)>=0)return btns[i];}return null;}
var ins=[].slice.call(document.querySelectorAll('input')).filter(function(e){return vis(e)&&e.type!=='hidden';});
var pw=ins.filter(function(e){return e.type==='password';})[0];
var tx=ins.filter(function(e){return ['text','tel','number','email',''].indexOf(e.type)>=0;});
if(pw){mark(tx[0],'user');mark(pw,'pass');var lb=btn('\uB85C\uADF8\uC778');mark(lb,'login');return {stage:'login',ok:!!(tx[0]&&lb)};}
var done=btn('\uC778\uC99D\uC644\uB8CC');
if(done&&tx.length){mark(tx[0],'code');mark(done,'done');mark(btn('\uC778\uC99D\uBC88\uD638\uB2E4\uC2DC\uBC1B\uAE30'),'resend');return {stage:'otp'};}
var get=btn('\uC778\uC99D\uBC88\uD638\uBC1B\uAE30');
if(get){var sms=null,chk=false;ins.filter(function(e){return e.type==='radio';}).forEach(function(r){var l=r.closest('label')||r.parentElement;if(/SMS|\uBB38\uC790/i.test(txt(l))){sms=l;chk=r.checked;}});
 if(!sms){var all=document.querySelectorAll('label');for(var i=0;i<all.length;i++){if(vis(all[i])&&/SMS|\uBB38\uC790/i.test(txt(all[i]))){sms=all[i];var r2=all[i].querySelector('input');chk=!!(r2&&r2.checked);break;}}}
 mark(sms,'sms');mark(get,'get');return {stage:'method',sms:!!sms,checked:chk};}
var qr=btns.filter(function(b){return txt(b).indexOf('QR\uC1A1\uCD9C')>=0;});
if(qr.length){
 var ths=[].slice.call(document.querySelectorAll('th'));var ci=-1;for(var j=0;j<ths.length;j++){if(txt(ths[j])==='\uB2E8\uB9D0\uBA85'){ci=j;break;}}
 var names=[],hit=null,part=null,dev=(DEV||'').replace(/\s+/g,'');
 qr.forEach(function(b){var row=b.closest('tr');if(!row)return;var cells=row.querySelectorAll('td');var name=ci>=0&&cells[ci]?cells[ci].innerText.trim():'';if(name)names.push(name);
  if(dev){if(name&&name.replace(/\s+/g,'')===dev&&!hit)hit=b;else if(!part&&txt(row).indexOf(dev)>=0)part=b;}});
 mark(hit||part,'qr');return {stage:'list',found:!!(hit||part),names:names};}
return {stage:'other'};
})()
'@

function Mark-Point($k) {
  return Eval ("(function(){var e=document.querySelector('[data-sgk=" + $k + "]');if(!e)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()")
}
# In the hidden tab (log in ahead) Chrome does not deliver mouse and keyboard input to a tab that is
# not on screen, so there the helper clicks and fills with page script instead.
$script:jsOnly = $false
$JsClick = "(function(k){var e=document.querySelector('[data-sgk='+k+']');if(!e)return false;['pointerdown','mousedown','pointerup','mouseup'].forEach(function(t){try{e.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window}))}catch(x){}});if(e.focus)e.focus();e.click();return true})"
function Click-Mark($k) {
  if ($script:jsOnly) { return [bool](Eval ($JsClick + "('" + $k + "')")) }
  $pt = Mark-Point $k
  if (-not $pt) { return $false }
  Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = [double]$pt.x; y = [double]$pt.y } | Out-Null
  Cdp 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = [double]$pt.x; y = [double]$pt.y; button = 'left'; clickCount = 1 } | Out-Null
  Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = [double]$pt.x; y = [double]$pt.y; button = 'left'; clickCount = 1 } | Out-Null
  return $true
}
# Fill a field so it holds exactly $text. The browser may have filled a saved value already:
# if it matches, leave it; otherwise empty the field first, type, and check the result.
$FillJs = @'
(function(k, t, mode){
  var e = document.querySelector('[data-sgk=' + k + ']'); if (!e) return 'none';
  var setv = function(v){
    var d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value');
    if (d && d.set) d.set.call(e, v); else e.value = v;
    e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true}));
  };
  if (mode === 'check') return e.value === t ? 'same' : 'diff';
  if (mode === 'js') {
    e.focus(); setv(t);
    ['keydown', 'keyup'].forEach(function(n){ try { e.dispatchEvent(new KeyboardEvent(n, {bubbles: true, key: 'a'})); } catch (x) {} });
    e.dispatchEvent(new Event('blur', {bubbles: false})); e.dispatchEvent(new FocusEvent('focusout', {bubbles: true}));
    return e.value === t ? 'ok' : 'left';
  }
  if (mode === 'clear') { e.focus(); setv(''); if (e.select) e.select(); return e.value === '' ? 'empty' : 'left'; }
  if (e.value !== t) { setv(t); return 'fixed'; }
  return 'ok';
})
'@
function Fill-Mark($k, $text) {
  $t = ConvertTo-Json ([string]$text) -Compress
  if ($script:jsOnly) { return (Eval ($FillJs + "('" + $k + "'," + $t + ",'js')")) }
  # a real click first: Chrome hides a saved value from the page until a person touches the field,
  # and some sites keep the login button disabled until then
  Click-Mark $k | Out-Null
  Start-Sleep -Milliseconds 200
  $r = Eval ($FillJs + "('" + $k + "'," + $t + ",'check')")
  if ($r -eq 'none') { return 'none' }
  if ($r -eq 'same') { return 'same' }
  Eval ($FillJs + "('" + $k + "'," + $t + ",'clear')") | Out-Null
  Cdp 'Input.insertText' @{ text = [string]$text } | Out-Null
  Start-Sleep -Milliseconds 100
  return (Eval ($FillJs + "('" + $k + "'," + $t + ",'fix')"))
}

function Type-Mark($k, $text) {
  if ($script:jsOnly) { return ((Fill-Mark $k $text) -eq 'ok') }
  $okf = Eval ("(function(){var e=document.querySelector('[data-sgk=" + $k + "]');if(!e)return false;e.focus();if(e.select)e.select();return true})()")
  if (-not $okf) { return $false }
  Cdp 'Input.insertText' @{ text = [string]$text } | Out-Null
  return $true
}

$Never = [DateTime]::MinValue
$script:tLogin = $Never; $script:tGet = $Never; $script:tCode = $Never; $script:tQr = $Never
$script:code = ''; $script:resend = $false; $script:fast = $false; $script:devices = $null
$script:otpGo = $false; $script:device = ''
function Auto-Step($act) {
  $script:devices = $null
  $script:stage = ''
  $g = Eval ($StageJs.Replace('__DEVICE__', (ConvertTo-Json ([string]$script:device) -Compress)))
  if (-not $g) { return '' }
  $script:stage = [string]$g.stage
  if ($g.stage -eq 'list') { $script:devices = @($g.names) }
  if (-not $act) { return '' }   # remote window open: only look, the person is doing it
  $now = Get-Date
  switch ([string]$g.stage) {
    'login' {
      $c = Load-Cred
      if (-not $c -or -not $g.ok) { return 'login-manual' }
      $since = ($now - $script:tLogin).TotalSeconds
      if ($since -lt 600) { if ($since -gt 40) { return 'login-fail' }; $script:fast = $true; return 'login-sent' }
      # one PC logs in at a time (the server gives the turn, in order, a minute apart): wait for ours
      if (-not $script:otpGo) { $script:fast = $true; return 'login-turn' }
      # already filled by the browser with the right values: just press login
      Fill-Mark 'user' $c.u | Out-Null
      Fill-Mark 'pass' $c.p | Out-Null
      Start-Sleep -Milliseconds 300
      $offJs = "(function(){var b=document.querySelector('[data-sgk=login]');return !!(b&&(b.disabled||b.getAttribute('aria-disabled')==='true'))})()"
      if ($script:jsOnly -and (Eval $offJs)) {
        # hidden tab: no real input possible; the fields hold the right values, so enable the button
        Eval "(function(){var b=document.querySelector('[data-sgk=login]');if(b){b.disabled=false;b.removeAttribute('aria-disabled')}})()" | Out-Null
      }
      for ($i = 0; $i -lt 3 -and -not $script:jsOnly -and (Eval $offJs); $i++) {
        # login still disabled: leave the field with Tab (some sites check on blur), then touch both fields again
        Cdp 'Input.dispatchKeyEvent' @{ type = 'keyDown'; key = 'Tab'; code = 'Tab'; windowsVirtualKeyCode = 9 } | Out-Null
        Cdp 'Input.dispatchKeyEvent' @{ type = 'keyUp'; key = 'Tab'; code = 'Tab'; windowsVirtualKeyCode = 9 } | Out-Null
        Start-Sleep -Milliseconds 400
        if (Eval $offJs) { Click-Mark 'user' | Out-Null; Start-Sleep -Milliseconds 200; Click-Mark 'pass' | Out-Null; Start-Sleep -Milliseconds 400 }
      }
      Click-Mark 'login' | Out-Null
      $script:tLogin = $now; $script:fast = $true
      return 'login-sent'
    }
    'method' {
      if ($g.sms -and -not $g.checked) { Click-Mark 'sms' | Out-Null; Start-Sleep -Milliseconds 400 }
      if (-not $script:otpGo) { $script:fast = $true; return 'otp-turn' }
      if (($now - $script:tGet).TotalSeconds -lt 30) { $script:fast = $true; return 'otp-wait' }
      Click-Mark 'get' | Out-Null
      $script:tGet = $now; $script:resend = $false; $script:fast = $true
      return 'otp-wait'
    }
    'otp' {
      if (-not $script:otpGo) { $script:fast = $true; return 'otp-turn' }
      if ($script:tGet -eq $Never) { $script:tGet = $now }
      if ($script:resend) {
        # the site refuses a new code within a minute of the last request
        if (($now - $script:tGet).TotalSeconds -lt 65) { $script:fast = $true; return 'otp-wait' }
        Click-Mark 'resend' | Out-Null
        $script:tGet = $now; $script:tCode = $Never; $script:resend = $false; $script:code = ''
        return 'otp-wait'
      }
      if ($script:code) {
        Type-Mark 'code' $script:code | Out-Null
        Start-Sleep -Milliseconds 500
        Click-Mark 'done' | Out-Null
        $script:code = ''; $script:tCode = $now; $script:fast = $true
        return 'otp-entered'
      }
      if ($script:tCode -gt $script:tGet) {
        if (($now - $script:tCode).TotalSeconds -lt 8) { $script:fast = $true; return 'otp-entered' }
        return 'otp-bad'
      }
      if (($now - $script:tGet).TotalSeconds -gt 600) { return 'otp-expired' }
      return 'otp-wait'
    }
    'list' {
      $script:devices = @($g.names)
      if ($script:made -or $script:prepTab) { return 'list' }          # opened only to log in: leave the button alone
      if (-not $g.found) { return 'list-nodevice' }
      if (($now - $script:tQr).TotalSeconds -lt 90) { return 'qr' }
      $before = @(Get-Pages | ForEach-Object { $_.id })
      Click-Mark 'qr' | Out-Null
      $script:tQr = $now
      Start-Sleep -Milliseconds 2500
      # if the button opened another window, show it in the signage window instead (so the schedule can close it)
      $new = @(Get-Pages | Where-Object { $before -notcontains $_.id })
      if ($new.Count -gt 0) {
        Cdp 'Page.navigate' @{ url = [string]$new[0].url } | Out-Null
        try { Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Port + '/json/close/' + $new[0].id) -TimeoutSec 5 | Out-Null } catch {}
      }
      return 'qr'
    }
  }
  return ''
}

# ---- self update ----
# PCs stay on for weeks, so the helper checks the signage site for a newer copy and restarts itself with it.
$AgentUrl = 'https://event.beommy.com/signage/agent.ps1'
if ($env:SG_AGENT_URL) { $AgentUrl = $env:SG_AGENT_URL }
$UpdateMin = 30
if ($env:SG_UPDATE_MIN) { $UpdateMin = [double]$env:SG_UPDATE_MIN }
$script:nextUpdate = (Get-Date).AddMinutes([Math]::Min([double]5, [double]$UpdateMin))
function Try-Update {
  if ((Get-Date) -lt $script:nextUpdate) { return }
  $script:nextUpdate = (Get-Date).AddMinutes($UpdateMin)
  $me = $PSCommandPath
  if (-not $me) { return }
  try {
    $r = Invoke-WebRequest -Uri $AgentUrl -UseBasicParsing -TimeoutSec 30
    $text = $r.Content
    if ($text -is [byte[]]) { $text = [Text.Encoding]::UTF8.GetString($text) }
    $m = [regex]::Match($text, '(?m)^\$Ver = \x27([^\x27]+)\x27')
    if (-not $m.Success -or $m.Groups[1].Value -eq $Ver) { return }
    $errs = $null
    [void][System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errs)
    if ($errs -and $errs.Count -gt 0) { return }      # broken download: keep running this copy
    [IO.File]::WriteAllText($me, $text, (New-Object Text.UTF8Encoding($false)))
    Cdp-Close
    $mutex.ReleaseMutex(); $mutex.Dispose()
    $exe = (Get-Process -Id $PID).Path
    $args2 = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ('"' + $me + '"'))
    if ($PlainTest) { $args2 = @('-NoProfile', '-File', $me) }   # tests off Windows: no hidden-window option there
    Start-Process -FilePath $exe -ArgumentList $args2 | Out-Null
    exit 0
  } catch {}
}

# ---- log in ahead ----
# The server names a login site that a schedule will open within 30 minutes. The helper opens it in a
# tab behind the signage (nothing changes on screen), logs in there, and closes the tab again: the login
# stays in Chrome, so at the scheduled time the QR page opens already logged in.
$script:prep = ''; $script:prepKey = ''; $script:prepDone = ''; $script:prepTab = ''; $script:prepAt = $Never
# how the last log-in-ahead ended, shown on the admin card: ok / already / fail / manual / open / timeout / end / gone
$script:prepRes = $null; $script:prepNeeded = $false; $script:prepLastNeed = $false; $script:prepStage = ''; $script:prepAuto = ''
function Open-PrepTab($url) {
  $script:prepNeeded = $false; $script:prepLastNeed = $false; $script:prepStage = ''; $script:prepAuto = ''
  $v = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Port + '/json/version') -TimeoutSec 5
  Cdp-Connect $v.webSocketDebuggerUrl
  $t = Cdp 'Target.createTarget' @{ url = [string]$url; background = $true }
  Cdp-Close
  $script:prepTab = [string]$t.targetId
  $script:prepAt = Get-Date
}
function Close-PrepTab($done, $why) {
  if ($script:prepTab) {
    $res = $why
    if (-not $script:prepLastNeed) { if ($script:prepNeeded) { $res = 'ok' } else { $res = 'already' } }
    elseif ($done) { if ($script:prepAuto -eq 'login-manual') { $res = 'manual' } else { $res = 'fail' } }
    $script:prepRes = @{ key = $script:prepKey; res = $res; stage = $script:prepStage; auto = $script:prepAuto }
    try { Invoke-RestMethod -Uri ('http://127.0.0.1:' + $Port + '/json/close/' + $script:prepTab) -TimeoutSec 5 | Out-Null } catch {}
    Cdp-Close
  }
  $script:prepTab = ''
  if ($done) { $script:prepDone = $script:prepKey }
}

# ---- main loop ----
$every = 10
$script:on = $false
$script:site = $null
$script:prevNeed = $false
$last = ''
$lastSent = [DateTime]::MinValue
while ($true) {
  $busy = $false
  if (-not $script:on) { Try-Update }
  try {
    $pages = Get-Pages
    if ($script:made -and -not ($pages | Where-Object { $_.id -eq $script:made })) { $script:made = '' }
    if ($script:prepTab -and -not ($pages | Where-Object { $_.id -eq $script:prepTab })) {
      $script:prepRes = @{ key = $script:prepKey; res = 'gone'; stage = $script:prepStage; auto = $script:prepAuto }
      if (-not $script:prepLastNeed) { if ($script:prepNeeded) { $script:prepRes.res = 'ok' } else { $script:prepRes.res = 'already' } }
      $script:prepTab = ''
    }
    $others = @($pages | Where-Object { $_.id -ne $script:prepTab -and $_.url -notlike ('*' + $Player + '*') -and $_.url -notlike 'devtools*' -and $_.url -notlike 'chrome*' -and $_.url -ne 'about:blank' })
    # the schedule has started (its window is open) or the time has passed: the hidden tab is no longer needed
    if ($script:prepTab) {
      $why = ''
      if ($others.Count -gt 0) { $why = 'open' } elseif (-not $script:prep) { $why = 'end' } elseif (((Get-Date) - $script:prepAt).TotalMinutes -gt 40) { $why = 'timeout' }
      if ($why) { Close-PrepTab $false $why; $pages = Get-Pages }
    }
    $script:site = $null
    if ($script:made) { $script:site = $pages | Where-Object { $_.id -eq $script:made } | Select-Object -First 1 }
    if (-not $script:site -and $script:prepTab) { $script:site = $pages | Where-Object { $_.id -eq $script:prepTab } | Select-Object -First 1 }
    if (-not $script:site -and $others.Count -gt 0) { $script:site = $others[0] }
    $target = $script:site
    if (-not $target) { $target = $pages | Select-Object -First 1 }
    $st = @{ site = [bool]$script:site; ver = $Ver; made = [bool]$script:made; cred = (Test-Path $CredFile) }
    $script:fast = $false
    if ($target) { Cdp-Connect $target.webSocketDebuggerUrl }
    if ($script:site) {
      $st.url = ($script:site.url -split '[?#]')[0]   # no query: it can carry personal values
      $st.title = $script:site.title
      $need = $false
      try { $need = [bool](Eval $NeedJs) } catch {}
      # act on its own, except right after a person clicked or typed in the remote window
      $act = ((Get-Date) - $script:tManual).TotalSeconds -gt 20
      $script:jsOnly = [bool]($script:prepTab -and $script:site.id -eq $script:prepTab)
      try { $st.auto = Auto-Step $act } catch { $st.auto = 'error' }
      if ($script:devices) { $st.devices = $script:devices }
      if (@('login', 'method', 'otp') -contains $script:stage) { $need = $true }   # still inside the login / 2nd-step pages
      if ($script:site.url -match 'login|signin|sign-in|/auth') { $need = $true }
      $st.need = $need
      if ($need -ne $script:prevNeed) { $script:expAt = [DateTime]::MinValue; $script:prevNeed = $need }
      $st.exp = 0
      if (-not $need) { $st.exp = Login-Exp $script:site.url }
      $isPrep = [bool]($script:prepTab -and $script:site.id -eq $script:prepTab)
      if (-not $need -and -not $isPrep -and (-not $st.auto -or $st.auto -eq 'qr')) {
        $qr = $false
        try { $qr = [bool](Eval $QrJs) } catch {}
        $st.qr = $qr
        if ($qr) { $script:noQrAt = [DateTime]::MinValue }
        elseif ($script:noQrAt -eq [DateTime]::MinValue) { $script:noQrAt = Get-Date }
        elseif (((Get-Date) - $script:noQrAt).TotalSeconds -gt 60 -and ((Get-Date) - $script:tSelfReload).TotalMinutes -gt 5) {
          # no QR for a minute: refresh the page once on our own (the server warns Telegram after two minutes)
          $script:tSelfReload = Get-Date
          try { Cdp 'Page.reload' $null | Out-Null } catch {}
        }
      } else { $script:noQrAt = [DateTime]::MinValue }
      if ($script:prepTab -and $script:site.id -eq $script:prepTab) {
        $st.prep = $true
        $script:prepLastNeed = $need
        if ($need) { $script:prepNeeded = $true; if ($script:stage) { $script:prepStage = $script:stage }; if ($st.auto) { $script:prepAuto = [string]$st.auto } }
        # logged in (or nothing this PC can do on its own): close the hidden tab, the login stays in Chrome
        $settled = ((Get-Date) - $script:prepAt).TotalSeconds -gt 8 -and (Eval 'document.readyState') -eq 'complete'
        if ($settled -and (-not $need -or @('login-manual', 'login-fail') -contains $st.auto)) { Close-PrepTab $true 'fail' }
      }
    }
    if ($script:prepRes) { $st.prepRes = $script:prepRes }
    $body = @{ action = 'agent'; screen = $Screen; key = $Key; st = $st }
    if ($target -and -not ($script:prepTab -and $target.id -eq $script:prepTab) -and ((Get-Date) - $script:tThumb).TotalSeconds -ge 60) {
      $script:tThumb = Get-Date
      try {
        $big = (Shot).img; $tb = ''
        try { $tb = Small-Jpeg $big } catch {}   # System.Drawing may be missing (tests off Windows)
        if (-not $tb) { $r2 = Cdp 'Page.captureScreenshot' @{ format = 'jpeg'; quality = 12 }; if ($r2.data.Length -lt 90000) { $tb = $r2.data } }
        if ($tb) { $body.thumb = @{ img = $tb } }
      } catch {}
    }
    if ($script:on -and $target -and -not ($script:prepTab -and $target.id -eq $script:prepTab)) {
      $sh = Shot
      if ($sh.img -ne $last -or ((Get-Date) - $lastSent).TotalSeconds -gt 50) {
        $body.shot = $sh
        $last = $sh.img
        $lastSent = Get-Date
      }
    }
    $r = Call-Server $body
    if ($r.every) { $every = [int]$r.every }
    $script:otpGo = [bool]$r.otpGo
    $script:device = [string]$r.device
    $script:prep = [string]$r.prep
    if ($r.prepKey) { $script:prepKey = [string]$r.prepKey }
    if ($script:prep -and -not $script:prepTab -and -not $script:site -and $script:prepKey -ne $script:prepDone) {
      try { Open-PrepTab $script:prep; $busy = $true } catch {}
    }
    $script:on = [bool]$r.on
    if (-not $script:on) { $last = '' }
    if ($r.inputs -and $target) {
      foreach ($ev in @($r.inputs)) { Do-Input $ev }
      $busy = $true
    }
  } catch {
    Cdp-Close
    Start-Sleep -Seconds 3
  }
  if ($busy -or $script:fast) { Start-Sleep -Milliseconds 500 }
  elseif ($script:on) { Start-Sleep -Milliseconds 200 }
  else { Start-Sleep -Seconds $every }
}
