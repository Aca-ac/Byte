import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { z } from "zod";

const secret =
  process.env.MEDIA_SIGNING_SECRET ?? randomBytes(32).toString("hex");
const ownerSchema = z.object({ ownerId: z.string().min(1) });
const grantSchema = ownerSchema.extend({
  filename: z.string(),
  expires: z.number(),
});

export async function registerMediaOwner(
  filepath: string,
  ownerId: string,
): Promise<void> {
  await writeFile(
    `${filepath}.owner.json`,
    JSON.stringify(ownerSchema.parse({ ownerId })),
    { flag: "wx" },
  );
}

export function mediaCapability(url: string, ownerId: string): string {
  if (ownerId === "demo") return url;
  const filename = basename(new URL(url, "http://local").pathname);
  const payload = Buffer.from(
    JSON.stringify({
      filename,
      ownerId,
      expires: Date.now() + 7 * 24 * 60 * 60_000,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${url}${url.includes("?") ? "&" : "?"}access=${payload}.${signature}`;
}

export async function canAccessMedia(
  filepath: string,
  ownerId: string,
  access?: unknown,
): Promise<boolean> {
  let storedOwner = "demo";
  try {
    storedOwner = ownerSchema.parse(
      JSON.parse(await readFile(`${filepath}.owner.json`, "utf8")),
    ).ownerId;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  if (ownerId === storedOwner) return true;
  if (typeof access !== "string" || access.length > 2048) return false;
  try {
    const [payload, signature, extra] = access.split(".");
    if (!payload || !signature || extra) return false;
    const expected = createHmac("sha256", secret).update(payload).digest();
    const provided = Buffer.from(signature, "base64url");
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)
    )
      return false;
    const grant = grantSchema.parse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    return (
      grant.filename === basename(filepath) &&
      grant.ownerId === storedOwner &&
      grant.expires > Date.now()
    );
  } catch {
    return false;
  }
}
