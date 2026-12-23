import {describe, expect, test} from "../../engine/testing/harness";
import {isMoveFilesRequest, movedPath, plannedUpdates, reversedMoves, UsesChangedError} from "./projectFileMoves";
import type {MoveFilesRequest, PlannedUpdate} from "./projectFileMoves";
import type {ProjectFileContents} from "./projectFileUses";
import {projectFileVersionOf} from "./projectFileVersions";

const CUBE = "models/cube.obj";
const BOX = "models/box.obj";
const SCENE = "scenes/main.scene.json";
const RENAME = [{from: CUBE, to: BOX}];

function contentsOf(texts: Readonly<Record<string, string>>): ProjectFileContents[] {
    return Object.entries(texts).map(([path, text]) => ({path, contents: new TextEncoder().encode(text)}));
}

function textAfter({after}: PlannedUpdate): string {
    return new TextDecoder("utf-8", {ignoreBOM: true}).decode(after);
}

async function planned(texts: Readonly<Record<string, string>>, request: MoveFilesRequest): Promise<PlannedUpdate[]> {
    return await plannedUpdates([CUBE, "models/car/car.glb", ...Object.keys(texts)], contentsOf(texts), request);
}

describe("the files a rename updates", () => {
    test("only the quoted path is replaced, as a value or a key; spaces, line ends, a byte order mark and escapes elsewhere stay", async () => {
        const text = `\uFEFF{\r\n  "mesh" : "${CUBE}",\t"sizes": {"${CUBE}": 1.50},\r\n "note": "\\u0041 ${CUBE}", "escaped": "models\\/cube.obj"\r\n}\r\n`;
        const [update, ...others] = await planned({[SCENE]: text, "scripts/a.ts": `"${CUBE}"`, "levels/one.json": `"${CUBE}"`}, {moves: RENAME, updates: {}});
        expect(others).toEqual([]);
        expect(textAfter(update)).toBe(text.replace(`"${CUBE}"`, `"${BOX}"`).replace(`"${CUBE}"`, `"${BOX}"`).replace("\"models\\/cube.obj\"", `"${BOX}"`));
        expect(update.updated).toEqual({path: SCENE, version: await projectFileVersionOf(update.after), alreadyNamed: []});
    });

    test("nothing is updated without being asked for", async () => {
        expect(await planned({[SCENE]: `"${CUBE}"`}, {moves: RENAME})).toEqual([]);
    });

    test("a folder's files are followed one by one, also in files that move with it", async () => {
        const prefab = "models/car/car.prefab.json", moves = [{from: "models/car", to: "vehicles/car"}];
        const updates = await planned({[prefab]: "[\"models/car/car.glb\", \"models/car\", \"models/cart.glb\"]", [SCENE]: `"${prefab}"`}, {moves, updates: {}});
        expect(updates.map(update => [update.path, update.updated.path, textAfter(update)])).toEqual([
            [prefab, "vehicles/car/car.prefab.json", "[\"vehicles/car/car.glb\", \"models/car\", \"models/cart.glb\"]"],
            [SCENE, SCENE, "\"vehicles/car/car.prefab.json\""],
        ]);
        expect([movedPath("models/car/car.glb", moves), movedPath("models/cart.glb", moves), reversedMoves([...moves, ...RENAME])]).toEqual(["vehicles/car/car.glb", "models/cart.glb", [{from: BOX, to: CUBE}, {from: "vehicles/car", to: "models/car"}]]);
    });

    test("places that named the new path before are remembered, and the way back leaves them alone while the file is as it was left", async () => {
        const text = `["${BOX}", "${CUBE}", "${BOX}", "${CUBE}"]`;
        const [there] = await planned({[SCENE]: text}, {moves: RENAME, updates: {}});
        expect([textAfter(there), there.updated.alreadyNamed]).toEqual([`["${BOX}", "${BOX}", "${BOX}", "${BOX}"]`, [0, 2]]);

        const back: MoveFilesRequest = {moves: reversedMoves(RENAME), updates: {left: [there.updated]}};
        const [returned] = await plannedUpdates([BOX, SCENE], [{path: SCENE, contents: there.after}], back);
        expect(textAfter(returned)).toBe(text);
        const [again] = await planned({[SCENE]: textAfter(returned)}, {moves: RENAME, updates: {left: [returned.updated]}});
        expect(textAfter(again)).toBe(textAfter(there));

        const [edited] = await plannedUpdates([BOX, SCENE], contentsOf({[SCENE]: `${textAfter(there)} `}), back);
        expect(textAfter(edited)).toBe(`["${CUBE}", "${CUBE}", "${CUBE}", "${CUBE}"] `);
    });

    test("a file that changed, appeared or stopped using the path since it was searched refuses the rename and is named", async () => {
        const texts = {[SCENE]: `"${CUBE}"`}, version = await projectFileVersionOf(texts[SCENE]);
        const refusal = async (expectedOrAny: readonly {path: string, version: string}[], found: Readonly<Record<string, string>> = texts): Promise<unknown> => await planned(found, {moves: RENAME, updates: {expectedOrAny}}).then(updates => updates.length, error => [error instanceof UsesChangedError, error.message]);
        const problemWith = (path: string): unknown => [true, `${path} changed in the meantime; nothing was renamed or moved`];
        expect(await refusal([{path: SCENE, version}])).toBe(1);
        expect(await refusal([{path: SCENE, version: await projectFileVersionOf("older")}])).toEqual(problemWith(SCENE));
        expect(await refusal([])).toEqual(problemWith(SCENE));
        expect(await refusal([{path: SCENE, version}], {[SCENE]: "\"\""})).toEqual(problemWith(SCENE));
    });

    test("a request needs at least one move, and lists of versioned files", () => {
        const file = {path: SCENE, version: "1"}, moves = RENAME;
        expect([{moves}, {moves, updates: {}}, {moves, updates: {expectedOrAny: [file], left: [{...file, alreadyNamed: []}]}}].map(isMoveFilesRequest)).toEqual([true, true, true]);
        expect([{}, {moves: []}, {moves: [{from: CUBE}]}, {moves, updates: null}, {moves, updates: {expectedOrAny: [SCENE]}}, {moves, updates: {left: [file]}}].map(isMoveFilesRequest)).toEqual([false, false, false, false, false, false]);
    });
});
