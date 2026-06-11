import { describe, expect, it } from "vitest";
import { unwrapModelPayload } from "../src/providers/mimoJsonUtils";

describe("unwrapModelPayload", () => {
  it("unwraps nested videoUnderstanding envelope", () => {
    expect(
      unwrapModelPayload({
        videoUnderstanding: { overallSummary: "Street food montage." },
      }),
    ).toEqual({ overallSummary: "Street food montage." });
  });

  it("maps plain narrative content field to summary fields", () => {
    expect(
      unwrapModelPayload({
        content: "The video opens with a busy night market scene.",
      }),
    ).toEqual({
      overallSummary: "The video opens with a busy night market scene.",
      summary: "The video opens with a busy night market scene.",
      description: "The video opens with a busy night market scene.",
    });
  });

  it("parses JSON strings", () => {
    expect(
      unwrapModelPayload('{"overallSummary":"Parsed from string."}'),
    ).toEqual({ overallSummary: "Parsed from string." });
  });
});
