import {errorText} from "../../../engine/debugging/errorText";
import {describe, expect, test} from "../../../engine/testing/harness";
import {blueprintJsonText} from "../../../engine/blueprints/blueprintFile";
import {PROJECT_MANIFEST_FILE} from "../../../engine/project/projectManifest";
import {dataAssetText} from "../dataAssetDrafts";
import {undoStackOver} from "../projectFilesTestHarness";
import {authorSchemaEdit} from "../schemaAuthoring";
import type {SchemaAuthoringHost} from "../schemaAuthoring";
import {renameSchemaField} from "../schemaEdits";
import {SCHEMA_ROOT} from "../schemaStructs";
import type {SchemaStructPath} from "../schemaStructs";
import {BlueprintEditors} from "./blueprintEditors";
import {nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {setLiteral} from "./blueprintGraphActions";
import {allNodesOf} from "./blueprintPinEdits";
import {UPDATE_REFERENCES_LABEL} from "./blueprintRenamePropagation";
import {moverUserState, SECOND_USER_PATH, USER_PATH} from "./blueprintRenameTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const SCORE_PATH = "assets/score.asset.json";
const UNBOUND_PATH = "assets/otherScore.asset.json";
const SCRIPT_PATH = "scripts/score.ts";
const SCRIPT_TEXT = 'export const field = "Score.points";\n';
const SCORE_TEXT = dataAssetText({type: "Score", schema: {points: "number", best: {points: "number"}}}, {points: 3, best: {points: 7}});
const ADDED_VALUE = 9;
const RESOURCE_NODE_TYPES = ["resource.get", "resource.set", "resource.add", "resource.changed"];

function scoreUserText(field: string): string {
    const state = moverUserState(), nodes = RESOURCE_NODE_TYPES.map((type, row) => ({id: `score${row}`, type, at: [960, row * 160], values: {field}}));
    return blueprintJsonText({...state, nodes: [...allNodesOf({...state, functions: []}), ...nodes]} as BlueprintState);
}

function scoreFields(state: BlueprintState | undefined): unknown[] {
    return allNodesOf(state!).filter(node => RESOURCE_NODE_TYPES.includes(String(node.type))).map(node => nodeValuesOf(node).field);
}

function fourTimes(field: string): string[] {
    return RESOURCE_NODE_TYPES.map(() => field);
}

async function scoreFixture() {
    const fixture = await blueprintFixture(), {files, notices} = fixture;
    await files.write(PROJECT_MANIFEST_FILE, JSON.stringify({name: "Score", resources: [{type: "Score", path: SCORE_PATH}]}));
    for (const path of [SCORE_PATH, UNBOUND_PATH]) await files.write(path, SCORE_TEXT);
    await files.write(SCRIPT_PATH, SCRIPT_TEXT);
    for (const path of [USER_PATH, SECOND_USER_PATH]) await files.write(path, scoreUserText("Score.points"));
    const editors = new BlueprintEditors(fixture.host), history = undoStackOver(files);
    const host: SchemaAuthoringHost = {files, record: command => history.push(command), notice: (level, text) => notices.push(`${level}: ${text}`), run: work => work()};
    const open = await editors.open(USER_PATH);
    const rename = (path: string, at: SchemaStructPath) => authorSchemaEdit(host, path, "Rename points", renameSchemaField(at, "points", "total"), editors);
    return {...fixture, editors, history, open, rename};
}

describe("a renamed field of a resource", () => {
    test("is renamed in the open blueprint beside its unsaved edits and in the closed one on disk, and scripts stay as they are", async () => {
        const {files, notices, editors, open, rename} = await scoreFixture();
        setLiteral(open, "add", "b", ADDED_VALUE);
        await rename(SCORE_PATH, SCHEMA_ROOT);
        expect(scoreFields(open.fileState)).toEqual(fourTimes("Score.total"));
        expect([nodeValuesOf(allNodesOf(open.fileState!).find(node => node.id === "add")!).b, open.dirty, open.undo.undoLabel]).toEqual([ADDED_VALUE, true, UPDATE_REFERENCES_LABEL]);
        expect([files.text(USER_PATH), files.text(SECOND_USER_PATH), files.text(SCRIPT_PATH)]).toEqual([scoreUserText("Score.points"), scoreUserText("Score.total"), SCRIPT_TEXT]);
        expect(notices.at(-1)).toBe(`info: Updated the names ${SCORE_PATH} changed in ${SECOND_USER_PATH}, ${USER_PATH}. Still to be saved: ${USER_PATH}`);
        editors.dispose();
    });

    test("is one undo step that renames the blueprints back, and redo renames them again", async () => {
        const {files, editors, history, open, rename} = await scoreFixture();
        setLiteral(open, "add", "b", ADDED_VALUE);
        await rename(SCORE_PATH, SCHEMA_ROOT);
        await open.save();
        expect(history.depth).toBe(1);
        await history.undo();
        expect([files.text(SCORE_PATH), files.text(SECOND_USER_PATH), scoreFields(open.fileState)]).toEqual([SCORE_TEXT, scoreUserText("Score.points"), fourTimes("Score.points")]);
        expect(nodeValuesOf(allNodesOf(open.fileState!).find(node => node.id === "add")!).b).toBe(ADDED_VALUE);
        await history.redo();
        expect([files.text(SECOND_USER_PATH), scoreFields(open.fileState)]).toEqual([scoreUserText("Score.total"), fourTimes("Score.total")]);
        editors.dispose();
    });

    test("saves an open blueprint that had no unsaved edits, and saves it again after the undo and the redo", async () => {
        const {files, notices, editors, history, open, rename} = await scoreFixture();
        const expectSaved = (field: string) => expect([scoreFields(open.fileState), open.dirty, files.text(USER_PATH), files.text(SECOND_USER_PATH)]).toEqual([fourTimes(field), false, scoreUserText(field), scoreUserText(field)]);
        await rename(SCORE_PATH, SCHEMA_ROOT);
        expectSaved("Score.total");
        expect(notices.at(-1)).toBe(`info: Updated the names ${SCORE_PATH} changed in ${SECOND_USER_PATH}, ${USER_PATH}`);
        await history.undo();
        expectSaved("Score.points");
        await history.redo();
        expectSaved("Score.total");
        editors.dispose();
    });

    test("keeps an open blueprint unsaved when it cannot be saved, says so, and its undo leaves the editor as the file", async () => {
        const {files, notices, prompts, editors, history, open, rename} = await scoreFixture();
        const write = files.write.bind(files);
        files.write = (path, contents, version) => path === USER_PATH ? Promise.reject(new Error("the disk is full")) : write(path, contents, version);
        await rename(SCORE_PATH, SCHEMA_ROOT);
        expect([scoreFields(open.fileState), open.dirty, files.text(USER_PATH), prompts.askedTitles]).toEqual([fourTimes("Score.total"), true, scoreUserText("Score.points"), []]);
        expect(notices.slice(-2)).toEqual([`error: ${USER_PATH} was not saved: the disk is full`, `info: Updated the names ${SCORE_PATH} changed in ${SECOND_USER_PATH}, ${USER_PATH}. Still to be saved: ${USER_PATH}`]);
        await history.undo();
        expect([scoreFields(open.fileState), open.dirty]).toEqual([fourTimes("Score.points"), false]);
        editors.dispose();
    });

    test("leaves the blueprints alone when its undo is refused because the resource changed since", async () => {
        const {files, editors, history, rename} = await scoreFixture();
        await rename(SCORE_PATH, SCHEMA_ROOT);
        await files.write(SCORE_PATH, SCORE_TEXT);
        expect(String(await history.undo().catch(errorText)).includes("changed since this step")).toBe(true);
        expect(files.text(SECOND_USER_PATH)).toBe(scoreUserText("Score.total"));
        editors.dispose();
    });

    test("inside a struct, or in a file the project does not bind, changes no blueprint", async () => {
        const {files, editors, open, rename} = await scoreFixture();
        await rename(SCORE_PATH, {keys: ["best"]});
        await rename(UNBOUND_PATH, SCHEMA_ROOT);
        expect([files.text(SECOND_USER_PATH), open.dirty]).toEqual([scoreUserText("Score.points"), false]);
        editors.dispose();
    });
});
