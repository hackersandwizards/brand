import { afterAll, beforeAll } from "vitest";
import { join } from "node:path";
import type { Browser } from "puppeteer-core";
import { launch } from "../../scan/browser";
import { catalogPages } from "../../scan/site";
import { BASE, DIST, serveSite } from "./site";

export let browser: Browser;
let server: ReturnType<typeof serveSite>;
beforeAll(async () => {
  server = serveSite();
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});
export const storyPages = () =>
  catalogPages({ dir: join(DIST, "catalog"), at: `${server.url}${BASE.slice(1)}catalog` });
