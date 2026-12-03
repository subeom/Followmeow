// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import { execFile, spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import {
  classifyMacLayout,
  parseMacLayout,
  parseWindowsLayoutStrict,
  parseWindowsStreamLine,
  type LanguageObservation,
} from "../domain/language";
import type { PlatformName } from "../domain/types";

export type ProcessResult = Readonly<{
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}>;
export type ProcessRunner = (
  command: string,
  args: readonly string[],
  timeoutMs: number,
  signal: AbortSignal,
) => Promise<ProcessResult>;
export type StreamHandlers = Readonly<{
  onLine: (line: string) => void;
  onExit: (exitCode: number | null) => void;
}>;
export type StreamRunner = (
  command: string,
  args: readonly string[],
  signal: AbortSignal,
  handlers: StreamHandlers,
) => void;
export type ProviderError =
  | "provider-exit"
  | "provider-timeout"
  | "provider-output";

const POLL_INTERVAL_MS = 1_000;
const PROCESS_TIMEOUT_MS = 1_500;
const STREAM_STARTUP_WATCHDOG_MS = 12_000;
const STREAM_WATCHDOG_MS = 2_600;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;

export const spawnLineStream: StreamRunner = (
  command,
  args,
  signal,
  handlers,
) => {
  const child = spawn(command, [...args], {
    shell: false,
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  let exited = false;
  let buffer = "";
  const finish = (code: number | null) => {
    if (exited) {
      return;
    }
    exited = true;
    handlers.onExit(code);
  };
  const onAbort = () => {
    if (!child.killed) {
      child.kill();
    }
  };
  if (signal.aborted) {
    onAbort();
    return;
  }
  signal.addEventListener("abort", onAbort, { once: true });
  child.stdout?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    buffer += chunk;
    if (buffer.length > 8_192) {
      buffer = "";
      child.kill();
      finish(1);
      return;
    }
    let newlineIndex = buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex).replace(/\r$/, "");
      buffer = buffer.slice(newlineIndex + 1);
      if (line.length > 0) {
        handlers.onLine(line);
      }
      newlineIndex = buffer.indexOf("\n");
    }
  });
  child.on("error", () => {
    signal.removeEventListener("abort", onAbort);
    finish(null);
  });
  child.on("close", (code) => {
    signal.removeEventListener("abort", onAbort);
    finish(code);
  });
};

export const runProcess: ProcessRunner = (
  command,
  args,
  timeoutMs,
  signal,
) =>
  new Promise((resolve) => {
    execFile(
      command,
      [...args],
      {
        encoding: "utf8",
        maxBuffer: 16 * 1024,
        shell: false,
        signal,
        timeout: timeoutMs,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const timedOut =
          error !== null &&
          !signal.aborted &&
          "killed" in error &&
          error.killed === true &&
          (error.signal === "SIGTERM" || error.code === null);
        resolve({
          exitCode:
            error !== null && typeof error.code === "number"
              ? error.code
              : error === null
                ? 0
                : null,
          stdout,
          stderr,
          timedOut,
        });
      },
    );
  });

export class LanguageProvider {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private generation = 0;
  private failureIndex = 0;
  private lastError: ProviderError | null = null;
  private lastEmittedGlyph: LanguageObservation["glyph"] | null = "hidden";
  private readonly controllers = new Map<number, AbortController>();

  constructor(
    private readonly platform: PlatformName,
    private readonly runner: ProcessRunner,
    private readonly onState: (observation: LanguageObservation) => void,
    private readonly onError: (reason: ProviderError) => void,
    private readonly windowsScriptPath: string,
    private readonly onHeartbeat?: (observedAtMs: number) => void,
    private readonly macScriptPath = "resources/mac-input-language.jxa",
    private readonly streamRunner?: StreamRunner,
  ) {}

  async start(): Promise<void> {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    const generation = ++this.generation;
    if (this.streamRunner !== undefined) {
      this.startStream(generation);
      return;
    }
    await this.runAndSchedule(generation);
  }

  async poll(): Promise<void> {
    await this.runOnce(this.generation);
  }

  reset(): void {
    this.stop();
    this.failureIndex = 0;
    this.lastError = null;
    this.lastEmittedGlyph = null;
  }

  stop(): void {
    this.stopped = true;
    this.generation += 1;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.watchdogTimer !== null) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    for (const controller of this.controllers.values()) {
      controller.abort();
    }
    this.controllers.clear();
  }

  private startStream(generation: number): void {
    if (
      this.stopped ||
      generation !== this.generation ||
      this.streamRunner === undefined ||
      this.controllers.has(generation)
    ) {
      return;
    }
    const controller = new AbortController();
    this.controllers.set(generation, controller);
    const invocation = this.buildInvocation(true);
    let settled = false;
    const armWatchdog = (timeoutMs: number) => {
      if (this.watchdogTimer !== null) {
        clearTimeout(this.watchdogTimer);
      }
      this.watchdogTimer = setTimeout(() => {
        this.watchdogTimer = null;
        if (settled || this.stopped || generation !== this.generation) {
          return;
        }
        settled = true;
        this.controllers.delete(generation);
        controller.abort();
        this.failed("provider-timeout");
        this.scheduleStreamRestart(generation);
      }, timeoutMs);
    };
    armWatchdog(STREAM_STARTUP_WATCHDOG_MS);

    this.streamRunner(invocation.command, invocation.args, controller.signal, {
      onLine: (line) => {
        if (settled || this.stopped || generation !== this.generation) {
          return;
        }
        armWatchdog(STREAM_WATCHDOG_MS);
        if (this.platform === "win32") {
          const parsed = parseWindowsStreamLine(line);
          if (parsed === null) {
            this.failed("provider-output");
            return;
          }
          this.failureIndex = 0;
          this.lastError = null;
          const observedAtMs = performance.now();
          this.onHeartbeat?.(observedAtMs);
          if (parsed !== "transient" && parsed !== this.lastEmittedGlyph) {
            this.lastEmittedGlyph = parsed;
            this.onState({ glyph: parsed, observedAtMs });
          }
          return;
        }

        const glyph = this.classifyMacResult(line);
        if (glyph === null) {
          this.failed("provider-output");
          return;
        }
        this.failureIndex = 0;
        this.lastError = null;
        const observedAtMs = performance.now();
        this.onHeartbeat?.(observedAtMs);
        if (glyph !== this.lastEmittedGlyph) {
          this.lastEmittedGlyph = glyph;
          this.onState({ glyph, observedAtMs });
        }
      },
      onExit: () => {
        if (settled || this.stopped || generation !== this.generation) {
          return;
        }
        settled = true;
        if (this.watchdogTimer !== null) {
          clearTimeout(this.watchdogTimer);
          this.watchdogTimer = null;
        }
        this.controllers.delete(generation);
        this.failed("provider-exit");
        this.scheduleStreamRestart(generation);
      },
    });
  }

  private scheduleStreamRestart(generation: number): void {
    if (this.stopped || generation !== this.generation) {
      return;
    }
    const delay =
      BACKOFF_MS[Math.min(this.failureIndex - 1, BACKOFF_MS.length - 1)] ??
      30_000;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.startStream(generation);
    }, delay);
  }

  private buildInvocation(watch: boolean): Readonly<{
    command: string;
    args: readonly string[];
  }> {
    if (this.platform === "darwin") {
      return {
        command: "/usr/bin/osascript",
        args: watch
          ? ["-l", "JavaScript", this.macScriptPath, "-watch"]
          : ["-l", "JavaScript", this.macScriptPath],
      };
    }
    return {
      command: "powershell.exe",
      args: watch
        ? [
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            this.windowsScriptPath,
            "-Watch",
          ]
        : [
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            this.windowsScriptPath,
          ],
    };
  }

  private async runAndSchedule(generation: number): Promise<void> {
    const success = await this.runOnce(generation);
    if (this.stopped || generation !== this.generation) {
      return;
    }
    const delay = success
      ? POLL_INTERVAL_MS
      : (BACKOFF_MS[
          Math.min(this.failureIndex - 1, BACKOFF_MS.length - 1)
        ] ?? 30_000);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.runAndSchedule(generation);
    }, delay);
  }

  private async runOnce(generation: number): Promise<boolean> {
    if (this.controllers.has(generation)) {
      return false;
    }
    const controller = new AbortController();
    this.controllers.set(generation, controller);
    try {
      const invocation = this.buildInvocation(false);
      let result: ProcessResult;
      try {
        result = await this.runner(
          invocation.command,
          invocation.args,
          PROCESS_TIMEOUT_MS,
          controller.signal,
        );
      } catch {
        if (generation !== this.generation) {
          return false;
        }
        this.failed("provider-exit");
        return false;
      }
      if (generation !== this.generation) {
        return false;
      }
      if (result.timedOut) {
        this.failed("provider-timeout");
        return false;
      }
      if (result.exitCode !== 0) {
        this.failed("provider-exit");
        return false;
      }

      const glyph =
        this.platform === "darwin"
          ? this.classifyMacResult(result.stdout)
          : parseWindowsLayoutStrict(result.stdout);
      if (glyph === null) {
        this.failed("provider-output");
        return false;
      }

      this.failureIndex = 0;
      this.lastError = null;
      const observedAtMs = performance.now();
      this.onHeartbeat?.(observedAtMs);
      if (glyph !== this.lastEmittedGlyph) {
        this.lastEmittedGlyph = glyph;
        this.onState({ glyph, observedAtMs });
      }
      return true;
    } finally {
      if (this.controllers.get(generation) === controller) {
        this.controllers.delete(generation);
      }
    }
  }

  private classifyMacResult(stdout: string) {
    const identifier = parseMacLayout(stdout);
    return identifier === null ? null : classifyMacLayout(identifier);
  }

  private failed(reason: ProviderError): void {
    this.failureIndex = Math.min(this.failureIndex + 1, BACKOFF_MS.length);
    if (this.lastEmittedGlyph !== "hidden") {
      this.lastEmittedGlyph = "hidden";
      this.onState({ glyph: "hidden", observedAtMs: performance.now() });
    }
    if (reason !== this.lastError) {
      this.onError(reason);
      this.lastError = reason;
    }
  }
}
