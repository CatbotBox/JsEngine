import {describe, expect, test} from "../../engine/testing/harness";
import {BlueprintEditor} from "../../editor/model/blueprints/blueprintEditor";
import {addParameter, renameEvent, renameParameter} from "../../editor/model/blueprints/blueprintFunctionActions";
import {functionParameterList} from "../../editor/model/blueprints/blueprintFunctionEdits";
import {eventParameterList} from "../../editor/model/blueprints/blueprintCustomEventEdits";
import {linksOf, nodeValuesOf} from "../../editor/model/blueprints/blueprintGraphJson";
import {graphPaletteOf} from "../../editor/model/blueprints/blueprintGraphPalette";
import {addPaletteNode} from "../../editor/model/blueprints/blueprintPaletteDrop";
import type {BlueprintPinTarget} from "../../editor/model/blueprints/blueprintPinRules";
import {allNodesOf} from "../../editor/model/blueprints/blueprintPinEdits";
import {EVENT_GRAPH} from "../../editor/model/blueprints/blueprintShownGraph";
import {blueprintFixture} from "../../editor/model/blueprints/blueprintTestHarness";
import type {BlueprintReportPin} from "../../editor/project/blueprintReportApi";
import {blueprintFixtureCatalog, blueprintFixtureText} from "./blueprintFixtures";
import {blueprintReportOf} from "./blueprintReport";

const CUSTOM_EVENT_TITLE = "Custom Event";
const DROP_AT = {x: 0, y: 900};

async function editorOn(name: string) {
    const fixture = await blueprintFixture(), path = `blueprints/${name}.blueprint.json`, catalog = blueprintFixtureCatalog();
    await fixture.files.write(path, blueprintFixtureText(name));
    const editor = new BlueprintEditor(path, {...fixture.host, reporter: request => Promise.resolve(blueprintReportOf(request.text, request.path, catalog, request.paletteKey))});
    await editor.load();
    await editor.whenSettled();
    const reported = async (): Promise<void> => {
        fixture.scheduler.runAll();
        await editor.whenSettled();
    };
    return {editor, reported};
}

function targetOf(editor: BlueprintEditor, nodeId: string, pin: string): BlueprintPinTarget {
    const reported: BlueprintReportPin = editor.report!.nodes.find(node => node.id === nodeId)!.pins.find(each => each.name === pin)!;
    return {end: {nodeId, pin}, pin: reported};
}

function storedValues(editor: BlueprintEditor, nodeId: string): unknown {
    const node = allNodesOf(editor.fileState!).find(each => each.id === nodeId);
    return node === undefined ? undefined : nodeValuesOf(node);
}

function pinNames(editor: BlueprintEditor, nodeId: string): readonly string[] {
    return editor.report?.nodes.find(node => node.id === nodeId)?.pins.map(pin => pin.name) ?? [];
}

describe("the blueprint editor over real reports of functions and custom events", () => {
    test("a shown function lays out its body with reported pins, and a call dropped from a wire connects to the called function's input", async () => {
        const {editor, reported} = await editorOn("functions");
        editor.showGraph("addPoints");
        expect(editor.layout?.nodes.map(node => [node.id, node.reported])).toEqual([["addEntry", true], ["current", true], ["sum", true], ["store", true], ["added", true]]);
        expect(graphPaletteOf(editor).some(entry => entry.title === CUSTOM_EVENT_TITLE)).toBe(false);
        const call = graphPaletteOf(editor).find(entry => entry.type === "function.call" && entry.values.function === "grade")!;
        const sum = editor.report!.nodes.find(node => node.id === "sum")!.pins.find(pin => pin.direction === "out")!;
        const id = addPaletteNode(editor, call, DROP_AT, {end: {nodeId: "sum", pin: sum.name}, pin: sum});
        await reported();
        expect(linksOf(editor.state!).at(-1)).toEqual([`sum.${sum.name}`, `${id}.score`]);
    });

    test("renaming a function input renames the entry and call pins the next report gives, and keeps the report clean", async () => {
        const {editor, reported} = await editorOn("functions");
        renameParameter(editor, functionParameterList("addPoints", "inputs"), "points", "amount");
        await reported();
        expect([editor.report?.problems, pinNames(editor, "addEntry"), pinNames(editor, "score")]).toEqual([[], ["then", "amount"], ["in", "amount", "then", "total"]]);
        expect(storedValues(editor, "score")).toEqual({function: "addPoints", amount: 2});
    });

    test("a Custom Event dropped from an execution input connects its then pin, a renamed event keeps its raise node, and a new parameter gives the raise node a pin to fill", async () => {
        const {editor, reported} = await editorOn("customEvents");
        const entry = graphPaletteOf(editor).find(each => each.title === CUSTOM_EVENT_TITLE)!;
        const id = addPaletteNode(editor, entry, DROP_AT, targetOf(editor, "printAt", "in"));
        await reported();
        expect([editor.graph, linksOf(editor.state!).at(-1)]).toEqual([EVENT_GRAPH, [`${id}.then`, "printAt.in"]]);
        renameEvent(editor, "rang", "chimed");
        addParameter(editor, eventParameterList("quiet"), "volume", "number");
        await reported();
        expect([editor.report?.problems.map(problem => problem.subject), pinNames(editor, "raiseQuiet"), storedValues(editor, "raiseRang")]).toEqual([
            ["raiseQuiet.volume"], ["in", "entity", "volume", "then"], {event: "Alarm.chimed", loudness: 3, at: [1, 2, 3]},
        ]);
    });
});
