import { afterEach, describe, expect, it, vi } from "vitest";

import { focusAfterDialogCloses } from "../focus";

describe("focusAfterDialogCloses", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("focuses the target on the next frame, not before", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    const heading = document.createElement("h2");
    heading.tabIndex = -1;
    document.body.append(heading);

    focusAfterDialogCloses(() => heading);
    expect(document.activeElement).not.toBe(heading);

    frames.forEach((frame) => frame(0));
    expect(document.activeElement).toBe(heading);
  });

  it("does nothing when the target is gone by then", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));

    focusAfterDialogCloses(() => null);

    expect(() => frames.forEach((frame) => frame(0))).not.toThrow();
  });
});
