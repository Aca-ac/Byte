import { summarizeKnowledgeCaseForPrompt, type PromptTemplateVersion } from "@bod/shared";
import { resolveActivePromptTemplate } from "../config/promptOverrideStore";

function renderTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) =>
    variables[key] ?? match,
  );
}

export async function resolveRuntimePrompt(options: {
  provider: "mimo" | "deepseek";
  step: string;
  fallbackSystemPrompt: string;
  fallbackUserPrompt: string;
  input: unknown;
}): Promise<{ systemPrompt: string; userPrompt: string; version?: PromptTemplateVersion }> {
  const version = await resolveActivePromptTemplate({
    provider: options.provider,
    step: options.step,
  });
  if (!version) {
    return {
      systemPrompt: options.fallbackSystemPrompt,
      userPrompt: options.fallbackUserPrompt,
    };
  }

  const inputObject = options.input as {
    knowledgeMatches?: Array<{ case: unknown; reason: string }>;
  };
  const knowledgeCases =
    inputObject.knowledgeMatches && inputObject.knowledgeMatches.length > 0
      ? inputObject.knowledgeMatches
          .slice(0, 3)
          .map((match) =>
            [
              summarizeKnowledgeCaseForPrompt(match.case),
              `Match reason: ${match.reason}`,
            ].join("\n"),
          )
          .join("\n\n---\n\n")
      : "No curated knowledge cases matched.";

  return {
    systemPrompt: version.systemPrompt,
    userPrompt: renderTemplate(version.userPromptTemplate, {
      inputJson: JSON.stringify(options.input, null, 2),
      knowledgeCases,
    }),
    version,
  };
}
