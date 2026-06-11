import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownText } from "../src/components/MarkdownText";

describe("MarkdownText", () => {
  it("renders headings, bold text, and lists without exposing markdown tokens as plain text", () => {
    render(
      <MarkdownText
        text={[
          "### 一、开场与地点",
          "这是 **SKYLINE 湖边餐车** 的解析摘要。",
          "- 湖面水纹",
          "- 三明治特写",
        ].join("\n")}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "一、开场与地点" }),
    ).toBeInTheDocument();
    expect(screen.getByText("SKYLINE 湖边餐车").tagName).toBe("STRONG");
    expect(screen.getByRole("list")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("###");
    expect(document.body).not.toHaveTextContent("**");
  });
});
