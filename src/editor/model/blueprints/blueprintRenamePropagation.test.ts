import {describe, expect, test} from "../../../engine/testing/harness";
import {blueprintJsonText, blueprintJsonOf} from "../../../engine/blueprints/blueprintFile";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {renameEvent} from "./blueprintFunctionActions";
import {BlueprintEditors} from "./blueprintEditors";
import {renameVariable, setLiteral} from "./blueprintGraphActions";
import {renameComponent} from "./blueprintGraphSettingActions";
import {nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {allNodesOf} from "./blueprintPinEdits";
import {UPDATE_REFERENCES_LABEL} from "./blueprintRenamePropagation";
import {moverUserState, moverUserText, SECOND_USER_PATH, USER_PATH} from "./blueprintRenameTestGraph";
import {GRAPH_PATH, interopText} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

function raised(state: BlueprintState | undefined): unknown {
    return nodeValuesOf(allNodesOf(state!).find(node => node.id === "raiseScored")!).event;
}

async function renameFixture() {
    const fixture = await blueprintFixture();
    await fixture.files.write(GRAPH_PATH, interopText());
    for (const path of [USER_PATH, SECOND_USER_PATH]) await fixture.files.write(path, moverUserText());
    const editors = new BlueprintEditors(fixture.host);
    const open = await editors.open(USER_PATH), graph = await editors.open(GRAPH_PATH);
    return {...fixture, editors, open, graph};
}

describe("renames reaching other blueprints on save", () => {
    test("saving a renamed event edits the open blueprint that raises it as one undo step and rewrites the closed one on disk", async () => {
        const {files, notices, editors, open, graph} = await renameFixture();
        renameEvent(graph, "scored", "hit");
        expect([raised(open.fileState), files.text(SECOND_USER_PATH)?.includes("Mover.scored")]).toEqual(["Mover.scored", true]);
        expect(await graph.save()).toBe(true);
        expect([raised(open.fileState), open.dirty, open.undo.depth, open.undo.undoLabel, files.text(USER_PATH)]).toEqual(["Mover.hit", true, 1, UPDATE_REFERENCES_LABEL, moverUserText()]);
        expect(files.text(SECOND_USER_PATH)).toBe(moverUserText().replaceAll("Mover.scored", "Mover.hit"));
        expect(notices.at(-1)).toBe(`info: Updated the names ${GRAPH_PATH} changed in ${SECOND_USER_PATH}, ${USER_PATH}. Still to be saved: ${USER_PATH}`);
        editors.dispose();
    });

    test("undoing the rename and saving again renames the references back", async () => {
        const {files, editors, open, graph} = await renameFixture();
        renameEvent(graph, "scored", "hit");
        await graph.save();
        await graph.undo.undo();
        await graph.save();
        expect([raised(open.fileState), open.undo.depth, files.text(SECOND_USER_PATH)]).toEqual(["Mover.scored", 2, moverUserText()]);
        editors.dispose();
    });

    test("a save that renames nothing leaves the other blueprints alone", async () => {
        const {files, notices, editors, open, graph} = await renameFixture();
        setLiteral(graph, "add", "b", 3);
        await graph.save();
        expect([open.dirty, open.undo.depth, files.text(SECOND_USER_PATH), notices.some(notice => notice.includes("Updated the names"))]).toEqual([false, 0, moverUserText(), false]);
        editors.dispose();
    });

    test("saving a renamed variable renames the other blueprints' field references to it", async () => {
        const {files, editors, open, graph} = await renameFixture();
        renameVariable(graph, "amount", "speed");
        await graph.save();
        expect(nodeValuesOf(allNodesOf(open.fileState!).find(node => node.id === "readAmount")!)).toEqual({field: "Mover.speed"});
        expect(files.text(SECOND_USER_PATH)).toBe(moverUserText().replace("Mover.amount", "Mover.speed"));
        editors.dispose();
    });

    test("saving a renamed component renames it in the other blueprints' requires and its system in their after and before lists", async () => {
        const {files, editors, open, graph} = await renameFixture();
        const user = moverUserState(), component = user.component as SceneJsonObject, settings = user.settings as SceneJsonObject;
        await files.write(SECOND_USER_PATH, blueprintJsonText({...user, component: {...component, requires: ["Mover", "LocalPosition"]}, settings: {...settings, before: ["MoverSystem"]}}));
        renameComponent(graph, "Walker");
        await graph.save();
        const closed = blueprintJsonOf(files.text(SECOND_USER_PATH)!, SECOND_USER_PATH), closedSettings = closed.settings as SceneJsonObject;
        expect([(closed.component as SceneJsonObject).requires, closedSettings.after, closedSettings.before, open.document?.settings.after]).toEqual([
            ["Walker", "LocalPosition"], ["WalkerSystem", "InputSystem"], ["WalkerSystem"], ["WalkerSystem", "InputSystem"],
        ]);
        editors.dispose();
    });

    test("Save All saves again a blueprint that a save made dirty after its turn had passed", async () => {
        const {files, editors, open, graph} = await renameFixture();
        expect(editors.paths).toEqual([USER_PATH, GRAPH_PATH]);
        renameEvent(graph, "scored", "hit");
        await editors.saveAll();
        expect([editors.anyDirty, open.undo.depth, files.text(USER_PATH)]).toEqual([false, 1, open.text]);
        expect(files.text(USER_PATH)?.includes("Mover.hit")).toBe(true);
        editors.dispose();
    });
});
