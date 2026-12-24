#requires -Version 5.1
using namespace System.Windows.Automation

# One UTF-8 JSON line in, one ASCII JSON line out. Never run from the panel reader.
param([switch]$SelfTest)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$publicLabel = '\A(?:请)?(?:输入|发表|发送)?(?:公屏(?:发言|消息|评论)?|直播评论|评论|弹幕)(?:内容|输入框)?[.。…]*\z'

function Assert-Fresh($request) {
    $remaining = $request.expiresAt - [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($remaining -le 0 -or $remaining -gt 60000) { throw 'expired' }
}

function Assert-Request($request) {
    if ($request -isnot [pscustomobject] -or $request.op -isnot [string] -or
        $request.pid.GetType() -notin @([int], [long]) -or
        $request.pid -lt 0 -or $request.pid -gt [int]::MaxValue -or
        $request.expiresAt.GetType() -notin @([int], [long]) -or
        $request.target -isnot [string] -or $request.text -isnot [string]) { throw 'failed' }
    if ($request.op -ceq 'probe') {
        if ($request.text.Length -or $request.target.Length) { throw 'failed' }
    } elseif ($request.op -ceq 'send') {
        if ($request.target -cnotmatch '\A[0-9]{1,10}\.[0-9]{1,19}\.[0-9]{1,10}\z' -or
            $request.text -cnotmatch '\A谢谢[\u4e00-\u9fffA-Za-z0-9]{1,10}送的[\u4e00-\u9fff]{1,10}！\z') { throw 'failed' }
    } else { throw 'failed' }
    Assert-Fresh $request
}

function Find-Visible($root, $property, $value) {
    $condition = [PropertyCondition]::new($property, $value)
    foreach ($item in $root.FindAll([TreeScope]::Descendants, $condition)) {
        if (!$item.Current.IsOffscreen -and !$item.Current.BoundingRectangle.IsEmpty) { $item }
    }
}

function Resolve-Window($request) {
    # MainWindowHandle can be the control center. Match the studio by process AND title.
    $processes = @([Diagnostics.Process]::GetProcessesByName('直播伴侣'))
    if (!$processes.Count) { throw 'window' }
    $title = [PropertyCondition]::new([AutomationElement]::NameProperty, '直播伴侣')
    $matchesByTitle = [AutomationElement]::RootElement.FindAll([TreeScope]::Children, $title)
    $windows = @($matchesByTitle | Where-Object {
        $_.Current.ProcessId -in $processes.Id
    })
    if ($windows.Count -ne 1 -or $windows[0].Current.IsOffscreen) { throw 'window' }
    $window = $windows[0]
    $ownerId = $window.Current.ProcessId
    $handle = $window.Current.NativeWindowHandle
    if (!$handle -or !$window.Current.IsEnabled -or $window.Current.ControlType -ne [ControlType]::Window) { throw 'window' }
    $owner = $processes | Where-Object { $_.Id -eq $ownerId }
    $created = $owner.StartTime.ToUniversalTime().Ticks
    $target = '{0}.{1}.{2}' -f $ownerId, $created, ([long]$handle -band 4294967295L)
    if ($owner.HasExited -or ($request.pid -and $request.pid -ne $ownerId) -or
        ($request.op -ceq 'send' -and !$target.Equals($request.target))) { throw 'changed' }
    return @{ Element = $window; Target = $target }
}

function Resolve-Panel($request) {
    Assert-Fresh $request
    $studio = Resolve-Window $request
    $window = $studio.Element
    $bounds = $window.Current.BoundingRectangle
    $buttons = @(Find-Visible $window ([AutomationElement]::ControlTypeProperty) ([ControlType]::Button))
    $live = @($buttons | Where-Object { $_.Current.IsEnabled -and $_.Current.Name -cmatch '\A(?:结束直播|停止直播|下播|结束本场直播)\z' })
    if ($live.Count -ne 1 -or ($buttons | Where-Object { $_.Current.Name -cmatch '\A(?:开始直播|开播|恢复直播|重新开播|继续直播)\z' })) { throw 'offline' }

    $headers = @(Find-Visible $window ([AutomationElement]::NameProperty) '互动消息')
    if ($headers.Count -ne 1 -or $headers[0].Current.ControlType -ne [ControlType]::Text) { throw 'layout' }
    $header = $headers[0].Current.BoundingRectangle
    # Bounds only validate the sidebar. They never direct input.
    $panel = $headers[0]
    for ($depth = 0; $depth -lt 10; $depth++) {
        $panel = [TreeWalker]::ControlViewWalker.GetParent($panel)
        if (!$panel -or [Automation]::Compare($window, $panel)) { throw 'layout' }
        $box = $panel.Current.BoundingRectangle
        if ($box.Left -ge $bounds.Left + $bounds.Width * 0.55 -and
            $box.Width -ge $bounds.Width * 0.12 -and $box.Height -ge $bounds.Height * 0.24 -and
            $box.Right -ge $bounds.Left + $bounds.Width * 0.78 -and
            $box.Bottom -ge $bounds.Top + $bounds.Height * 0.55 -and
            $box.Contains($header) -and $header.Top -le $box.Top + $box.Height * 0.2) { break }
    }
    if ($depth -ge 10 -or !$panel.Current.IsEnabled -or $panel.Current.IsOffscreen) { throw 'layout' }
    $edits = @(Find-Visible $panel ([AutomationElement]::ControlTypeProperty) ([ControlType]::Edit))
    $actions = @(Find-Visible $panel ([AutomationElement]::ControlTypeProperty) ([ControlType]::Button))
    $send = @($actions | Where-Object { $_.Current.Name -cmatch '\A发送(?:评论|弹幕|公屏消息)?\z' })
    if ($edits.Count -ne 1 -or $send.Count -ne 1 -or
        ($actions | Where-Object { $_.Current.Name -match '私信|私聊|群聊|回复|悄悄话' })) { throw 'layout' }

    $markers = Find-Visible $panel ([AutomationElement]::ControlTypeProperty) ([ControlType]::Text)
    $edit = $edits[0]
    $button = $send[0]
    $field = $edit.Current.BoundingRectangle
    $action = $button.Current.BoundingRectangle
    # Only mode indicators near the editor are relevant, not the chat transcript.
    if ($markers | Where-Object {
        $_.Current.BoundingRectangle.Bottom -ge $field.Top - 44 -and
        $_.Current.Name -match '\A(?:私信|私聊|群聊|回复|悄悄话|发送给)'
    }) { throw 'layout' }
    if (!$box.Contains($field) -or !$box.Contains($action) -or
        $field.Top -lt $box.Top + $box.Height * 0.6 -or $field.Width -lt 60 -or
        $action.Left -lt $field.Right - 2 -or $action.Left -gt $field.Right + 60 -or
        $field.Bottom -le $action.Top -or $field.Top -ge $action.Bottom -or
        $edit.Current.IsPassword -or !$edit.Current.IsEnabled) { throw 'layout' }
    $label = $edit.Current.Name
    $help = $edit.Current.HelpText
    if (($label -cnotmatch $publicLabel -and $help -cnotmatch $publicLabel) -or
        "$label $help $($button.Current.HelpText)" -match '私信|私聊|群聊|回复|悄悄话|[@＠]') { throw 'layout' }

    $value = $null
    $invoke = $null
    if (!$edit.TryGetCurrentPattern([ValuePattern]::Pattern, [ref]$value) -or
        !$button.TryGetCurrentPattern([InvokePattern]::Pattern, [ref]$invoke) -or
        $value.Current.IsReadOnly) { throw 'unsupported' }
    return @{ Target = $studio.Target; Window = $window; Panel = $panel; Live = $live[0]
        Edit = $edit; Button = $button; Value = $value; Invoke = $invoke }
}

function Assert-Ready($panel, [string]$expected) {
    if (!$panel.Window.Current.IsEnabled -or $panel.Window.Current.IsOffscreen -or
        !$panel.Live.Current.IsEnabled -or $panel.Live.Current.IsOffscreen -or
        $panel.Live.Current.Name -cnotmatch '\A(?:结束直播|停止直播|下播|结束本场直播)\z') { throw 'offline' }
    if (!$panel.Edit.Current.IsEnabled -or $panel.Edit.Current.IsOffscreen -or
        $panel.Button.Current.IsOffscreen -or $panel.Edit.Current.HasKeyboardFocus -or
        $panel.Button.Current.HasKeyboardFocus -or !$expected.Equals($panel.Value.Current.Value)) { throw 'busy' }
}

function Invoke-Thanks($request) {
    Assert-Request $request
    $first = Resolve-Panel $request
    Assert-Ready $first ''
    Assert-Fresh $request
    if ($request.op -ceq 'probe') { return @{ ok = $true; target = $first.Target } }

    # The submit button may be disabled until a value exists. Never clear a draft,
    # retry, or use keyboard emulation when the provider cannot confirm the result.
    $first.Value.SetValue($request.text)
    $last = Resolve-Panel $request
    foreach ($key in 'Window','Live','Panel','Edit','Button') {
        if (![Automation]::Compare($first[$key], $last[$key])) { throw 'changed' }
    }
    if (!$last.Button.Current.IsEnabled) { throw 'busy' }
    Assert-Ready $last $request.text
    Assert-Fresh $request
    $last.Invoke.Invoke()
    return @{ ok = $true }
}

function Test-Offline {
    # No UI Automation assembly, process enumeration, or window access on this path.
    $sample = [pscustomobject]@{ op='probe'; pid=0; target=''; text=''
        expiresAt=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 5500 }
    Assert-Request $sample
    $sample.op = 'send'
    $sample.target = '123.456.789'
    $sample.text = '谢谢小熊送的小心心！'
    Assert-Request $sample
    foreach ($bad in @('谢谢@小熊送的礼物！','谢谢https://x送的礼物！',('谢谢小熊送的礼物！' + [char]10),'谢谢你！')) {
        $sample.text = $bad
        try { Assert-Request $sample; throw 'accepted' } catch { if ($_.Exception.Message -cne 'failed') { throw } }
    }
    $view = @{ IsEnabled=$true; IsOffscreen=$false; HasKeyboardFocus=$false }
    $visible = @{ Current=$view }
    $fake = @{ Window=$visible; Edit=$visible; Button=$visible
        Live=@{Current=@{IsEnabled=$true; IsOffscreen=$false; Name='下播'}}
        Value=@{Current=@{Value=''}} }
    Assert-Ready $fake ''
    $fake.Value.Current.Value = '草稿'
    try { Assert-Ready $fake ''; throw 'accepted' } catch { if ($_.Exception.Message -cne 'busy') { throw } }
    $view.HasKeyboardFocus = $true
    try { Assert-Ready $fake '草稿'; throw 'accepted' } catch { if ($_.Exception.Message -cne 'busy') { throw } }
    $view.HasKeyboardFocus = $false
    $fake.Live.Current.Name = '开始直播'
    try { Assert-Ready $fake '草稿'; throw 'accepted' } catch { if ($_.Exception.Message -cne 'offline') { throw } }
    $sample.text = '谢谢你送的礼物！'
    $sample.expiresAt = 0L
    try { Assert-Request $sample; throw 'accepted' } catch { if ($_.Exception.Message -cne 'expired') { throw } }
    if ('发送弹幕' -cnotmatch $publicLabel -or '发送私信' -cmatch $publicLabel -or '说点什么' -cmatch $publicLabel) { throw 'failed' }
    return @{ ok = $true }
}

try {
    if ($SelfTest) { $result = Test-Offline }
    else {
        if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'unsupported' }
        $reader = [IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.UTF8Encoding]::new($false, $true), $false)
        $line = $reader.ReadLine()
        if (!$line -or $line.Length -gt 1024) { throw 'failed' }
        $request = ConvertFrom-Json -InputObject $line
        Assert-Request $request
        try { Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase } catch { throw 'unsupported' }
        $result = Invoke-Thanks $request
    }
} catch {
    $reason = $_.Exception.Message
    if ($_.Exception.GetBaseException() -is [UnauthorizedAccessException]) { $reason = 'permission' }
    elseif ($reason -cnotin @('window','layout','offline','busy','expired','changed','unsupported')) { $reason = 'failed' }
    $result = @{ ok = $false; reason = $reason }
}
[Console]::WriteLine(($result | ConvertTo-Json -Compress))
if ($SelfTest -and !$result.ok) { exit 1 }
