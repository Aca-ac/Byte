import { readFile } from "node:fs/promises";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KnowledgeCaseSchema, type KnowledgeCase } from "@bod/shared";

const defaultKnowledgeDir = fileURLToPath(
  new URL("../../../../packages/shared/knowledge/cases", import.meta.url),
);

function knowledgeDir(): string {
  return process.env.KNOWLEDGE_CASE_DIR ?? defaultKnowledgeDir;
}

export async function loadKnowledgeCases(): Promise<KnowledgeCase[]> {
  const dir = knowledgeDir();
  const files = readdirSync(dir)
    .filter((file) => file.endsWith(".json") && !file.startsWith("_"))
    .sort();

  const cases: KnowledgeCase[] = [];
  for (const file of files) {
    const raw = await readFile(join(dir, file), "utf8");
    cases.push(KnowledgeCaseSchema.parse(JSON.parse(raw)));
  }
  return cases;
}
