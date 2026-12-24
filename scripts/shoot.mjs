// Screenshots of the built site in Chrome: node scripts/shoot.mjs [desktop|dark|phone|still ...]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const out = new URL("../qa/", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
mkdirSync(out, { recursive: true });
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 }, colorScheme: "light" },
  dark: { viewport: { width: 1440, height: 900 }, colorScheme: "dark" },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light" },
  still: { viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", colorScheme: "light" },
};
const server = await preview({ preview: { port: 0, host: "127.0.0.1" } }), { port } = server.httpServer.address();
const browser = await chromium.launch({ channel: "chrome" });
const want = process.argv.slice(2);
await Promise.all(Object.entries(VIEWS).filter(([k]) => !want.length || want.includes(k)).map(async ([name, view]) => {
  const page = await (await browser.newContext(view)).newPage(), log = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && log.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => log.push(`EXC ${e.message}`));
  const snap = (n) => page.screenshot({ path: `${out}${name}-${n}.png` });
  const to = async (id, dy = 0) => {
    await page.evaluate(([i, d]) => scrollTo({ top: document.getElementById(i).getBoundingClientRect().top + scrollY + d, behavior: "instant" }), [id, dy]);
    await page.waitForTimeout(700);
  };
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForTimeout(1500);
  await snap("1-hero");
  const stone = await page.locator(".well").getAttribute("data-ready");
  const h = view.viewport.height;
  for (const [i, f] of [[1, 0.1], [2, 1.2], [3, 2.1]]) { await to("record", h * f); await snap(`2-record${i}`); }
  await to("reservoir", 60); await snap("3-reservoir");
  await page.getByRole("button", { name: "Forget the order" }).click();
  await page.waitForTimeout(1500); await snap("3-reservoir-forgot");
  await to("reservoir", h * 0.8); await snap("3-stairs");
  await to("networks", 60); await snap("4-networks");
  await page.getByLabel("Length of one bar").fill("7"); await page.waitForTimeout(400); await snap("4-networks-far");
  await to("tool", 60);
  const t0 = Date.now();
  await page.getByText(/Plan for/).waitFor({ timeout: 45_000 }).catch(() => log.push("TOOL never finished"));
  const took = Date.now() - t0;
  await snap("5-tool"); await to("tool", h * 0.75); await snap("5-tool2"); await to("tool", h * 1.35); await snap("5-tool3");
  const said = await page.locator("#tool .verdict, #tool .under, #tool .ways").allInnerTexts();
  await to("spillway", 40);
  await page.getByRole("button", { name: "Send the surge" }).click(); await page.waitForTimeout(15_000); await snap("6-flood");
  const flood = await page.locator("#spillway figcaption").innerText();
  await page.getByRole("button", { name: "Open the spillway" }).click(); await page.waitForTimeout(1200); await snap("6-open"); await page.waitForTimeout(6000);
  const after = await page.locator("#spillway figcaption").innerText();
  await to("notes", 40); await snap("7-notes");
  await page.evaluate(() => scrollTo({ top: 1e9, behavior: "instant" })); await page.waitForTimeout(500); await snap("8-end");
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`${name}: masonry ${stone} ms, tool ${took} ms, overflow ${wide}px, ${log.length ? log.join(" | ") : "console clean"}\n  ${said.join(" / ").replace(/\s+/g, " ")}\n  flood: ${flood.replace(/\s+/g, " ")}\n  after: ${after.replace(/\s+/g, " ")}`);
}));
await browser.close();
await server.close();
process.exit(0);
