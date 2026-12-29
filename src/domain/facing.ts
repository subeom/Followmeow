// SPDX-FileCopyrightText: 2026 subeomlee
// SPDX-License-Identifier: GPL-2.0-only
//
// Pure facing state is independently reexpressed from Deskflow v2.0.32,
// commit 6755739860769c57861d2ac964dff03d340056d4.

export const FACING_TURN_MS = 280;
export const FACING_DEAD_ZONE = 0.25;

export type FacingState = Readonly<{
  facesRight: boolean;
  targetFacesRight: boolean;
  turning: boolean;
}>;

export type FacingFrame = Readonly<{
  facesRight: boolean;
  turning: boolean;
  horizontalScale: number;
  progress: number;
}>;

export type FacingStep = Readonly<{
  state: FacingState;
  frame: FacingFrame;
}>;

export function initialFacingState(facesRight = true): FacingState {
  return {
    facesRight,
    targetFacesRight: facesRight,
    turning: false,
  };
}

export function facingDirection(
  previousFacesRight: boolean,
  motionX: number,
): boolean {
  if (!Number.isFinite(motionX) || Math.abs(motionX) <= FACING_DEAD_ZONE) {
    return previousFacesRight;
  }
  return motionX > 0;
}

export function advanceFacing(
  state: FacingState,
  requestedFacesRight: boolean,
  elapsedMs: number,
  reducedMotion: boolean,
): FacingStep {
  const targetFacesRight =
    state.turning
      ? state.targetFacesRight
      : requestedFacesRight;
  if (reducedMotion || state.facesRight === targetFacesRight) {
    const completed: FacingState = {
      facesRight: targetFacesRight,
      targetFacesRight,
      turning: false,
    };
    return {
      state: completed,
      frame: {
        facesRight: targetFacesRight,
        turning: false,
        horizontalScale: 1,
        progress: 1,
      },
    };
  }

  const progress = clampFinite(elapsedMs / FACING_TURN_MS, 0, 1);
  const frame: FacingFrame = {
    facesRight:
      progress >= 0.5 ? targetFacesRight : state.facesRight,
    turning: progress < 1,
    horizontalScale:
      1 - 0.2 * Math.sin(progress * Math.PI),
    progress,
  };
  return {
    state: frame.turning
      ? {
          facesRight: state.facesRight,
          targetFacesRight,
          turning: true,
        }
      : {
          facesRight: targetFacesRight,
          targetFacesRight,
          turning: false,
        },
    frame,
  };
}

function clampFinite(
  value: number,
  minimum: number,
  maximum: number,
): number {
  if (!Number.isFinite(value)) {
    return minimum;
  }
  return Math.min(maximum, Math.max(minimum, value));
}
