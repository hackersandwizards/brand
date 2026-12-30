import PlayerDemo from "../../PlayerDemo.astro";

export default { component: PlayerDemo };
export const Contents = {};
export const Night = { args: { night: true } };
export const Transcript = { args: { open: ["contents", "transcript"] } };
export const TranscriptNight = { args: { open: ["contents", "transcript"], night: true } };
export const SeekPreview = { args: { open: [], preview: true } };
export const Ended = { args: { ended: true } };
export const TranscriptAlone = { args: { open: ["transcript"] } };
export const Muted = { args: { sound: "unmute" } };
