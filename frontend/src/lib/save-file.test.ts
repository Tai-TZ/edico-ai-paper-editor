import { expect, it } from "vitest";

import { fileSlug } from "./save-file";

it("a title becomes plain letters, digits and hyphens", () => {
  expect(fileSlug("  Độ ẩm đất: 5 cảm biến?! ")).toBe("do-am-dat-5-cam-bien");
  expect(fileSlug("研究")).toBe("");
});

it("a long title is cut between two words", () => {
  const title = "Cheap soil moisture sensors last two rainy seasons in rice fields";
  expect(fileSlug(title)).toBe("cheap-soil-moisture-sensors-last-two-rainy-seasons-in-rice");
  expect(fileSlug("a".repeat(90))).toBe("a".repeat(60));
  expect(fileSlug(`${"a".repeat(60)} b`)).toBe("a".repeat(60));
});
