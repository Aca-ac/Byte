import { describe, expect, it } from "vitest";
import {
  buildMiMoAuthHeaders,
  normalizeMiMoFps,
  normalizeMiMoMediaResolution,
} from "../src/providers/mimoHttpClient";

describe("mimoHttpClient helpers", () => {
  it("uses api-key auth header per official docs", () => {
    expect(buildMiMoAuthHeaders("secret-key")).toEqual({
      "content-type": "application/json",
      "api-key": "secret-key",
    });
  });

  it("normalizes legacy fps and media resolution values", () => {
    expect(normalizeMiMoFps(30)).toBe(2);
    expect(normalizeMiMoFps(5)).toBe(5);
    expect(normalizeMiMoMediaResolution("1080p")).toBe("default");
    expect(normalizeMiMoMediaResolution("max")).toBe("max");
  });
});
