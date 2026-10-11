const protectedKey =
  /(^id$|Ids?$|^constraints$|^tags$|^type$|^phase$|^route$|^status$|^templateId$|^value$)/;

export function compactContext<Value>(input: Value, maxChars = 32_000): Value {
  if (!Number.isInteger(maxChars) || maxChars < 1)
    throw new Error("Invalid context budget");
  const visit = (
    value: unknown,
    limit: number,
    protectedField = false,
  ): unknown => {
    if (typeof value === "string") {
      if (protectedField || value.length <= limit) return value;
      if (limit < 20) return "…";
      const portion = Math.floor((limit - 12) / 3);
      const center = Math.floor(value.length / 2);
      return `${value.slice(0, portion)}\n[…]\n${value.slice(center - Math.floor(portion / 2), center + Math.ceil(portion / 2))}\n[…]\n${value.slice(-portion)}`;
    }
    if (Array.isArray(value))
      return value.map((entry) => visit(entry, limit, protectedField));
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          visit(entry, limit, protectedField || protectedKey.test(key)),
        ]),
      );
    return value;
  };
  if (JSON.stringify(input).length <= maxChars) return input;
  let limit = maxChars;
  while (limit >= 1) {
    const candidate = visit(input, limit) as Value;
    if (JSON.stringify(candidate).length <= maxChars) return candidate;
    limit = Math.floor(limit / 2);
  }
  throw new Error("Protected context exceeds budget");
}
