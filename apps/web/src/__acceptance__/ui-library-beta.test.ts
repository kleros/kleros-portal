import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const LIBRARY = "@kleros/ui-components-library";

describe("ui-components-library 3.11.0-beta.1", () => {
  it("A1: package.json pins the library to exactly 3.11.0-beta.1", () => {
    const pkg = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../package.json"), "utf8"));
    expect(pkg.dependencies?.[LIBRARY]).toBe("3.11.0-beta.1");
  });

  it("A2: Skeleton imported from the kit entry is a function component", async () => {
    const kit = await import("@kleros/ui-components-library/kit");
    expect(typeof kit.Skeleton).toBe("function");
  });
});
