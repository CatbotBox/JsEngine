import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import {BlueprintEditor} from "./blueprintEditor";
import {linksOf, nodesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {chooseNodeSetting, nodeSettingKeysOf, settingChoicesOf, withSettingChosen} from "./blueprintNodeSettings";
import {GRAPH_PATH, interopState, interopText, sampleState, TEST_PINS} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const HAS_PINS = TEST_PINS["entity.hasComponent"];
const NUMBER_VALUE: readonly BlueprintReportPin[] = [{name: "value", direction: "out", type: "number"}];
const BOOLEAN_VALUE: readonly BlueprintReportPin[] = [{name: "value", direction: "out", type: "boolean"}];
const CALL_WITHOUT_POINTS: readonly BlueprintReportPin[] = [{name: "in", direction: "in", type: "exec"}, {name: "then", direction: "out", type: "exec"}];
const PALETTE: readonly BlueprintPaletteEntry[] = [
    {title: "Has Health", category: "Entities", type: "entity.hasComponent", values: {component: "Health"}, pins: HAS_PINS},
    {title: "Has Velocity", category: "Entities", type: "entity.hasComponent", values: {component: "Velocity"}, pins: HAS_PINS},
    {title: "Has Velocity", category: "Queries", type: "entity.hasComponent", values: {component: "Velocity"}, pins: HAS_PINS},
    {title: "Get amount", category: "Variables", type: "variable.get", values: {variable: "amount"}, pins: NUMBER_VALUE},
    {title: "Action Input Axis jump", category: "Input", type: "input.actionInputAxis", values: {positive: "jump"}, pins: NUMBER_VALUE, choices: {negative: ["jump", "duck"]}},
    {title: "Action Input Axis duck", category: "Input", type: "input.actionInputAxis", values: {positive: "duck"}, pins: NUMBER_VALUE, choices: {negative: ["jump", "duck"]}},
];

function linkedState(): BlueprintState {
    const sample = sampleState();
    return {...sample, links: [...linksOf(sample).map(([from, to]) => [from, to]), ["amount.value", "add.b"]]};
}

function valuesOf(state: BlueprintState, nodeId: string): unknown {
    return nodesOf(state).find(node => node.id === nodeId)?.values;
}

describe("blueprint node settings", () => {
    test("a node's settings are its own value keys and the ones its palette entries offer, and each offered text is one choice", () => {
        expect([nodeSettingKeysOf(PALETTE, "entity.hasComponent", {}), nodeSettingKeysOf(PALETTE, "variable.get", {variable: "amount", extra: 1})]).toEqual([["component"], ["variable", "extra"]]);
        expect(settingChoicesOf(PALETTE, "entity.hasComponent", "component").map(choice => [choice.value, choice.title])).toEqual([["Health", "Has Health"], ["Velocity", "Has Velocity"]]);
        expect([settingChoicesOf(PALETTE, "math.add", "component"), settingChoicesOf(PALETTE, "variable.get", "extra")]).toEqual([[], []]);
    });

    test("a setting an entry leaves open is a node setting whose choices are the ones the entries offer for it", () => {
        expect(nodeSettingKeysOf(PALETTE, "input.actionInputAxis", {positive: "jump"})).toEqual(["positive", "negative"]);
        expect(settingChoicesOf(PALETTE, "input.actionInputAxis", "negative").map(choice => choice.value)).toEqual(["jump", "duck"]);
        expect(settingChoicesOf(PALETTE, "input.actionInputAxis", "positive").map(choice => choice.value)).toEqual(["jump", "duck"]);
    });

    test("a choice that keeps the node's pins keeps its links, and one that changes a pin's type drops that pin's links", () => {
        const before = linkedState();
        const same = withSettingChosen(before, {nodeId: "amount", setting: "variable", choice: {value: "speed", title: "Get speed", pins: NUMBER_VALUE}, pinsBefore: NUMBER_VALUE});
        const retyped = withSettingChosen(before, {nodeId: "amount", setting: "variable", choice: {value: "flag", title: "Get flag", pins: BOOLEAN_VALUE}, pinsBefore: NUMBER_VALUE});
        expect([valuesOf(same, "amount"), linksOf(same)]).toEqual([{variable: "speed"}, linksOf(before)]);
        expect([valuesOf(retyped, "amount"), linksOf(retyped)]).toEqual([{variable: "flag"}, [["tick.then", "print.in"], ["add.value", "print.value"]]]);
    });

    test("a choice without an input pin the node had drops that input's value and links and keeps the rest", () => {
        const state = interopState(), pinsBefore = TEST_PINS["function.call"];
        const linked = {...state, links: [...linksOf(state).map(([from, to]) => [from, to]), ["add.value", "callAdd.points"]]};
        const chosen = withSettingChosen(linked, {nodeId: "callAdd", setting: "function", choice: {value: "other", title: "Call other", pins: CALL_WITHOUT_POINTS}, pinsBefore});
        expect([valuesOf(chosen, "callAdd"), linksOf(chosen).filter(([from, to]) => from.startsWith("callAdd.") || to.startsWith("callAdd."))]).toEqual([{function: "other"}, [["print.then", "callAdd.in"]]]);
    });

    test("choosing a setting on an open graph uses the shown node's pins and is one Set Setting undo step", async () => {
        const fixture = await blueprintFixture();
        await fixture.files.write(GRAPH_PATH, interopText());
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        await editor.whenSettled();
        expect(chooseNodeSetting(editor, "callAdd", "function", {value: "other", title: "Call other", pins: CALL_WITHOUT_POINTS})).toBe(true);
        expect([editor.document!.nodes.find(node => node.id === "callAdd")!.values, editor.undo.history.doneOldestFirst]).toEqual([{function: "other"}, ["Set Setting"]]);
        await editor.undo.undo();
        expect(editor.document!.nodes.find(node => node.id === "callAdd")!.values).toEqual({function: "addPoints", points: 3});
    });
});
