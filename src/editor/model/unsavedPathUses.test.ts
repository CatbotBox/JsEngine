import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {BlueprintEditors} from "./blueprints/blueprintEditors";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import type {EditorWorkspace} from "./editorWorkspace";
import type {KeptProjectSettings, KeptSceneTab, KeptText} from "./keptChanges";
import {documentsLosingSteps, unsavedUsersOf} from "./unsavedPathUses";
import type {OpenDocuments} from "./unsavedPathUses";

const IMAGE = "art/hero.png";
const OTHER = "art/other.png";
const FILES = new Set([IMAGE]);
const NOTHING_ON_DISK = new Set<string>();
const NAMES_IMAGE = `{"image": "${IMAGE}"}`;
const NAMES_OTHER = `{"image": "${OTHER}"}`;

interface Unsaved {
    readonly sceneTabs?: readonly KeptSceneTab[] | "unread";
    readonly blueprints?: readonly KeptText[];
    readonly dataAssets?: readonly KeptText[];
    readonly settings?: KeptProjectSettings;
}

function documentsOf({sceneTabs = [], blueprints = [], dataAssets = [], settings}: Unsaved): OpenDocuments {
    const nothing = async (): Promise<void> => undefined;
    const workspace = {scenes: {markShownEdits: nothing, readEdits: nothing, changesToKeep: () => sceneTabs === "unread" ? undefined : sceneTabs}} as unknown as EditorWorkspace;
    return {
        changed: () => ({
            workspace,
            blueprints: {changesToKeep: () => blueprints} as unknown as BlueprintEditors,
            dataAssets: {changesToKeep: () => dataAssets} as unknown as DataAssetsPanel,
            code: undefined,
            settings: {changesToKeep: () => settings},
        }),
        saveAll: nothing,
    };
}

function sceneTab(kind: KeptSceneTab["kind"], path: string | null, sceneTextOrNone?: string): KeptSceneTab {
    return {kind, shown: false, scenes: [{path, loaded: true, active: true, ...sceneTextOrNone === undefined ? {} : {changes: {sceneText: sceneTextOrNone}}}]};
}

async function namesIn(unsaved: Unsaved, usingPaths: ReadonlySet<string> = NOTHING_ON_DISK): Promise<string[]> {
    return (await unsavedUsersOf(documentsOf(unsaved), FILES, usingPaths)).map(({name}) => name);
}

describe("unsaved documents that use a file", () => {
    test("scenes, prefabs, unnamed scenes, blueprints, data assets with their schemas, and the project settings count when their unsaved text names it", async () => {
        const manifest = {path: PROJECT_MANIFEST_FILE, baseVersion: "1", draft: {name: "Game", icon: IMAGE}} as unknown as KeptProjectSettings["manifest"];
        expect(await namesIn({
            sceneTabs: [sceneTab("scene", "a.scene.json", NAMES_IMAGE), sceneTab("prefab", "a.prefab.json", NAMES_IMAGE), sceneTab("scene", null, NAMES_IMAGE), sceneTab("scene", "b.scene.json", NAMES_OTHER), sceneTab("scene", "c.scene.json")],
            blueprints: [{path: "a.blueprint.json", text: NAMES_IMAGE}, {path: "b.blueprint.json", text: NAMES_OTHER}],
            dataAssets: [{path: "a.asset.json", text: NAMES_IMAGE}, {path: "b.asset.json", text: NAMES_OTHER}],
            settings: {manifest},
        })).toEqual(["a.scene.json", "a.prefab.json", "Untitled", "a.blueprint.json", "a.asset.json", "the project settings"]);
    });

    test("one whose file on the disk uses it counts too, since that file is rewritten", async () => {
        expect(await namesIn({dataAssets: [{path: "a.asset.json", text: NAMES_OTHER}, {path: "b.asset.json", text: NAMES_OTHER}]}, new Set(["b.asset.json", "c.asset.json"]))).toEqual(["b.asset.json"]);
    });

    test("edits that cannot be read are never taken for none", async () => {
        expect(await namesIn({sceneTabs: "unread"}).catch(error => (error as Error).message)).toBe("the unsaved changes could not be read; save them first");
    });

    test("tabs and graphs lose undo steps when one of their files is written and they have steps", () => {
        const tab = (name: string, path: string | null, hasSceneSteps: boolean) => ({name, history: {undo: {hasSceneSteps}}, loadedScenes: () => [{path}]});
        const graph = (canUndo: boolean) => ({undo: {canUndo}}), graphs = new Map([["a.blueprint.json", graph(true)], ["b.blueprint.json", graph(false)], ["c.blueprint.json", graph(true)]]);
        const workspace = {scenes: {tabs: {tabs: [tab("a", "a.scene.json", true), tab("b", "b.scene.json", false), tab("c", "c.scene.json", true), tab("Untitled", null, true)]}}} as unknown as EditorWorkspace;
        const blueprints = {paths: [...graphs.keys()], editorOf: (path: string) => graphs.get(path)} as unknown as BlueprintEditors;
        const documents: OpenDocuments = {changed: () => ({workspace, blueprints, dataAssets: undefined, code: undefined, settings: undefined}), saveAll: async () => undefined};
        expect(documentsLosingSteps(documents, ["a.scene.json", "b.scene.json", "a.blueprint.json", "b.blueprint.json"])).toEqual(["a", "a.blueprint.json"]);
    });
});
