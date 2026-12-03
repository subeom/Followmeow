# SPDX-FileCopyrightText: 2026 subeomlee
# SPDX-License-Identifier: GPL-2.0-only

param(
  [switch]$Watch
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = "Stop"

Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class FollowmeowIme {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int left;
    public int top;
    public int right;
    public int bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct GUITHREADINFO {
    public int cbSize;
    public int flags;
    public IntPtr hwndActive;
    public IntPtr hwndFocus;
    public IntPtr hwndCapture;
    public IntPtr hwndMenuOwner;
    public IntPtr hwndMoveSize;
    public IntPtr hwndCaret;
    public RECT rcCaret;
  }

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr processId);

  [DllImport("user32.dll")]
  public static extern bool GetGUIThreadInfo(uint idThread, ref GUITHREADINFO lpgui);

  [DllImport("user32.dll")]
  public static extern IntPtr GetKeyboardLayout(uint idThread);

  [DllImport("imm32.dll")]
  public static extern IntPtr ImmGetDefaultIMEWnd(IntPtr hWnd);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr SendMessageTimeoutW(
    IntPtr hWnd,
    uint Msg,
    IntPtr wParam,
    IntPtr lParam,
    uint fuFlags,
    uint uTimeout,
    out IntPtr lpdwResult
  );
}
"@

$script:consecutiveTimeouts = 0

function Get-FollowmeowImeJson {
  param([bool]$AllowTransient)

  $window = [FollowmeowIme]::GetForegroundWindow()
  if ($window -eq [IntPtr]::Zero) {
    if ($AllowTransient) {
      return '{"status":"transient"}'
    }
    throw "foreground-window-unavailable"
  }

  $threadId = [FollowmeowIme]::GetWindowThreadProcessId($window, [IntPtr]::Zero)
  if ($threadId -eq 0) {
    if ($AllowTransient) {
      return '{"status":"transient"}'
    }
    throw "foreground-thread-unavailable"
  }

  $guiInfo = New-Object FollowmeowIme+GUITHREADINFO
  $guiInfo.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($guiInfo)
  $targetWindow = $window
  if ([FollowmeowIme]::GetGUIThreadInfo($threadId, [ref]$guiInfo)) {
    if ($guiInfo.hwndFocus -ne [IntPtr]::Zero) {
      $targetWindow = $guiInfo.hwndFocus
    } elseif ($guiInfo.hwndActive -ne [IntPtr]::Zero) {
      $targetWindow = $guiInfo.hwndActive
    }
  }

  $focusThreadId = $threadId
  if ($targetWindow -ne $window) {
    $candidateThreadId = [FollowmeowIme]::GetWindowThreadProcessId($targetWindow, [IntPtr]::Zero)
    if ($candidateThreadId -ne 0) {
      $focusThreadId = $candidateThreadId
    }
  }

  $layout = [FollowmeowIme]::GetKeyboardLayout($focusThreadId).ToInt64() -band 0xFFFF
  $imeWindow = [FollowmeowIme]::ImmGetDefaultIMEWnd($targetWindow)
  if ($imeWindow -eq [IntPtr]::Zero -and $targetWindow -ne $window) {
    $imeWindow = [FollowmeowIme]::ImmGetDefaultIMEWnd($window)
  }

  $imeOpen = $false
  $imeNative = $false
  if ($layout -eq 0x0412) {
    if ($imeWindow -eq [IntPtr]::Zero) {
      $script:consecutiveTimeouts = 0
      return '{"status":"unknown"}'
    }
    $openResult = [IntPtr]::Zero
    $openOk = [FollowmeowIme]::SendMessageTimeoutW(
      $imeWindow,
      0x0283,
      [IntPtr]0x0005,
      [IntPtr]::Zero,
      0x0002,
      80,
      [ref]$openResult
    )
    if ($openOk -eq [IntPtr]::Zero) {
      $win32Error = [System.Runtime.InteropServices.Marshal]::GetLastWin32Error()
      if ($AllowTransient -and $win32Error -eq 1460 -and $script:consecutiveTimeouts -lt 25) {
        $script:consecutiveTimeouts += 1
        return '{"status":"transient"}'
      }
      $script:consecutiveTimeouts = 0
      return '{"status":"unknown"}'
    }
    $script:consecutiveTimeouts = 0
    $imeOpen = $openResult.ToInt64() -ne 0

    $convResult = [IntPtr]::Zero
    $convOk = [FollowmeowIme]::SendMessageTimeoutW(
      $imeWindow,
      0x0283,
      [IntPtr]0x0001,
      [IntPtr]::Zero,
      0x0002,
      80,
      [ref]$convResult
    )
    if ($convOk -ne [IntPtr]::Zero) {
      $imeNative = ($convResult.ToInt64() -band 0x0001) -ne 0
    } elseif ($imeOpen) {
      $imeNative = $true
    }
  }

  return (@{
    layoutId = "{0:X4}" -f $layout
    imeOpen = $imeOpen
    imeNative = $imeNative
  } | ConvertTo-Json -Compress)
}

if (-not $Watch) {
  [Console]::Out.WriteLine((Get-FollowmeowImeJson -AllowTransient:$false))
  [Console]::Out.Flush()
  exit 0
}

$lastEmitted = ""
$ticksSinceHeartbeat = 0
while ($true) {
  $current = Get-FollowmeowImeJson -AllowTransient:$true
  if ($current -ne $lastEmitted -or $ticksSinceHeartbeat -ge 10) {
    [Console]::Out.WriteLine($current)
    [Console]::Out.Flush()
    $lastEmitted = $current
    $ticksSinceHeartbeat = 0
  } else {
    $ticksSinceHeartbeat += 1
  }
  Start-Sleep -Milliseconds 80
}
