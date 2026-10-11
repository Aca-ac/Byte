import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import {
  canAccessMedia,
  mediaCapability,
  registerMediaOwner,
} from "../src/services/mediaAccess";

describe("owned media and browser capabilities", () => {
  it("denies cross-owner and anonymous access while permitting a signed browser URL", async () => {
    const directory = await mkdtemp(join(tmpdir(), "bod-media-owner-"));
    const file = join(directory, "video.mp4");
    try {
      await writeFile(file, "test");
      await registerMediaOwner(file, "alice");
      expect(await canAccessMedia(file, "alice")).toBe(true);
      expect(await canAccessMedia(file, "bob")).toBe(false);
      expect(await canAccessMedia(file, "demo")).toBe(false);
      const url = new URL(
        mediaCapability("http://local/media/video.mp4", "alice"),
      );
      const token = url.searchParams.get("access");
      expect(await canAccessMedia(file, "demo", token)).toBe(true);
      expect(await canAccessMedia(file, "demo", `${token}broken`)).toBe(false);
      expect(
        await canAccessMedia(join(directory, "other.mp4"), "bob", token),
      ).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
