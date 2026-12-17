import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditors, UNSAVED_BLUEPRINT_TITLE} from "./blueprintEditors";
import {setLiteral} from "./blueprintGraphActions";
import {GRAPH_PATH, sampleText} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const OTHER_PATH = "blueprints/other.blueprint.json";
const THIRD_PATH = "blueprints/third.blueprint.json";

async function editorsFixture() {
    const fixture = await blueprintFixture();
    for (const path of [OTHER_PATH, THIRD_PATH]) await fixture.files.write(path, sampleText());
    const editors = new BlueprintEditors(fixture.host);
    let changes = 0;
    editors.onChange(() => changes++);
    return {...fixture, editors, changes: () => changes};
}

describe("the open blueprints", () => {
    test("opening a path opens it once and makes it active, and opening it again only focuses it", async () => {
        const {editors, changes} = await editorsFixture();
        const first = await editors.open(`./${GRAPH_PATH}`);
        await editors.open(OTHER_PATH);
        expect([editors.paths, editors.active?.path]).toEqual([[GRAPH_PATH, OTHER_PATH], OTHER_PATH]);
        expect([await editors.open(GRAPH_PATH), editors.active?.path, editors.paths.length]).toEqual([first, GRAPH_PATH, 2]);
        expect(changes()).toBeGreaterThan(0);
    });

    test("closing a dirty blueprint asks first: cancel keeps it open, Don't save drops it, and the active one moves to a neighbour", async () => {
        const {editors, prompts} = await editorsFixture();
        for (const path of [GRAPH_PATH, OTHER_PATH, THIRD_PATH]) await editors.open(path);
        editors.activate(OTHER_PATH);
        setLiteral(editors.active!, "add", "b", 3);
        prompts.choiceAnswer = undefined;
        expect([await editors.close(OTHER_PATH), editors.paths.length, editors.anyDirty, prompts.askedTitles]).toEqual([false, 3, true, [UNSAVED_BLUEPRINT_TITLE]]);
        prompts.choiceAnswer = "discard";
        expect([await editors.close(OTHER_PATH), editors.paths, editors.active?.path, editors.anyDirty]).toEqual([true, [GRAPH_PATH, THIRD_PATH], THIRD_PATH, false]);
    });

    test("Save in the close prompt saves before closing, and Save All saves every dirty blueprint", async () => {
        const {editors, prompts, files} = await editorsFixture();
        const graph = await editors.open(GRAPH_PATH), other = await editors.open(OTHER_PATH);
        setLiteral(graph, "add", "b", 3);
        setLiteral(other, "add", "b", 4);
        await editors.saveAll();
        expect([editors.anyDirty, files.text(GRAPH_PATH), files.text(OTHER_PATH)]).toEqual([false, graph.text, other.text]);
        setLiteral(graph, "add", "b", 5);
        prompts.choiceAnswer = "save";
        expect([await editors.close(GRAPH_PATH), files.text(GRAPH_PATH)?.includes("\"b\": 5")]).toEqual([true, true]);
    });

    test("a change on disk reaches only the blueprint it names", async () => {
        const {editors, files} = await editorsFixture();
        const graph = await editors.open(GRAPH_PATH), other = await editors.open(OTHER_PATH);
        setLiteral(other, "add", "b", 4);
        await files.write(GRAPH_PATH, sampleText().replace("\"a\": 2", "\"a\": 9"));
        files.announce([GRAPH_PATH]);
        await editors.whenSettled();
        expect([graph.document?.nodes[2].values, other.changedOnDisk, other.dirty]).toEqual([{a: 9}, false, true]);
        editors.dispose();
        files.announce([OTHER_PATH]);
        expect([editors.paths, editors.active]).toEqual([[], undefined]);
    });
});
