import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CommandMenu } from "./command-menu";

describe("global workspace jump menu", () => {
  it("exposes one discoverable desktop trigger and one labeled mobile trigger", () => {
    const html = renderToStaticMarkup(<CommandMenu />);
    expect(html).toContain("Jump to…");
    expect(html).toContain("⌘ K");
    expect(html).toContain('aria-label="Jump to a workspace"');
    expect(html).toContain('aria-haspopup="dialog"');
  });
});
