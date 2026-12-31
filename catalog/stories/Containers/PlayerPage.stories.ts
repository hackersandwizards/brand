import PlayerDemo from "../../PlayerDemo.astro";

export default { component: PlayerDemo };
export const Contents = {};
export const Night = { args: { night: true } };
export const Transcript = { args: { open: ["contents", "transcript"] } };
export const TranscriptNight = { args: { open: ["contents", "transcript"], night: true } };
export const SeekPreview = { args: { state: "paused", open: [], preview: true } };
export const Paused = { args: { state: "paused" } };
export const Ended = { args: { state: "ended" } };
export const TranscriptAlone = { args: { open: ["transcript"] } };
export const TranscriptSearch = { args: { open: ["transcript"], search: true } };
export const Muted = { args: { sound: "unmute" } };
