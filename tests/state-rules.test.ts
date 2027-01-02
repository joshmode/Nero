import { describe, expect, it } from "vitest";
import {
  collectSheetStateRules,
  collectStateRules,
  splitSelectors,
} from "../src/content/state-rules";

describe("state rules", () => {
  it("splits selector lists only at top-level commas", () => {
    expect(splitSelectors("a:hover, .x:is(.a, .b):focus , b")).toEqual([
      "a:hover",
      ".x:is(.a, .b):focus",
      "b",
    ]);
  });

  it("collects colours from :hover/:focus rules, including inside @media", () => {
    document.head.innerHTML =
      "<style>.a:hover{background:#eee;color:#900}.b{color:#111}@media (min-width:1px){.c:focus-visible,.c:hover{border-color:#123456}}.d:hover::after{color:#f00}</style>";
    const rules = collectStateRules(document);
    expect(rules).toHaveLength(2);
    expect(rules[0]?.selectors).toEqual([".a:hover"]);
    expect(rules[0]?.background?.r).toBe(238);
    expect(rules[0]?.text?.r).toBe(153);
    expect(rules[1]?.wrappers[0]).toContain("@media");
    expect(rules[1]?.selectors).toHaveLength(2);
    expect(rules[1]?.border?.b).toBe(0x56);
    document.head.innerHTML = "";
  });

  it("keeps the sheet's own media condition and ignores sheets that are switched off", () => {
    document.head.innerHTML =
      '<style media="print">.p:hover{background:#eee}</style><style>.off:hover{background:#eee}</style><style media="all">.on:hover{background:#eee}</style>';
    (document.styleSheets[1] as CSSStyleSheet).disabled = true;
    const rules = collectStateRules(document);
    expect(rules.map((rule) => rule.selectors[0])).toEqual([".p:hover", ".on:hover"]);
    expect(rules[0]?.wrappers).toEqual(["@media print"]);
    expect(rules[1]?.wrappers).toEqual([]);
    document.head.innerHTML = "";
  });

  it("keeps a container query around its rules and drops scoped ones", () => {
    const style = (selector: string) => ({
      type: 1,
      selectorText: selector,
      style: { getPropertyValue: (name: string) => (name === "background-color" ? "#eee" : "") },
    });
    const sheet = {
      cssRules: [
        {
          type: 0,
          cssText: "@container card (min-width: 900px) { }",
          conditionText: "card (min-width: 900px)",
          cssRules: [style(".wide:hover")],
        },
        { type: 0, cssText: "@scope (.a) { }", cssRules: [style(".scoped:hover")] },
        { type: 0, cssText: "@layer base { }", cssRules: [style(".layered:hover")] },
      ],
    } as unknown as CSSStyleSheet;
    const rules = collectSheetStateRules(sheet) ?? [];
    expect(rules.map((rule) => [rule.selectors[0], rule.wrappers])).toEqual([
      [".wide:hover", ["@container card (min-width: 900px)"]],
      [".layered:hover", []],
    ]);
  });
});
