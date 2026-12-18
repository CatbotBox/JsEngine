import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import {paletteChoices} from "./blueprintPalette";
import {
    collapsedPaletteTree, paletteBrowseRows, palettePathOf, paletteSearchGroupOf, paletteTreeOf, shownPalettePath, TOP_OF_PALETTE,
} from "./blueprintPaletteTree";
import type {BlueprintPaletteRow} from "./blueprintPaletteTree";
import type {BlueprintPinTarget} from "./blueprintPinRules";

const EXEC_OUT: BlueprintReportPin = {name: "then", direction: "out", type: "exec"};
const EXEC_IN: BlueprintReportPin = {name: "in", direction: "in", type: "exec"};
const NUMBER_OUT: BlueprintReportPin = {name: "value", direction: "out", type: "number"};
const VEC3_OUT: BlueprintReportPin = {name: "value", direction: "out", type: "vec3"};
const NUMBER_IN: BlueprintReportPin = {name: "value", direction: "in", type: "number"};

function entry(title: string, category: string, path: readonly string[] | undefined, pins: readonly BlueprintReportPin[]): BlueprintPaletteEntry {
    return {title, category, type: title.toLowerCase(), values: {}, pins, ...(path === undefined ? {} : {path})};
}

const CUSTOM_EVENT = entry("Custom Event", "Events", undefined, [EXEC_OUT]);
const TICK = entry("Tick", "Events", ["Events", "Tick"], [EXEC_OUT]);
const ADD = entry("Add", "Math", ["Math", "Add"], [NUMBER_OUT]);
const GET_X = entry("Get Field Position.x", "Fields", ["Fields", "Get Field", "Position", "x"], [NUMBER_OUT]);
const GET_XYZ = entry("Get Field Position.xyz", "Fields", ["Fields", "Get Field", "Position", "xyz"], [VEC3_OUT]);
const GET_SPEED = entry("Get Field Mover.speed", "Fields", ["Fields", "Get Field", "Mover", "speed"], [NUMBER_OUT]);
const SET_SPEED = entry("Set Field Mover.speed", "Fields", ["Fields", "Set Field", "Mover", "speed"], [EXEC_IN, NUMBER_IN]);
const CALL_JUMP = entry("Call jump", "scripts/moves", ["Functions", "Call Function", "scripts/moves", "Call jump"], [EXEC_IN]);
const PALETTE = [CUSTOM_EVENT, TICK, ADD, GET_X, GET_XYZ, GET_SPEED, SET_SPEED, CALL_JUMP];
const NUMBER_TARGET: BlueprintPinTarget = {end: {nodeId: "print", pin: "value"}, pin: {name: "value", direction: "in", type: "number"}};
const VECTOR_TARGET: BlueprintPinTarget = {end: {nodeId: "move", pin: "to"}, pin: {name: "to", direction: "in", type: "vec3"}};

function rowTexts(rows: readonly BlueprintPaletteRow[]): string[] {
    return rows.map(row => row.text);
}

describe("the blueprint palette tree", () => {
    test("the top level lists each category once in the palette's order, an entry without a path sitting under its category by its title", () => {
        const tree = paletteTreeOf(PALETTE);
        expect(rowTexts(paletteBrowseRows(tree, TOP_OF_PALETTE))).toEqual(["Events ▸", "Math ▸", "Fields ▸", "Functions ▸"]);
        expect(rowTexts(paletteBrowseRows(tree, ["Events"]))).toEqual(["‹ Events", "Custom Event", "Tick"]);
        expect(palettePathOf(CUSTOM_EVENT)).toEqual(["Events", "Custom Event"]);
    });

    test("a kind opens its components, a component its fields, and each leaf is the entry to add; the back row names the path and goes up one level", () => {
        const tree = paletteTreeOf(PALETTE);
        expect(rowTexts(paletteBrowseRows(tree, ["Fields"]))).toEqual(["‹ Fields", "Get Field ▸", "Set Field ▸"]);
        const components = paletteBrowseRows(tree, ["Fields", "Get Field"]);
        expect([rowTexts(components), components[1]]).toEqual([["‹ Fields › Get Field", "Position ▸", "Mover ▸"], {kind: "group", text: "Position ▸", path: ["Fields", "Get Field", "Position"]}]);
        const fields = paletteBrowseRows(tree, ["Fields", "Get Field", "Position"]);
        expect(fields).toEqual([
            {kind: "back", text: "‹ Fields › Get Field › Position", path: ["Fields", "Get Field"]},
            {kind: "leaf", text: "x", entry: GET_X},
            {kind: "leaf", text: "xyz", entry: GET_XYZ},
        ]);
        expect(rowTexts(paletteBrowseRows(tree, ["Functions", "Call Function", "scripts/moves"]))).toEqual(["‹ Functions › Call Function › scripts/moves", "Call jump"]);
    });

    test("a path that no longer leads to a group shows its deepest group still there", () => {
        const tree = paletteTreeOf(PALETTE);
        expect(shownPalettePath(tree, ["Fields", "Get Field", "Gone", "x"])).toEqual(["Fields", "Get Field"]);
        expect(rowTexts(paletteBrowseRows(tree, ["Nothing"]))).toEqual(["Events ▸", "Math ▸", "Fields ▸", "Functions ▸"]);
    });

    test("from a pin only groups holding fitting entries stay, and a group with one fitting entry collapses into it, named by its path", () => {
        const numbers = collapsedPaletteTree(paletteTreeOf(paletteChoices(PALETTE, "", NUMBER_TARGET)));
        expect(rowTexts(paletteBrowseRows(numbers, TOP_OF_PALETTE))).toEqual(["Math › Add", "Fields ▸"]);
        expect(rowTexts(paletteBrowseRows(numbers, ["Fields", "Get Field"]))).toEqual(["‹ Fields › Get Field", "Position › x", "Mover › speed"]);
        const vectors = collapsedPaletteTree(paletteTreeOf(paletteChoices(PALETTE, "", VECTOR_TARGET)));
        expect(paletteBrowseRows(vectors, TOP_OF_PALETTE)).toEqual([{kind: "leaf", text: "Fields › Get Field › Position › xyz", entry: GET_XYZ}]);
    });

    test("a searched entry shows the path segments its title does not already name", () => {
        expect([GET_X, CALL_JUMP, CUSTOM_EVENT, ADD].map(paletteSearchGroupOf)).toEqual(["Fields", "Functions › Call Function › scripts/moves", "Events", "Math"]);
    });
});
