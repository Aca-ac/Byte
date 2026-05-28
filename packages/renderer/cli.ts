import { readFileSync } from "node:fs";
import path from "node:path";
import { GeneratedTimelineSchema } from "@bod/shared";
import { renderTimeline } from "./src/render";

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    console.error("Usage: tsx cli.ts <timeline.json> <output.mp4>");
    process.exit(1);
  }

  const timeline = GeneratedTimelineSchema.parse(
    JSON.parse(readFileSync(args[0], "utf-8")),
  );

  const outputPath = path.resolve(args[1]);

  console.log(`Rendering "${timeline.title}" to ${outputPath}...`);

  const result = await renderTimeline({
    timeline,
    outputPath,
    onProgress: (p) => console.log(`Progress: ${p}%`),
  });

  console.log(`Done: ${result.outputPath} (${result.durationSeconds}s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
