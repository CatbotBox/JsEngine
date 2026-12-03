import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "@jsengine/engine/testing";
import {TextColor} from "@jsengine/engine/rendering";
import {EDITOR_CSS_RULE_COLORS} from "./editorCssColors";
import {SYSTEMS_CSS_PX, SYSTEMS_CSS_REM as rem} from "./systemsLook";

const DOM_EDITOR_CSS = join(__dirname, "..", "..", "launch", "editor.css");
const HEX_RADIX = 16;
const NUMBER_PATTERN = /([\d.]+)(rem|px)/g;

function declaration(selector: string, property: string): string {
    const css = readFileSync(DOM_EDITOR_CSS, "utf8").replace(/\r\n/g, "\n");
    const block = new RegExp(`(?:^|\\n)${selector.replace(/[.:]/g, "\\$&")}(?:,\\n[^{]*)? \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    return new RegExp(`\\n\\s*${property}: ([^;]+);`).exec(block)?.[1] ?? "";
}

function lengths(selector: string, property: string): number[] {
    return [...declaration(selector, property).matchAll(NUMBER_PATTERN)].map(match => Number(match[1]));
}

describe("the window look's System Hierarchy, Entity Systems and system Inspector lengths and colours", () => {
    test("follow editor.css", () => {
        expect(lengths(".entity-system", "padding")).toEqual([rem.entryPaddingY, rem.entryPaddingX]);
        expect(lengths(".entity-system-access", "gap")).toEqual([rem.accessGap]);
        expect(lengths(".entity-system-access", "margin-top")).toEqual([rem.accessMarginTop]);
        expect(lengths(".entity-system-component", "padding")).toEqual([rem.chipPaddingX]);
        expect(lengths(".entity-system-component", "border-radius")).toEqual([SYSTEMS_CSS_PX.chipRadius]);
        expect(lengths(".entity-systems-heading", "padding")).toEqual([rem.headingPaddingY, rem.headingPaddingX]);
        expect(lengths(".panel-placeholder", "margin")).toEqual([rem.placeholderMarginY, rem.placeholderMarginX]);
        expect(lengths(".system-inspector", "padding")).toEqual([rem.inspectorPaddingY, rem.inspectorPaddingX]);
        expect(lengths(".system-inspector-row", "grid-template-columns")).toEqual([rem.inspectorLabelWidth]);
        expect(lengths(".system-inspector-row", "gap")).toEqual([rem.inspectorColumnGap]);
        expect(lengths(".system-inspector-row", "margin-top")).toEqual([rem.inspectorRowMarginTop]);
        expect(lengths(".system-inspector-section", "margin-top")).toEqual([rem.inspectorSectionMarginTop]);
        expect(lengths(".system-inspector-section", "padding-top")).toEqual([rem.inspectorSectionPaddingTop]);
        expect(lengths(".system-query", "margin-top")).toEqual([rem.queryMarginTop]);
        expect(lengths(".system-links", "gap")).toEqual([rem.accessGap, rem.linkColumnGap]);
        expect(lengths(".system-row", "gap")).toEqual([rem.rowGap]);
        expect(lengths(".system-row-timing", "min-width")).toEqual([rem.timingMinWidth]);
        expect(declaration(".entity-system.running .entity-system-state", "color")).toBe(`#${TextColor.rgbOf(EDITOR_CSS_RULE_COLORS.runningSystemState).toString(HEX_RADIX)}`);
    });
});
