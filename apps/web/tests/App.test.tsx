import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";

describe("ByteDanceOneDragon H5 workflow", () => {
  it("renders the end-to-end structure transfer workspace", async () => {
    render(<App />);

    expect(
      screen.getByRole("heading", { name: /爆款结构迁移引擎/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /样例结构/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /素材缺口/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /时间线草案/ }),
    ).toBeInTheDocument();
  });

  it("updates the selected template and generation strategy", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: /^知识科普 \/ 职场技能/ }),
    );
    await user.click(screen.getByRole("button", { name: /高节奏版/ }));

    expect(screen.getByText(/知识盲盒开场/)).toBeInTheDocument();
    expect(screen.getByText(/高节奏版/)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
