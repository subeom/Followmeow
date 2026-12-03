// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only

import {
  classifyClipboardPayload,
  hasConcealedFormat,
  type ClipboardComedyEvent,
} from "../domain/clipboard-comedy";

export type ClipboardImageProbe = Readonly<{
  areaPx: number;
  digest: string;
}>;

export interface ClipboardReader {
  availableFormats(): readonly string[];
  isConcealed?(): boolean;
  readText(): string;
  probeImage?(): ClipboardImageProbe | null;
  readImageSize?(): Readonly<{ width: number; height: number }>;
}

const POLL_INTERVAL_MS = 450;

export class ClipboardObserver {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastDigest: string | null = null;
  private baselineCaptured = false;

  constructor(
    private readonly reader: ClipboardReader,
    private readonly now: () => number,
    private readonly onEvent: (event: ClipboardComedyEvent) => void,
    private readonly onClear?: (observedAtMs: number) => void,
  ) {}

  start(): void {
    if (this.timer !== null) {
      return;
    }
    this.baselineCaptured = false;
    this.sample();
    this.timer = setInterval(() => this.sample(), POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.baselineCaptured = false;
    this.lastDigest = null;
  }

  private sample(): void {
    let formats: readonly string[];
    try {
      formats = this.reader.availableFormats();
    } catch {
      return;
    }

    let concealed = hasConcealedFormat(formats);
    if (!concealed && this.reader.isConcealed !== undefined) {
      try {
        concealed = this.reader.isConcealed();
      } catch {
        concealed = false;
      }
    }

    const normalizedFormats = [...formats].map((item) => item.toLowerCase()).sort();
    const formatKey = normalizedFormats.join(",");
    if (normalizedFormats.length === 0 && !concealed) {
      const wasActive = this.baselineCaptured && this.lastDigest !== "empty";
      this.lastDigest = "empty";
      this.baselineCaptured = true;
      if (wasActive) {
        this.onClear?.(this.now());
      }
      return;
    }

    if (concealed) {
      const digest = `concealed:${formatKey}`;
      if (!this.baselineCaptured) {
        this.lastDigest = digest;
        this.baselineCaptured = true;
        return;
      }
      if (digest === this.lastDigest) {
        return;
      }
      this.lastDigest = digest;
      this.onEvent({
        prop: "secret",
        weightTier: "light",
        observedAtMs: this.now(),
      });
      return;
    }

    const hasImage = normalizedFormats.some((item) => item.startsWith("image/"));
    const hasPlainText = normalizedFormats.includes("text/plain");

    let text: string | null = null;
    if (hasPlainText) {
      try {
        text = this.reader.readText();
      } catch {
        text = null;
      }
    }

    let imageAreaPx = 0;
    let imageDigest: string | null = null;
    if (hasImage && (text === null || text.trim().length === 0)) {
      text = null;
      try {
        if (this.reader.probeImage !== undefined) {
          const probed = this.reader.probeImage();
          if (probed !== null) {
            imageAreaPx = Math.max(0, probed.areaPx);
            imageDigest = probed.digest;
          }
        } else if (this.reader.readImageSize !== undefined) {
          const size = this.reader.readImageSize();
          imageAreaPx = Math.max(0, size.width) * Math.max(0, size.height);
          imageDigest = String(imageAreaPx);
        }
      } catch {
        imageAreaPx = 0;
        imageDigest = null;
      }
    }

    const digest =
      text === null
        ? `img:${formatKey}:${imageDigest ?? "0"}:${imageAreaPx}`
        : computeNonReversibleDigest(formatKey, text);
    const isInitialBaseline = !this.baselineCaptured;
    if (!isInitialBaseline && digest === this.lastDigest) {
      return;
    }
    const hadPreviousNonEmpty =
      this.baselineCaptured &&
      this.lastDigest !== null &&
      this.lastDigest !== "empty";
    this.lastDigest = digest;
    this.baselineCaptured = true;

    const classification = classifyClipboardPayload({
      formats,
      concealed: false,
      imageAreaPx,
      text,
    });
    if (
      classification === null ||
      classification.prop === "none" ||
      classification.weightTier === "none"
    ) {
      if (hadPreviousNonEmpty) {
        this.onClear?.(this.now());
      }
      return;
    }

    if (
      isInitialBaseline &&
      classification.weightTier !== "medium" &&
      classification.weightTier !== "heavy"
    ) {
      return;
    }

    this.onEvent({
      prop: classification.prop,
      weightTier: classification.weightTier,
      observedAtMs: this.now(),
      ...(isInitialBaseline ? { initialSync: true } : {}),
    });
  }
}

function computeNonReversibleDigest(
  formatKey: string,
  text: string,
): string {
  const len = text.length;
  const stride = Math.max(1, Math.floor(len / 512));
  let hash = 0x811c9dc5;
  for (let index = 0; index < len; index += stride) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  if (len > 0) {
    hash ^= text.charCodeAt(len - 1);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `txt:${formatKey}:${len}:${hash.toString(16)}`;
}
