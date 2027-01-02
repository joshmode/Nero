// Filled buttons, form field edges, light gradients and black artwork.
import {
  colorOf,
  env,
  holds,
  inlinePages,
  newPage,
  poll,
  ratioOf,
  settle,
  setPreferences,
  test,
  assert,
} from "./harness.mjs";

const html = (style, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>appearance</title><style>
body{background:#fff;color:#212529;font-family:system-ui;margin:0;padding:16px}
${style}</style></head><body>${body}</body></html>`;

const svg = (shapes) => [
  "image/svg+xml",
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40">${shapes}</svg>`,
];
inlinePages["/art-black.svg"] = svg('<rect x="10" y="10" width="90" height="20" fill="#111"/>');
inlinePages["/art-red.svg"] = svg('<rect x="10" y="10" width="90" height="20" fill="#d33"/>');
const kept = svg('<rect x="10" y="10" width="90" height="20" fill="#000"/>');
inlinePages["/art-icon.svg"] = [...kept, { "cache-control": "max-age=600" }];
/** An icon the browser may not keep: reading it would take a second request. */
let onceRequests = 0;
Object.defineProperty(inlinePages, "/art-once.svg", {
  get() {
    onceRequests += 1;
    return [...kept, { "cache-control": "no-store" }];
  },
});
inlinePages["/art-boxed.svg"] = svg('<rect width="120" height="40" fill="#111"/>');

inlinePages["/buttons"] = html(
  `.card{background:#fff;border:1px solid #ddd;padding:12px}
button,.btn{border:0;padding:8px 16px;color:#fff;display:inline-block}
#primary{background:#0969da}#primary:hover{background:#0860ca}#danger{background:#cf222e}
#black{background:#111}#yellow{background:#ffc107;color:#212529}
input{border:1px solid #ddd;background:#fff;padding:6px}`,
  `<div class="card" id="card"><button id="primary"><span id="label">Save</span></button>
<button id="danger">Delete</button><a class="btn" id="black">Sign up</a>
<button id="yellow">Warn</button><p><input id="field" value="text"></p></div>`,
);

inlinePages["/gradients"] = html(
  `#panel{background:linear-gradient(#fff,#eef2ff);padding:24px}
#brand{background:linear-gradient(90deg,#0969da,#6f42c1);color:#fff;padding:24px}
#word{background:linear-gradient(#fff,#eee);-webkit-background-clip:text;color:transparent}`,
  `<div id="panel"><p id="text">On a light gradient</p></div><div id="brand">Brand</div>
<h1 id="word">Clipped</h1>`,
);

const artPage = () =>
  html(
    `header{background:#fff;padding:8px}#dark{background:#222;padding:8px}
.icon,.once{display:inline-block;width:120px;height:40px;background:url(/art-icon.svg) no-repeat;text-indent:-9999px;overflow:hidden}
.once{background-image:url(/art-once.svg)}
#dim{filter:grayscale(1)}`,
    `<header><img id="black" src="/art-black.svg" alt=""><img id="red" src="/art-red.svg" alt="">
<img id="boxed" src="/art-boxed.svg" alt=""><img id="dim" src="/art-black.svg" alt="">
<a class="icon" id="icon">Home</a><a class="once" id="once">Feed</a>
<img id="remote" class="site-logo" src="${env.altOrigin}/art-black.svg" alt="">
<img id="remotephoto" src="${env.altOrigin}/art-red.svg" alt=""></header>
<div id="dark"><img id="remoteondark" class="logo" src="${env.altOrigin}/art-red.svg" alt=""></div>`,
  );

test("[A-01] filled buttons keep their colour, clear of the card, with a readable label", async () => {
  const page = await newPage("/buttons");
  await settle(page);
  const card = await colorOf(page, "#card", "backgroundColor");
  const label = await colorOf(page, "#label");
  for (const id of ["#primary", "#danger", "#yellow", "#black"]) {
    const fill = await colorOf(page, id, "backgroundColor");
    assert.ok(ratioOf(fill, card) >= 1.6, `${id} ${fill} on ${card}`);
    const text = id === "#primary" ? label : await colorOf(page, id);
    assert.ok(ratioOf(text, fill) >= 4.5, `${id} label ${text} on ${fill}`);
  }
  await page.hover("#primary");
  await poll(
    async () => ratioOf(await colorOf(page, "#primary", "backgroundColor"), card),
    (ratio) => ratio >= 1.6,
    { message: "the hovered button to stay visible" },
  );
});

test("[A-02] a text field's edge is at least 3:1 against what is around it", async () => {
  const page = await newPage("/buttons");
  await settle(page);
  const card = await colorOf(page, "#card", "backgroundColor");
  const edge = await colorOf(page, "#field", "borderTopColor");
  assert.ok(ratioOf(edge, card) >= 3, `${edge} on ${card}`);
});

test("[A-03] a light gradient is darkened; a brand gradient and clipped text are not", async () => {
  const page = await newPage("/gradients");
  await settle(page);
  const image = (id) => colorOf(page, id, "backgroundImage");
  const stops = (await image("#panel")).match(/rgb\([^)]*\)/g);
  assert.equal(stops.length, 2);
  const text = await colorOf(page, "#text");
  for (const stop of stops) assert.ok(ratioOf(text, stop) >= 4.5, `${text} on ${stop}`);
  assert.match(await image("#brand"), /rgb\(9, 105, 218\)/);
  assert.match(await image("#word"), /rgb\(255, 255, 255\)/);

  await setPreferences({ enabled: false });
  await poll(
    () => image("#panel"),
    (value) => value.includes("rgb(255, 255, 255)"),
    {
      message: "the author's gradient back",
    },
  );
});

test("[A-04] black artwork is turned light, and an unreadable logo gets its surface back", async () => {
  inlinePages["/artwork"] = artPage();
  const page = await newPage("/artwork");
  await settle(page);
  const filter = (id) => colorOf(page, id, "filter");
  const backing = (id) => colorOf(page, id, "backgroundColor");
  await poll(
    () => filter("#black"),
    (value) => value.startsWith("invert"),
    {
      message: "the black image to be turned",
    },
  );
  await poll(
    () => filter("#icon"),
    (value) => value.startsWith("invert"),
    {
      message: "the black background icon to be turned",
    },
  );
  assert.equal(await filter("#once"), "none");
  assert.equal(onceRequests, 1, "Nero asked the server for a picture again");
  // The browser notes the one cache-only look that found nothing.
  env.errors = env.errors.filter((message) => !message.includes("ERR_CACHE_MISS"));
  await poll(
    () => backing("#remote"),
    (value) => value === "rgb(232, 230, 227)",
    {
      message: "the other site's logo to be backed",
    },
  );
  assert.equal(await filter("#red"), "none");
  assert.equal(await filter("#boxed"), "none");
  assert.equal(await filter("#dim"), "grayscale(1)");
  assert.equal(await filter("#remote"), "none");
  assert.equal(await backing("#remotephoto"), "rgba(0, 0, 0, 0)");
  assert.equal(await backing("#remoteondark"), "rgba(0, 0, 0, 0)");

  // Sepia keeps light surfaces, where black artwork already reads.
  await setPreferences({
    defaults: {
      mode: "sepia",
      darkBackground: 12,
      darkContrast: 62,
      sepiaIntensity: 58,
      grayscaleIntensity: 100,
      warmth: 35,
    },
  });
  await poll(
    () => filter("#black"),
    (value) => value === "none",
    { message: "sepia" },
  );
  await poll(
    () => backing("#remote"),
    (value) => value === "rgba(0, 0, 0, 0)",
    {
      message: "sepia backing",
    },
  );
  await setPreferences({ enabled: false });
  await holds(
    () => filter("#black"),
    (value) => value === "none",
    { message: "off" },
  );
  assert.equal(
    await page.evaluate(() => document.querySelectorAll("[data-nero]").length),
    0,
    "no marks left behind",
  );
});

test("[A-05] a hand-over the page fakes does not switch Nero off", async () => {
  const page = await newPage("/buttons");
  await settle(page);
  await page.evaluate(() => document.dispatchEvent(new Event("nero:takeover")));
  await poll(
    () =>
      page.evaluate(
        () =>
          document.querySelectorAll("#nero-theme-styles").length === 1 &&
          document.querySelector("#primary").hasAttribute("data-nero"),
      ),
    Boolean,
    { message: "Nero to come back" },
  );
  // It still follows the settings.
  await setPreferences({ enabled: false });
  await poll(
    () => page.evaluate(() => document.querySelectorAll("[data-nero]").length),
    (marks) => marks === 0,
    { message: "Nero to switch off when asked" },
  );
});
