import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { measureLightPage, measurePage } from "../../scan/element-page";
import { browser, only, page, targetFile } from "./elements-fixtures";

// A light-only page (brand-elements.json "lightOnly") may leave the night tokens out: the night
// rules never draw there. A day token still counts.
test(
  "a light-only page needs no night token, a day token still counts",
  async () => {
    const noNight = page(":root { --color-night-muted: initial }");
    const strict = await measurePage(browser, targetFile("light-strict.html", noNight));
    expect(strict.findings.some((f) => f.prop === "--color-night-muted")).toBe(true);
    const light = await measureLightPage(browser, targetFile("light-only.html", noNight));
    expect(light.findings.filter((f) => f.got === "undefined")).toEqual([]);
    const noDay = page(":root { --color-teal-dark: initial }");
    const day = await measureLightPage(browser, targetFile("light-day.html", noDay));
    expect(day.findings.some((f) => f.prop === "--color-teal-dark")).toBe(true);
  },
  limit(60_000),
);

test(
  "a brand token the surface never defines is red",
  async () => {
    const r = await measurePage(
      browser,
      targetFile("token.html", page(":root { --type-small-family: initial }")),
    );
    expect(r.findings.some((f) => f.prop === "--type-small-family")).toBe(true);
  },
  limit(60_000),
);

test(
  "a light-only scan recognizes a brand class defined by supplemental CSS",
  async () => {
    const target = targetFile(
      "light-supplemental-css.html",
      only('<button class="btn-secondary">Pick</button>'),
    );
    const bare = await measureLightPage(browser, target);
    expect(bare.unstyled).toEqual([
      { page: target.name, cls: "btn-secondary", label: 'button "Pick"' },
    ]);
    const styled = await measureLightPage(browser, target, ".btn-secondary { display: block }");
    expect(styled.unstyled).toEqual([]);
  },
  limit(60_000),
);
