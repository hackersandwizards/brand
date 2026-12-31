---
kind: work
status: open
priority: 3
order: 1790
area: software-engineering
owner: Ada
evidence: "Checked 12.11.: no recurrence recorded since 10.11.; two mitigations landed (hooks take the gate's stretched limit, now supplied by @hackersandwizards/scaffolding/test-timeout; v2.23.0's list-filter tests wait for what they assert), but neither 5 s hook timeout is explained. Internal."
---

# Explain the 5 s timeout of a browser hook in brand's tests

Brief a brand session to reproduce the 5 s hook timeout, then fix its cause or set the time a measurement shows.

Every browser test file launches its browser in a `beforeAll` with bun's default 5 s timeout. Launches measured at about half that under heavy load, so time alone does not yet explain the two timeouts. When a hook or a test runs past its timeout, bun kills every process the file has spawned, the shared browser included (bun 1.4.4, `kill_dangling_processes_on_timeout` in `src/runtime/test_runner/Execution.rs`; "killed 1 dangling process" in five runs of 10.11.). One slow step then shows up as several "Target closed" failures in the tests after it, so read the first failure of a run, never the last.

The browser connection that closed during the fallback-face tests in `test/markers.test.ts` is fixed in 9c38745: bun's `expect(promise).rejects` waits in a nested event loop, and there the DevTools socket broke ("Invalid WebSocket frame: RSV2 and RSV3 must be clear"). Over ws the unchanged file failed in 6 of 8 whole-file runs; with its five `.rejects` replaced, 0 of 4, and three gates and a timing run after the fix passed too. Not yet explained: why the nested wait breaks the frame stream. Eighty `.rejects` rounds over ws in a small test held the connection, and a `-t` subset with `.rejects` in place passed, so the break also needs something the whole file builds up before it. The lint rule in `eslint.config.js` now stops `.rejects` and `.resolves` in tests.

A second unexplained timeout, moved here from Company OS on 19.12.2026: on 23.11.2026 the integration test "a scrolling table starts where the text does…" in `test/integration/behaviour-tables.test.ts` failed once with "Test timed out in 5000ms" during a pin raise; the load was not recorded. Measured on 24.11. at a 1-minute load of 6.7 to 11.7 on 16 cores: 1,295 ms median over ten runs, 947 ms of it the wait for network quiet; with the page's CPU throttled it passes up to 32 times slower and times out from 64 times slower. The eight table tests now carry the 30 s limit of the other browser tests (f38efe4), so a recurrence shows as a slow gate or a 30 s timeout. Watch the full gate for it and read the load beside it.

A third one, not yet explained: on 31.12.2026 at a 1-minute load between 60 and 98, "Back from a search submitted before the source page's load failed does not loop" in `test/catalog/list-filter.test.ts` failed once with "Execution context was destroyed, most likely because of a navigation", on a commit that only deleted an item file.
