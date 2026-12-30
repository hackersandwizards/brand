import Element from "../../Element.astro";

export default { component: Element };
export const Screen = { args: { name: "player" } };
export const Dense = { args: { name: "player", scale: "dense" } };
export const Print = { args: { name: "player", scale: "print" } };
export const Stage = { args: { name: "player", scale: "stage" } };
export const Night = { args: { name: "player", night: true } };
