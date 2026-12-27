import { describe, it, expect } from "vitest";

describe("client sanity", () => {
  it("environment works", () => {
    expect(typeof window === "undefined" || typeof window === "object").toBe(true);
  });
});
