import { describe, it, expect } from "vitest";
import { apiErrorSchema } from "../src/index.js";

describe("shared schemas", () => {
  it("validates apiErrorSchema", () => {
    const parsed = apiErrorSchema.parse({
      error: { code: "BAD_REQUEST", message: "Invalid input" },
    });
    expect(parsed.error.code).toBe("BAD_REQUEST");
  });
});
