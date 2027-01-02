// R-01: an in-place extension update while a themed tab is open. The old content
// script stays alive beside the newly injected one, so the two must not fight.
// Each case runs its own browser with remote debugging, because the update is
// performed with CDP `Extensions.loadUnpacked` on the same directory.
import { chromium } from "playwright";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { assert, contrastAgainstAncestor, env, poll, test } from "./harness.mjs";

const root = process.cwd();
const currentBuild = join(root, "dist/chrome-extension");
const freePort = () =>
  new Promise((done) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

async function replaceContents(directory, from, version) {
  for (const name of await readdir(directory)) {
    await rm(join(directory, name), { recursive: true, force: true });
  }
  await cp(from, directory, { recursive: true });
  if (version) {
    const path = join(directory, "manifest.json");
    const manifest = JSON.parse(await readFile(path, "utf8"));
    manifest.version = version;
    await writeFile(path, JSON.stringify(manifest, null, 2));
  }
}

const bumped = (version) => {
  const parts = version.split(".").map(Number);
  parts[parts.length - 1] += 1;
  return parts.join(".");
};

async function updateCase({ version }) {
  const work = await mkdtemp(join(tmpdir(), "nero-update-"));
  const extension = join(work, "extension");
  let context;
  let debug;
  try {
    await cp(currentBuild, extension, { recursive: true });
    const port = await freePort();
    context = await chromium.launchPersistentContext(join(work, "profile"), {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        `--remote-debugging-port=${port}`,
        "--enable-unsafe-extension-debugging",
      ],
    });
    // A fresh profile opens the Settings or welcome tab; let it, then close it.
    await poll(
      () => context.pages().some((p) => p.url().startsWith("chrome-extension://")),
      Boolean,
      { timeout: 10000, message: "install tab" },
    ).catch(() => undefined);
    for (const open of context.pages()) {
      if (open.url().startsWith("chrome-extension://")) await open.close();
    }
    const page = await context.newPage();
    await page.goto(`${env.origin}/update-cards`);
    await poll(
      () => page.evaluate(() => getComputedStyle(document.querySelector(".card")).backgroundColor),
      (color) => color !== "rgb(250, 250, 250)",
      { message: "the first version to theme the page" },
    );

    const next = JSON.parse(await readFile(join(currentBuild, "manifest.json"), "utf8")).version;
    await replaceContents(extension, currentBuild, version === "bumped" ? bumped(next) : null);
    debug = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const session = await debug.newBrowserCDPSession();
    await session.send("Extensions.loadUnpacked", { path: extension });

    // Ask the new content script (only a live extension can reach it).
    const url = page.url();
    const status = async () => {
      for (const worker of context.serviceWorkers().slice().reverse()) {
        try {
          return await worker.evaluate(async (u) => {
            const [tab] = await chrome.tabs.query({ url: u });
            return chrome.tabs.sendMessage(tab.id, { type: "nero:get-status" });
          }, url);
        } catch {
          // A stopped worker from before the update.
        }
      }
      throw new Error("no worker answered");
    };
    await poll(status, (s) => s?.nativeDark === false && s?.active === true, {
      timeout: 15000,
      message: "the updated extension to theme the open tab",
    });
    // The user switches away and back: the old script notices it is orphaned.
    await page.evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    await new Promise((done) => setTimeout(done, 1500));

    const state = await page.evaluate(() => ({
      styles: document.querySelectorAll("#nero-theme-styles").length,
      unmarked: [...document.querySelectorAll(".card")].filter((c) => !c.hasAttribute("data-nero"))
        .length,
      card: getComputedStyle(document.querySelector(".card")).backgroundColor,
    }));
    assert.equal(state.styles, 1, "exactly one Nero style sheet");
    assert.equal(state.unmarked, 0, "every card is still themed");
    assert.notEqual(state.card, "rgb(250, 250, 250)");
    for (const selector of [".card:nth-child(1) p", ".card:nth-child(150) p"]) {
      const ratio = await contrastAgainstAncestor(page, selector, ".card");
      assert.ok(ratio >= 4.5, `${selector} is ${ratio.toFixed(2)}:1`);
    }
    const after = await status();
    assert.equal(after.nativeDark, false, "not mistaken for a natively dark page");
  } finally {
    await debug?.close().catch(() => undefined);
    await context?.close().catch(() => undefined);
    await rm(work, { recursive: true, force: true });
  }
}

test("[R-01] updating to the same version leaves the open tab themed", () =>
  updateCase({ version: "same" }));

test("[R-01] updating to a newer version leaves the open tab themed", () =>
  updateCase({ version: "bumped" }));
