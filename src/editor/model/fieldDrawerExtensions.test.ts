import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorExtensions, FieldDrawerFactory} from "../project/editorExtensions";
import type {HttpResponseLike} from "../project/httpFetch";
import {fieldDrawersOf, loadedFieldDrawers} from "./fieldDrawerExtensions";

const BUNDLE_URL = "/api/projects/p1/editor-extensions.js?v=1";
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const NO_BUNDLE = undefined;
const DRAWER_SOURCE = "the source of a module with one drawer";
const OTHER_SOURCE = "the source of a module without the export";
const NO_DRAWER: FieldDrawerFactory = () => {
    throw new Error("not drawn in this test");
};

const MODULES = new Map<string, unknown>([
    [DRAWER_SOURCE, {registerEditorExtensions: (editor: EditorExtensions) => editor.registerFieldDrawer("Gradient", NO_DRAWER)}],
    [OTHER_SOURCE, {drawers: []}],
]);

function textResponse(status: number, text: string): HttpResponseLike {
    return {ok: status === HTTP_OK, status, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

async function loaded(status: number, source: string): Promise<{readonly typeNames: readonly string[], readonly problems: readonly string[], readonly fetched: readonly string[]}> {
    const problems: string[] = [], fetched: string[] = [];
    const fetch = async (url: string): Promise<HttpResponseLike> => {
        fetched.push(url);
        return textResponse(status, source);
    };
    const drawers = await loadedFieldDrawers(BUNDLE_URL, {fetch, reportError: text => problems.push(text), importSource: async text => MODULES.get(text)});
    return {typeNames: [...drawers.keys()], problems, fetched};
}

async function failureOf(register: (editor: EditorExtensions) => void): Promise<string> {
    return await fieldDrawersOf({registerEditorExtensions: register}).then(() => "", (error: Error) => error.message);
}

describe("the editor extensions of a project", () => {
    test("the bundle is fetched and run, and its field drawers are found by type name", async () => {
        expect(await loaded(HTTP_OK, DRAWER_SOURCE)).toEqual({typeNames: ["Gradient"], problems: [], fetched: [BUNDLE_URL]});
        const nothing = await loadedFieldDrawers(NO_BUNDLE, {fetch: () => Promise.reject(new Error("fetched")), reportError: text => {
            throw new Error(text);
        }});
        expect(nothing.size).toBe(0);
    });

    test("a bundle that is missing or registers nothing usable is reported and leaves no drawers", async () => {
        const missing = await loaded(HTTP_NOT_FOUND, "");
        const wrongExport = await loaded(HTTP_OK, OTHER_SOURCE);
        const prefix = "The editor extensions did not load, so the editor runs without them:";
        expect([missing.typeNames, missing.problems]).toEqual([[], [`${prefix} the project server answered ${HTTP_NOT_FOUND}`]]);
        expect([wrongExport.typeNames, wrongExport.problems]).toEqual([[], [`${prefix} the module does not export a registerEditorExtensions(editor) function`]]);
    });

    test("two drawers for one type, or a drawer without a type name, are refused", async () => {
        expect(await failureOf(editor => {
            editor.registerFieldDrawer("Gradient", NO_DRAWER);
            editor.registerFieldDrawer("Gradient", NO_DRAWER);
        })).toBe(`a field drawer for "Gradient" is already registered`);
        expect(await failureOf(editor => editor.registerFieldDrawer("", NO_DRAWER))).toBe("a field drawer needs a non-empty type name");
    });
});
