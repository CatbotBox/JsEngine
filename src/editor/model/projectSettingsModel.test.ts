import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE, validateProjectManifest} from "../../engine/project/projectManifest";
import {DEFAULT_NETWORK_PLAY_SETTINGS} from "../project/editorSettings";
import type {NetworkPlaySettings} from "../project/editorSettings";
import {CachedNetworkPlaySettings} from "../project/networkPlaySettings";
import type {NetworkPlaySettingsBackend, NetworkPlaySettingsStore} from "../project/networkPlaySettings";
import type {GenerateProjectReport} from "../project/projectServerApi";
import type {EditorNoticeLevel} from "./editorSession";
import {RecordingEditorPrompts} from "./editorWorkspaceTestHarness";
import {FILE_CONFLICT_TITLE} from "./fileConflicts";
import type {FileConflictChoice} from "./fileConflicts";
import {inputMapText, withActionRenamed, withNewAction} from "./inputMapDraft";
import type {KeptProjectSettings} from "./keptChanges";
import {networkPlayDraftOf, withNetworkPlayField} from "./networkPlayDraft";
import {projectTreeOf} from "./memoryProjectTree";
import type {MemoryProjectTree} from "./memoryProjectTree";
import {
    DEFAULT_INPUT_MAP_PATH,
    GENERATE_UNAVAILABLE_TEXT,
    generateReportLines,
    inputMapPathOf,
    ProjectSettingsModel,
} from "./projectSettingsModel";

const INPUT_PATH = "assets/controls.asset.json";
const SCENE_PATH = "scenes/main.scene.json";
const SPLASH_IMAGE = "art/logo.png";
const MANIFEST = JSON.stringify({name: "Game", startScene: SCENE_PATH, resources: [{type: "InputMap", path: INPUT_PATH}]}, null, 2) + "\n";
const INPUT_TEXT = inputMapText({fields: {actions: []}, actions: [{name: "jump", bindings: [{kind: "key", key: "Space"}], saved: {}}]});
const CHANGED_MANIFEST = MANIFEST.replace("\"Game\"", "\"Outside\"");
const CHANGED_INPUT_TEXT = inputMapText({fields: {actions: []}, actions: []});
const GENERATED: GenerateProjectReport = {ok: true, written: ["generated/game.ts"], unchanged: ["generated/schemas.ts"], warnings: ["schemas.exclude names Nothing, which matches no type"]};
const TWO_SLOW_CLIENTS: NetworkPlaySettings = {clientCount: 2, oneWayLatencyMs: 50, jitterMs: 12.5, lossFraction: 0.05, retransmitDelayMs: 150};

class MemoryNetworkPlaySettings implements NetworkPlaySettingsBackend {
    private saved: NetworkPlaySettings | undefined;

    public read(): Promise<NetworkPlaySettings | undefined> {
        return Promise.resolve(this.saved);
    }

    public write(settings: NetworkPlaySettings): Promise<NetworkPlaySettings> {
        this.saved = settings;
        return Promise.resolve(settings);
    }
}

interface Harness {
    readonly files: MemoryProjectTree;
    readonly model: ProjectSettingsModel;
    readonly reports: {level: EditorNoticeLevel, text: string}[];
    readonly events: string[];
    readonly prompts: RecordingEditorPrompts;
}

async function opened(
    files: Readonly<Record<string, string>>,
    generate: (() => Promise<GenerateProjectReport>) | null = () => Promise.resolve(GENERATED),
    networkPlay?: NetworkPlaySettingsStore,
    keptOrNone?: KeptProjectSettings,
): Promise<Harness> {
    const memory = projectTreeOf(files);
    const reports: {level: EditorNoticeLevel, text: string}[] = [];
    const events: string[] = [], prompts = new RecordingEditorPrompts();
    const model = new ProjectSettingsModel({
        files: () => memory,
        prompts,
        report: (level, text) => reports.push({level, text}),
        ...(networkPlay === undefined ? {} : {networkPlay}),
        ...(generate === null ? {} : {generate: () => {
            events.push("generate");
            return generate();
        }}),
        manifestSaved: () => {
            events.push("manifestSaved");
            return Promise.resolve();
        },
    }, keptOrNone);
    await model.load();
    return {files: memory, model, reports, events, prompts};
}

function loadedManifest(model: ProjectSettingsModel) {
    const manifest = model.manifest;
    if (manifest?.kind !== "loaded") throw new Error(`the manifest did not load: ${JSON.stringify(manifest)}`);
    return manifest;
}

function loadedInputMap(model: ProjectSettingsModel) {
    const inputMap = model.inputMap;
    if (inputMap.kind !== "loaded") throw new Error(`the input map did not load: ${JSON.stringify(inputMap)}`);
    return inputMap;
}

describe("project settings model", () => {
    test("saving a manifest edit writes the file, tells the editor, runs generate and reports its result", async () => {
        const {files, model, reports, events} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT});
        model.setManifestDraft({...loadedManifest(model).draft, name: "Renamed", keep: ["Enemy"]});
        expect(model.manifestDirty && model.savable).toBe(true);
        expect(await model.save()).toBe(true);
        const written = files.text(PROJECT_MANIFEST_FILE)!;
        const validation = validateProjectManifest(written);
        expect(validation.ok && validation.manifest.name === "Renamed" && validation.manifest.keep?.[0] === "Enemy").toBe(true);
        expect(files.log).toEqual([`write ${PROJECT_MANIFEST_FILE}`]);
        expect(events).toEqual(["manifestSaved", "generate"]);
        expect(reports).toEqual([{level: "info", text: `Saved ${PROJECT_MANIFEST_FILE}`}, ...generateReportLines(GENERATED)]);
        expect(model.dirty).toBe(false);
        expect(loadedManifest(model).savedText).toBe(written);
    });

    test("saving an input map edit writes only the asset and runs no generate", async () => {
        const {files, model, events} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT});
        model.setInputMapDraft(withNewAction(loadedInputMap(model).draft, "fire"));
        expect(model.inputMapDirty).toBe(true);
        expect(await model.save()).toBe(true);
        expect(files.log).toEqual([`write ${INPUT_PATH}`]);
        expect(events).toEqual([]);
        expect(files.text(INPUT_PATH)!.includes("\"fire\"")).toBe(true);
        expect(model.dirty).toBe(false);
    });

    test("a draft with problems cannot be saved and writes nothing", async () => {
        const {files, model} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT});
        model.setManifestDraft({...loadedManifest(model).draft, startScene: "scenes/missing.json"});
        expect(model.savable).toBe(false);
        expect(model.manifestCheck()?.problems.has("startScene")).toBe(true);
        model.setManifestDraft({...loadedManifest(model).draft, startScene: SCENE_PATH});
        model.setInputMapDraft(withActionRenamed(loadedInputMap(model).draft, 0, ""));
        expect(model.savable).toBe(false);
        expect(await model.save()).toBe(false);
        expect(files.log).toEqual([]);
    });

    test("the entry must name a module the project holds", async () => {
        const {model} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, "src/main.ts": ""});
        model.setManifestDraft({...loadedManifest(model).draft, entry: "src/other.ts"});
        expect(model.manifestCheck()?.problems.has("entry")).toBe(true);
        model.setManifestDraft({...loadedManifest(model).draft, entry: "src/main.ts"});
        expect(model.savable).toBe(true);
    });

    test("a project that lists another one inside it can change its settings", async () => {
        const inner = "previews/sparks", {files, model} = await opened({[PROJECT_MANIFEST_FILE]: JSON.stringify({name: "Outer", projects: [inner]})});
        await files.makeDirectory(inner);
        files.otherProjects.add(inner);
        await model.load();
        model.setManifestDraft({...loadedManifest(model).draft, name: "Renamed"});
        expect(await model.save()).toBe(true);
        expect(files.json(PROJECT_MANIFEST_FILE)).toEqual({name: "Renamed", projects: [inner]});
    });

    test("the splash image must be a project image, and a saved splash reopens in its mode with the typed values", async () => {
        const {files, model} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [SPLASH_IMAGE]: ""});
        const draft = loadedManifest(model).draft;
        model.setManifestDraft({...draft, splash: {...draft.splash, mode: "custom", image: "art/missing.png", durationMs: "3000"}});
        expect([model.manifestCheck()?.problems.has("splash.image"), model.savable]).toEqual([true, false]);
        model.setManifestDraft({...draft, splash: {...draft.splash, mode: "custom", image: SPLASH_IMAGE, durationMs: "3000"}});
        expect(await model.save()).toBe(true);
        const validation = validateProjectManifest(files.text(PROJECT_MANIFEST_FILE)!);
        expect(validation.ok && validation.manifest.splash).toEqual({image: SPLASH_IMAGE, durationMs: 3000, skippable: true});
        expect(loadedManifest(model).draft.splash).toEqual({mode: "custom", image: SPLASH_IMAGE, text: "", durationMs: "3000", skippable: true});
        model.setManifestDraft({...loadedManifest(model).draft, splash: {...loadedManifest(model).draft.splash, mode: "off"}});
        expect(await model.save()).toBe(true);
        expect(files.text(PROJECT_MANIFEST_FILE)).toBe(MANIFEST);
    });

    test("without a project server the save says how to generate by hand, and a failed generate is an error", async () => {
        const offline = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST}, null);
        offline.model.setManifestDraft({...loadedManifest(offline.model).draft, name: "Offline"});
        await offline.model.save();
        expect(offline.reports.at(-1)).toEqual({level: "info", text: GENERATE_UNAVAILABLE_TEXT});
        const failing = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST}, () => Promise.reject(new Error("bun crashed")));
        failing.model.setManifestDraft({...loadedManifest(failing.model).draft, name: "Failing"});
        await failing.model.save();
        expect(failing.reports.at(-1)).toEqual({level: "error", text: "jsengine generate failed:\nbun crashed"});
    });

    test("a change on disk reloads a clean document and flags a dirty one", async () => {
        const {files, model} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT});
        files.put(PROJECT_MANIFEST_FILE, MANIFEST.replace("\"Game\"", "\"Outside\""));
        await model.filesChanged([PROJECT_MANIFEST_FILE]);
        expect(loadedManifest(model).draft.name).toBe("Outside");
        expect(model.changedOnDisk.size).toBe(0);
        model.setInputMapDraft(withNewAction(loadedInputMap(model).draft));
        files.put(INPUT_PATH, inputMapText({fields: {actions: []}, actions: []}));
        await model.filesChanged([`./${INPUT_PATH}`]);
        expect(model.changedOnDisk.has("inputMap") && model.inputMapDirty).toBe(true);
        files.put(PROJECT_MANIFEST_FILE, MANIFEST);
        await model.filesChanged([PROJECT_MANIFEST_FILE]);
        expect([loadedManifest(model).draft.name, model.inputMapDirty]).toEqual(["Game", true]);
    });

    async function savedOverChangedFiles(choice: FileConflictChoice | undefined) {
        const harness = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT}), {files, model, prompts} = harness;
        model.setManifestDraft({...loadedManifest(model).draft, name: "Mine"});
        model.setInputMapDraft(withNewAction(loadedInputMap(model).draft, "fire"));
        files.put(PROJECT_MANIFEST_FILE, CHANGED_MANIFEST);
        files.put(INPUT_PATH, CHANGED_INPUT_TEXT);
        prompts.choiceAnswer = choice;
        const saved = await model.save();
        return {...harness, saved};
    }

    test("a save over files that changed on disk asks for each, and overwrites them when told to", async () => {
        const {files, model, prompts, saved} = await savedOverChangedFiles("overwrite");
        expect([saved, model.dirty, model.changedOnDisk.size, prompts.askedTitles]).toEqual([true, false, 0, [FILE_CONFLICT_TITLE, FILE_CONFLICT_TITLE]]);
        expect([files.text(INPUT_PATH)!.includes("\"fire\""), files.text(PROJECT_MANIFEST_FILE)!.includes("\"Mine\"")]).toEqual([true, true]);
        model.setManifestDraft({...loadedManifest(model).draft, name: "Mine again"});
        expect([await model.save(), prompts.askedTitles.length]).toEqual([true, 2]);
    });

    test("reloading theirs drops the changes in that file only, and stops the save", async () => {
        const {files, model, prompts, saved} = await savedOverChangedFiles("reload");
        expect([saved, prompts.askedTitles.length, files.text(INPUT_PATH), files.text(PROJECT_MANIFEST_FILE)]).toEqual([false, 1, CHANGED_INPUT_TEXT, CHANGED_MANIFEST]);
        expect([model.inputMapDirty, loadedInputMap(model).draft.actions.length, loadedManifest(model).draft.name]).toEqual([false, 0, "Mine"]);
        expect([await model.save(), model.dirty, loadedManifest(model).draft.name]).toEqual([false, false, "Outside"]);
    });

    test("cancelling keeps the changes unsaved and says that the file changed", async () => {
        const {files, model, reports, saved} = await savedOverChangedFiles(undefined);
        expect([saved, files.text(INPUT_PATH), files.text(PROJECT_MANIFEST_FILE), files.log]).toEqual([false, CHANGED_INPUT_TEXT, CHANGED_MANIFEST, []]);
        expect([model.inputMapDirty, model.manifestDirty, [...model.changedOnDisk], reports.at(-1)?.level]).toEqual([true, true, ["inputMap"], "info"]);
    });

    test("changes kept over two page reloads still ask before they replace a file that changed in between", async () => {
        const before = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST}), changed = {[PROJECT_MANIFEST_FILE]: CHANGED_MANIFEST};
        before.model.setManifestDraft({...loadedManifest(before.model).draft, name: "Mine"});
        const second = await opened(changed, null, undefined, before.model.changesToKeep());
        const third = await opened(changed, null, undefined, second.model.changesToKeep());
        expect([third.model.changedOnDisk.has("manifest"), await third.model.save(), third.prompts.askedTitles]).toEqual([true, false, [FILE_CONFLICT_TITLE]]);
    });

    test("binding a new input map asks before it replaces a manifest that changed on disk", async () => {
        const unbound = JSON.stringify({name: "Fresh"}), theirs = JSON.stringify({name: "Theirs"});
        const {files, model, prompts} = await opened({[PROJECT_MANIFEST_FILE]: unbound});
        files.put(PROJECT_MANIFEST_FILE, theirs);
        await model.createInputMap();
        expect([prompts.askedTitles, files.text(PROJECT_MANIFEST_FILE), loadedManifest(model).draft.name]).toEqual([[FILE_CONFLICT_TITLE], theirs, "Theirs"]);
    });

    test("an unbound project gets a new input map bound in its manifest, which runs generate", async () => {
        const manifest = JSON.stringify({name: "Fresh"}, null, 2);
        const {files, model, events} = await opened({[PROJECT_MANIFEST_FILE]: manifest});
        expect(model.inputMap.kind).toBe("unbound");
        await model.createInputMap();
        expect(inputMapPathOf(files.text(PROJECT_MANIFEST_FILE)!)).toBe(DEFAULT_INPUT_MAP_PATH);
        expect(files.text(DEFAULT_INPUT_MAP_PATH)).toBe(inputMapText({fields: {actions: []}, actions: []}));
        expect(events).toEqual(["manifestSaved", "generate"]);
        expect(loadedInputMap(model).path).toBe(DEFAULT_INPUT_MAP_PATH);
    });

    test("a bound input map whose file is missing is created where the manifest points, with no manifest change", async () => {
        const {files, model, events} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST});
        expect(model.inputMap).toEqual({kind: "missing", path: INPUT_PATH});
        await model.createInputMap();
        expect(files.log).toEqual([`write ${INPUT_PATH}`]);
        expect(events).toEqual([]);
        expect(loadedInputMap(model).draft.actions.length).toBe(0);
    });

    test("a manifest that is not a JSON object opens broken with the reason", async () => {
        const {model} = await opened({[PROJECT_MANIFEST_FILE]: "[1, 2]"});
        expect(model.manifest?.kind).toBe("broken");
    });

    test("generate results become console lines", () => {
        expect(generateReportLines({ok: true, written: [], unchanged: ["a", "b"], warnings: []})).toEqual([{level: "info", text: "jsengine generate: generated/ is up to date (2 files)"}]);
        expect(generateReportLines(GENERATED).map(line => line.level)).toEqual(["info", "warn"]);
        expect(generateReportLines({ok: false, errors: ["one", "two"]})).toEqual([{level: "error", text: "jsengine generate failed:\none\ntwo"}]);
    });
});

describe("network play settings", () => {
    test("the Network tab's draft saves through the store, reloads clean and refuses values out of range", async () => {
        const memory = new MemoryNetworkPlaySettings();
        const store = new CachedNetworkPlaySettings(memory);
        const {model, files, reports} = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST}, null, store);
        const loaded = model.network;
        if (loaded.kind !== "loaded") throw new Error("the network settings did not load");
        expect(loaded.saved).toEqual(DEFAULT_NETWORK_PLAY_SETTINGS);
        model.setNetworkDraft(withNetworkPlayField(loaded.draft, "clientCount", "5"));
        expect(model.networkDirty).toBe(true);
        expect(model.savable).toBe(false);
        expect(await model.save()).toBe(false);
        model.setNetworkDraft(networkPlayDraftOf(TWO_SLOW_CLIENTS));
        expect(model.savable).toBe(true);
        expect(await model.save()).toBe(true);
        expect(files.log).toEqual([]);
        expect(model.dirty).toBe(false);
        expect(reports.at(-1)?.level).toBe("info");
        expect(await store.load()).toEqual(TWO_SLOW_CLIENTS);
        const reopened = await opened({[PROJECT_MANIFEST_FILE]: MANIFEST}, null, new CachedNetworkPlaySettings(memory));
        expect(reopened.model.network).toEqual({kind: "loaded", saved: TWO_SLOW_CLIENTS, draft: networkPlayDraftOf(TWO_SLOW_CLIENTS)});
        expect(reopened.model.dirty).toBe(false);
    });

    test("unsaved settings kept for a reload come back as unsaved once the files are read, and one that no longer fits says so", async () => {
        const files = {[PROJECT_MANIFEST_FILE]: MANIFEST, [INPUT_PATH]: INPUT_TEXT}, {model} = await opened(files);
        expect(model.changesToKeep()).toBe(undefined);
        model.setManifestDraft({...loadedManifest(model).draft, name: "Renamed"});
        const nameOnly = model.changesToKeep();
        model.setInputMapDraft(withActionRenamed(loadedInputMap(model).draft, 0, "leap"));
        const both = JSON.parse(JSON.stringify(model.changesToKeep())) as KeptProjectSettings;
        const restored = await opened(files, null, undefined, both);
        expect([loadedManifest(restored.model).draft.name, restored.model.manifestDirty, restored.model.inputMapDirty, restored.reports]).toEqual(["Renamed", true, true, []]);
        expect(restored.model.changesToKeep()).toEqual(model.changesToKeep());
        const {[INPUT_PATH]: _removed, ...withoutInputMap} = files, partly = await opened(withoutInputMap, null, undefined, both);
        expect([partly.model.changesToKeep(), partly.reports.map(report => report.level)]).toEqual([nameOnly, ["warn"]]);
    });
});
