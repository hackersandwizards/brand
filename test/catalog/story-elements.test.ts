import { defined } from "@hackersandwizards/scaffolding/defined";
import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { exceptionFindings } from "../../scan/element-exceptions";
import { elementPage, measurePage } from "../../scan/element-page";
import { ELEMENTS } from "../../scan/element-rules";
import { pool } from "../../scan/browser-workers";
import { BASE, page } from "./site";
import { browser, storyPages } from "./stories-fixtures";

test("the catalog includes expert component stories", () => {
  const expert = storyPages().filter(expertStory);
  expect(expert.length).toBeGreaterThan(0);
});

test(
  "every story passes brand-elements, every element story shows its element",
  async () => {
    const pages = storyPages();
    // Twelve tabs at a time, since each page waits for the network to go quiet, about a second.
    const results = await pool(pages, 12, (p) => measurePage(browser, elementPage(p)));
    // An expert component may hold no shared element, such as the header's frame.
    const emptyStories = pages.filter(
      (_, i) => !defined(results[i], "story measurement").seen.length,
    );
    expect(emptyStories.filter((p) => !expertStory(p))).toEqual([]);
    expect(results.flatMap((r) => r.findings)).toEqual([]);
    expect(results.flatMap((r) => r.unstyled)).toEqual([]);
    expect(exceptionFindings({ pages }, results)).toEqual([]);
    const seen = new Set(results.flatMap((r) => r.seen));
    expect(Object.keys(ELEMENTS).filter((e) => !seen.has(e))).toEqual([]);
  },
  limit(300_000),
);

const expertStory = (url: string) =>
  page(`${decodeURIComponent(new URL(url).pathname).slice(BASE.length)}index.html`).includes(
    "data-story-of=",
  );
