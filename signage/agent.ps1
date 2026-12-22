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
$Ver = '1'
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
  $scale = [Math]::Min(1.0, 1000.0 / [Math]::Max($script:vw, 1))
  $clip = @{ x = [double]$v.pageX; y = [double]$v.pageY; width = $script:vw; height = $script:vh; scale = $scale }
  $r = Cdp 'Page.captureScreenshot' @{ format = 'jpeg'; quality = 55; clip = $clip }
  return @{ img = $r.data; w = [int]($script:vw * $scale); h = [int]($script:vh * $scale) }
}

# ---- what the admin page sent ----
$script:made = ''   # tab this helper opened (for login), can be closed again
$KeyInfo = @{
  Enter = @{ code = 'Enter'; vk = 13; text = "`r" }
  Backspace = @{ code = 'Backspace'; vk = 8; text = '' }
  Tab = @{ code = 'Tab'; vk = 9; text = '' }
  Escape = @{ code = 'Escape'; vk = 27; text = '' }
}
function Do-Input($ev) {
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

# ---- main loop ----
$every = 10
$script:on = $false
$script:site = $null
$script:prevNeed = $false
$last = ''
$lastSent = [DateTime]::MinValue
while ($true) {
  $busy = $false
  try {
    $pages = Get-Pages
    if ($script:made -and -not ($pages | Where-Object { $_.id -eq $script:made })) { $script:made = '' }
    $script:site = $null
    if ($script:made) { $script:site = $pages | Where-Object { $_.id -eq $script:made } | Select-Object -First 1 }
    if (-not $script:site) {
      $script:site = $pages | Where-Object { $_.url -notlike ('*' + $Player + '*') -and $_.url -notlike 'devtools*' -and $_.url -notlike 'chrome*' -and $_.url -ne 'about:blank' } | Select-Object -First 1
    }
    $target = $script:site
    if (-not $target) { $target = $pages | Select-Object -First 1 }
    $st = @{ site = [bool]$script:site; ver = $Ver; made = [bool]$script:made }
    if ($target) { Cdp-Connect $target.webSocketDebuggerUrl }
    if ($script:site) {
      $st.url = ($script:site.url -split '[?#]')[0]   # no query: it can carry personal values
      $st.title = $script:site.title
      $need = $false
      try { $need = [bool](Eval $NeedJs) } catch {}
      if ($script:site.url -match 'login|signin|sign-in|/auth') { $need = $true }
      $st.need = $need
      if ($need -ne $script:prevNeed) { $script:expAt = [DateTime]::MinValue; $script:prevNeed = $need }
      $st.exp = 0
      if (-not $need) { $st.exp = Login-Exp $script:site.url }
    }
    $body = @{ action = 'agent'; screen = $Screen; key = $Key; st = $st }
    if ($script:on -and $target) {
      $sh = Shot
      if ($sh.img -ne $last -or ((Get-Date) - $lastSent).TotalSeconds -gt 50) {
        $body.shot = $sh
        $last = $sh.img
        $lastSent = Get-Date
      }
    }
    $r = Call-Server $body
    if ($r.every) { $every = [int]$r.every }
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
  if ($busy) { Start-Sleep -Milliseconds 500 }
  elseif ($script:on) { Start-Sleep -Milliseconds 200 }
  else { Start-Sleep -Seconds $every }
}
