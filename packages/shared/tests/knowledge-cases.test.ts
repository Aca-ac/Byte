import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { KnowledgeCaseSchema } from "../src/index";

const knowledgeDir = fileURLToPath(new URL("../knowledge/cases", import.meta.url));

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

describe("human-curated knowledge cases", () => {
  it("ships a machine template and at least 30 valid case files", () => {
    const template = readJson(join(knowledgeDir, "_template.json"));
    expect(() => KnowledgeCaseSchema.parse(template)).not.toThrow();

    const files = readdirSync(knowledgeDir)
      .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
      .sort();

    expect(files.length).toBeGreaterThanOrEqual(30);

    const cases = files.map((file) =>
      KnowledgeCaseSchema.parse(readJson(join(knowledgeDir, file))),
    );
    const ids = new Set(cases.map((item) => item.id));
    expect(ids.size).toBe(cases.length);

    const byCategory = (category: string) =>
      cases.filter((item) => item.category === category).length;

    expect(byCategory("local-life")).toBeGreaterThanOrEqual(8);
    expect(byCategory("knowledge")).toBeGreaterThanOrEqual(8);
    expect(byCategory("product")).toBeGreaterThanOrEqual(8);
    expect(byCategory("emotional")).toBeGreaterThanOrEqual(4);
  });

  it("does not store media files in the knowledge directory", () => {
    const forbidden = /\.(mp4|mov|webm|avi|m4v|jpg|jpeg|png|webp|gif)$/i;
    const files = readdirSync(knowledgeDir);

    for (const file of files) {
      const path = join(knowledgeDir, file);
      if (statSync(path).isFile()) {
        expect(file).not.toMatch(forbidden);
      }
    }
  });
});
