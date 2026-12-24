// Put the full page into index.html, so it reads without JavaScript and paints at once.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { render } from "../dist-ssr/entry-server.js";

const file = new URL("../dist/index.html", import.meta.url), html = readFileSync(file, "utf8"), slot = '<div id="root"></div>';
if (!html.includes(slot)) throw new Error("index.html has no empty root to fill");
writeFileSync(file, html.replace(slot, () => `<div id="root">${render()}</div>`));
rmSync(new URL("../dist-ssr", import.meta.url), { recursive: true });
console.log("prerendered");
