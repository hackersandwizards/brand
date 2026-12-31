// The player's sample: one narrated deck, its controls the elements a surface composes.

const lucide = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
/** Lucide's paths for the controls, inline as a surface writes them. */
export const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.6v14.8a1 1 0 0 0 1.5.86l12.3-7.4a1 1 0 0 0 0-1.72L7.5 3.74A1 1 0 0 0 6 4.6"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="3" width="5" height="18" rx="1"/><rect x="14" y="3" width="5" height="18" rx="1"/></svg>`,
  back: lucide(
    `<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.2">10</text>`,
  ),
  forward: lucide(
    `<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.2">10</text>`,
  ),
  previous: lucide(`<path d="m15 18-6-6 6-6"/>`),
  next: lucide(`<path d="m9 18 6-6-6-6"/>`),
  captions: lucide(
    `<rect width="18" height="14" x="3" y="5" rx="2" ry="2"/><path d="M7 15h4m4 0h2M7 11h2m4 0h4"/>`,
  ),
  mute: lucide(
    `<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>`,
  ),
  unmute: lucide(
    `<path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z"/><path d="m16.5 14.5 5-5"/><path d="m16.5 9.5 5 5"/>`,
  ),
  link: lucide(
    `<path d="m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13"/><path d="m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11"/><path d="m9 15 6-6"/>`,
  ),
  again: lucide(
    `<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>`,
  ),
  full: lucide(
    `<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>`,
  ),
};
const DECK = [
  {
    chapter: "Electricity",
    length: "25 s",
    from: 0,
    to: 36,
    slides: [
      ["We've been here before", "0:00"],
      ["New motor, old mill", "0:03"],
    ],
  },
  {
    chapter: "The factory",
    length: "21 s",
    from: 36,
    to: 65.4,
    slides: [
      ["The model is the motor", "0:25"],
      ["The dark factory", "0:34"],
    ],
  },
  {
    chapter: "The railway",
    length: "24 s",
    from: 65.4,
    to: 100,
    slides: [
      ["1825: laughed at", "0:46"],
      ["The lines stay", "1:00"],
    ],
  },
];
const LINES = [
  "Software has a new motor. We have been here before.",
  "When factories got electricity, most of them did the obvious thing. Steam engine out, one big electric motor in.",
  "Shafts, belts and floors stayed as they were. So did productivity.",
  "The jump came decades later, when every machine got its own motor and the floor was laid out around the flow of material.",
  "The model is the motor. The factory is what we are building now.",
  "Bolt an agent into the old process, and you get the old process.",
  "The direction has a name: the dark factory, a factory where the lights can stay off.",
  "For software, it is still open what that looks like, and where people stand in it.",
  "In 1825, a London review called trains at twice a coach's speed absurd.",
  "Five years later, Liverpool to Manchester ran more than twice as fast, at half the price.",
  "Then came the crash. Railway shares lost 64 percent. The network tripled.",
  "The investors lost. The lines stayed.",
];
const SPOKEN = 8;
/** What a search for "motor" leaves of the lines, each with its time. */
const HITS = [
  [0, "0:00"],
  [1, "0:03"],
  [3, "0:15"],
  [4, "0:25"],
] as const;
const picture = `<svg data-theme="light" viewBox="0 0 1440 810" role="img" aria-label="1825: laughed at. 1830: more than twice as fast."><g id="pl-slide"><rect width="1440" height="810" style="fill: var(--color-white)"/><g style="font-family: var(--font-mono); font-weight: 700; text-anchor: middle"><text x="720" y="250" style="fill: var(--color-teal-dark); font-size: 26px; font-weight: 500; letter-spacing: 0.06em">THE RAILWAY</text><text x="720" y="370" style="fill: var(--color-ink); font-size: 76px; letter-spacing: -0.03em">1825: laughed at.</text><text x="720" y="460" style="fill: var(--color-teal); font-size: 76px; letter-spacing: -0.03em">1830: more than twice as fast.</text></g><text x="720" y="570" style="fill: var(--color-muted); font: 400 32px var(--font-sans); text-anchor: middle">Stagecoach: four hours. Train: one hour 45 minutes.</text></g></svg>`;
const tip = (id: string, text: string) =>
  `<span id="pl-${id}" role="tooltip" popover="manual" class="hw-tooltip">${text}</span>`;
/** The jumps carry their seconds in the icon. */
const NUMBERED = new Set<string>(["back", "forward"]);
const control = (id: keyof typeof ICONS, tooltip: string, off = false) =>
  `<button type="button" class="hw-icon-button" data-variant="quiet"${NUMBERED.has(id) ? " data-number" : ""} aria-label="${tooltip.replace(/ \(.*/, "")}" aria-describedby="pl-${id}"${off ? " disabled" : ""}>${ICONS[id]}</button>${tip(id, tooltip)}`;
const word = (name: string, on: boolean, before = "") =>
  `<button type="button" class="hw-icon-button" data-variant="quiet" data-text aria-pressed="${on}">${before}${name}</button>`;
const step = (id: "previous" | "next", key: string, off = false) =>
  `<button type="button" aria-label="${id === "next" ? "Next" : "Previous"} slide" aria-describedby="pl-${id}"${off ? " disabled" : ""}>${ICONS[id]}</button>${tip(id, `${id === "next" ? "Next" : "Previous"} slide (${key})`)}`;
const speeds = ["0.75×", "1×", "1.25×", "1.5×", "2×"];
const contents = (now: number) =>
  `<nav class="hw-nav" aria-label="Contents">${DECK.map(
    ({ chapter, length, slides }, part) =>
      `<p class="hw-label hw-nav-group" data-tone="muted">${chapter}<span class="hw-nav-count">${length}</span></p><ol>${slides
        .map(([name, start], i) => {
          const at = part * 2 + i;
          const seen = at < now;
          return `<li><button type="button"${at === now ? ' aria-current="true"' : ""}><span class="hw-nav-mark"${seen ? ' data-state="done"' : ""}></span>${name}${seen ? '<span class="hw-sr-only">, seen</span>' : ""}<span class="hw-nav-count">${start}</span></button></li>`;
        })
        .join("")}</ol>`,
  ).join("")}</nav>`;
const lines = (now: number) =>
  LINES.map(
    (line, i) =>
      `<li><button type="button"${i === now ? ' aria-current="true"' : ""}>${line}</button></li>`,
  );
const hits = () =>
  HITS.map(
    ([i, time]) =>
      `<li><button type="button"><span>${(LINES[i] ?? "").replaceAll("motor", "<mark>motor</mark>")}</span> <span class="hw-nav-count">${time}</span></button></li>`,
  );
const transcript = (now: number, search: boolean) =>
  `<div class="hw-search"><input class="hw-field" type="search" aria-label="Search the transcript" placeholder="Search the transcript"${search ? ' value="motor"' : ""}></div><nav class="hw-nav" data-variant="lines" aria-label="Transcript"><ol>${(search ? hits() : lines(now)).join("")}</ol></nav>`;
const playerEnd = `<div class="hw-player-end"><h2>Where is your old mill?</h2><p>Name one step in your delivery process that is still built around people typing the code. That is where a factory starts.</p><div class="hw-player-group"><button type="button" class="hw-button">Watch again</button><button type="button" class="hw-button" data-variant="secondary">Copy link</button></div></div>`;

// What the states of the sample differ in.
const playing = {
  at: 67,
  time: "0:47",
  toggle: "Pause",
  icon: ICONS.pause,
  slide: 5,
  stage: picture,
  line: SPOKEN,
};
const ended: typeof playing = {
  at: 100,
  time: "1:10",
  toggle: "Watch again",
  icon: ICONS.again,
  slide: 6,
  stage: playerEnd,
  line: LINES.length,
};
const STATES = {
  playing,
  paused: { ...playing, toggle: "Play", icon: ICONS.play },
  ended,
};
export type PlayerState = keyof typeof STATES;
const SOUND = { mute: "Mute (M)", unmute: "Unmute (M)" };
type PlayerList = "contents" | "transcript";

const seekBar = (at: number, preview: boolean) =>
  `<div class="hw-range-parts" style="--hw-range-fill: ${at}%">${DECK.map(({ from, to }) => `<span class="hw-range-part" style="--hw-range-from: ${from}; --hw-range-to: ${to}"></span>`).join("")}<input type="range" class="hw-range" aria-label="Position" min="0" max="100" value="${at}"><span class="hw-tooltip hw-range-tip" style="--hw-range-at: 70"${preview ? "" : " hidden"}><svg viewBox="0 0 1440 810" aria-hidden="true"><use href="#pl-slide"/></svg>0:49 · 1825: laughed at</span></div>`;

/** The player in one state, playing or paused at 0:47 of 1:10 or ended, with the lists `open` names;
 *  `preview` shows the seek bar's preview as under a pointer, `sound` what its button does,
 *  `search` the transcript searched for a word. */
export const player = ({
  state = "playing",
  open = ["contents"],
  preview = false,
  sound = "mute",
  search = false,
}: {
  state?: PlayerState;
  open?: PlayerList[];
  preview?: boolean;
  sound?: keyof typeof SOUND;
  search?: boolean;
} = {}) => {
  const now = STATES[state];
  const over = state === "ended";
  const transport = `<div class="hw-player-group">${control("back", "Back 10 seconds (J)")}<button type="button" class="hw-icon-button" data-on="picture" aria-label="${now.toggle}" aria-describedby="pl-play">${now.icon}</button>${tip("play", `${now.toggle} (Space)`)}${control("forward", "Forward 10 seconds (L)", over)}</div>`;
  const slides = `<div class="hw-carousel-controls" role="group" aria-label="Slides"><div class="hw-carousel-tray">${step("previous", "Left arrow")}<span class="hw-carousel-count">${now.slide} / 6</span>${step("next", "Right arrow", over)}</div></div>`;
  const speed = `<button type="button" class="hw-icon-button" data-variant="quiet" data-text popovertarget="pl-speed" aria-haspopup="menu" aria-expanded="false" aria-label="Speed: 1×">1×</button><div popover id="pl-speed" role="menu" class="hw-menu" aria-label="Speed">${speeds.map((s) => `<button type="button" role="menuitemradio" aria-checked="${s === "1×"}" class="hw-menu-item">${s}</button>`).join("")}</div>`;
  const tools = `<div class="hw-player-group" data-group="tools">${speed}${word("Captions", true, ICONS.captions)}${control(sound, SOUND[sound])}${control("link", "Copy link to this moment (S)")}${control("full", "Full screen (F)")}</div>`;
  const lists = `<div class="hw-player-group" data-group="lists">${word("Contents", open.includes("contents"))}${word("Transcript", open.includes("transcript"))}</div>`;
  const hide = (list: PlayerList) => (open.includes(list) ? "" : " hidden");
  return `<div class="hw-player" data-sticky${state === "playing" ? " data-playing" : ""} role="region" lang="en" aria-label="New motor, old mill"><div class="hw-player-body"><div class="hw-player-main"><div class="hw-player-stage"><div class="hw-player-slide">${now.stage}</div></div><p class="hw-player-caption">${LINES[now.line] ?? ""}</p><div class="hw-player-bar">${seekBar(now.at, preview)}<div class="hw-player-controls">${transport}<span class="hw-player-time">${now.time} / 1:10</span>${slides}${tools}${lists}</div></div></div><aside class="hw-player-panel" data-side="start" aria-label="Contents"${hide("contents")}>${contents(over ? 6 : 4)}</aside><aside class="hw-player-panel" aria-label="Transcript"${hide("transcript")}>${transcript(now.line, search)}</aside></div></div>`;
};
