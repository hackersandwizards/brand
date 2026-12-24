import { limit } from "@hackersandwizards/scaffolding/test-timeout";
import { expect, test } from "vitest";
import { failing, measureMarkers } from "../../scan/markers";
import { browser, file, fractional, show } from "./markers-fixtures";

const FRACTIONAL = file("fractional.html", fractional(""));

test.each([2, 4])(
  "marker.css sits within 0.25 px at every 1/64 px offset at %dx",
  async (scale) => {
    const rs = await measureMarkers(browser, FRACTIONAL, { scale });
    expect(rs.filter((r) => r.kind === "element").length).toBe(64);
    expect(rs.filter((r) => r.kind === "before").length).toBe(64);
    expect(show(rs.filter(failing))).toEqual([]);
  },
  limit(60_000),
);
