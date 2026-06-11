import { afterEach, describe, expect, it } from "vitest";
import { resetRuntimeConfig, setPublicBaseUrl } from "../src/config/runtimeConfigStore";
import {
  buildPublicMediaUrl,
  resolveAbsoluteMediaUrl,
} from "../src/utils/mediaUrl";

describe("mediaUrl helpers", () => {
  afterEach(() => {
    delete process.env.PUBLIC_BASE_URL;
    resetRuntimeConfig();
  });

  it("builds absolute media URL when PUBLIC_BASE_URL is set", () => {
    process.env.PUBLIC_BASE_URL = "https://example.com";
    expect(buildPublicMediaUrl("clip.mp4")).toBe(
      "https://example.com/media/clip.mp4",
    );
  });

  it("resolves relative media paths to absolute URLs", () => {
    process.env.PUBLIC_BASE_URL = "https://example.com";
    expect(resolveAbsoluteMediaUrl("/media/photo.png")).toBe(
      "https://example.com/media/photo.png",
    );
  });

  it("keeps already absolute URLs unchanged", () => {
    expect(resolveAbsoluteMediaUrl("https://cdn.example.com/a.png")).toBe(
      "https://cdn.example.com/a.png",
    );
  });

  it("prefers admin-persisted public base URL over env", () => {
    process.env.PUBLIC_BASE_URL = "https://env.example.com";
    setPublicBaseUrl({ publicBaseUrl: "https://admin.example.com/" });
    expect(buildPublicMediaUrl("clip.mp4")).toBe(
      "https://admin.example.com/media/clip.mp4",
    );
  });
});
