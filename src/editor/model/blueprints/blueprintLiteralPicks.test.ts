import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditor} from "./blueprintEditor";
import {assetPicksOf, commitLiteralPick, entityPicksOf, linkSelf, NO_PICK, SELF_PICK} from "./blueprintLiteralPicks";
import type {BlueprintLiteralTarget} from "./blueprintLiteralEdits";
import {GRAPH_PATH, HAS_NODE_AT, picksText, TEST_PALETTE} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const SOUND_PATH = "sounds/beep.wav";
const DRAW_SOUND: BlueprintLiteralTarget = {nodeId: "draw", pin: "sound"};
const HAS_ENTITY: BlueprintLiteralTarget = {nodeId: "has", pin: "entity"};

async function opened(): Promise<{editor: BlueprintEditor, reported: () => Promise<void>}> {
    const fixture = await blueprintFixture();
    await fixture.files.write(GRAPH_PATH, picksText());
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    await editor.whenSettled();
    const reported = async (): Promise<void> => {
        fixture.scheduler.runAll();
        await editor.whenSettled();
    };
    return {editor, reported};
}

describe("blueprint literal picks", () => {
    test("an entity input offers None, and Self when the graph's palette has it, and an asset input offers None and the project's files", () => {
        expect([entityPicksOf(TEST_PALETTE), entityPicksOf([])]).toEqual([[NO_PICK, SELF_PICK], [NO_PICK]]);
        expect(assetPicksOf([SOUND_PATH]).map(pick => [pick.kind, pick.label, pick.path])).toEqual([["none", "None", undefined], ["path", SOUND_PATH, SOUND_PATH]]);
    });

    test("a picked file becomes the input's value and None clears it, one undo step each", async () => {
        const {editor} = await opened(), valuesOf = () => editor.document!.nodes.find(node => node.id === "draw")!.values;
        expect(commitLiteralPick(editor, DRAW_SOUND, assetPicksOf([SOUND_PATH])[1])).toBe(true);
        expect(valuesOf()).toEqual({sound: SOUND_PATH});
        expect(commitLiteralPick(editor, DRAW_SOUND, NO_PICK)).toBe(true);
        expect([valuesOf(), editor.undo.history.doneOldestFirst]).toEqual([{}, ["Set Value", "Set Value"]]);
    });

    test("Self adds a Self node left of the entity input, level with its row, and links it in one undo step", async () => {
        const {editor, reported} = await opened();
        expect([linkSelf(editor, DRAW_SOUND), commitLiteralPick(editor, HAS_ENTITY, SELF_PICK)]).toEqual([false, true]);
        await reported();
        const document = editor.document!, self = document.nodes.find(node => node.type === "entity.self")!;
        expect([document.links.at(-1), editor.undo.history.doneOldestFirst]).toEqual([[`${self.id}.entity`, "has.entity"], ["Link Self"]]);
        const layout = editor.layout!, target = layout.byId.get("has")!.pins.find(pin => pin.end.pin === "entity")!, output = layout.byId.get(self.id)!.pins[0];
        expect([output.anchor.y, output.anchor.x < target.anchor.x, layout.byId.get(self.id)!.rect.x + layout.byId.get(self.id)!.rect.width < HAS_NODE_AT[0]]).toEqual([target.anchor.y, true, true]);
        await editor.undo.undo();
        expect([editor.document!.nodes.some(node => node.type === "entity.self"), editor.document!.links.some(link => link[1] === "has.entity")]).toEqual([false, false]);
    });
});
