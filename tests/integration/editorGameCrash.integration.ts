import {appendFileSync, readFileSync, writeFileSync} from "fs";
import {join, resolve} from "path";
import {MemoryPlatform} from "../../src/engine/testing";
import type {ProjectServer} from "../../src/editor/desktop";
import {InspectorTestWorld} from "../../src/editor/app/scripts/inspectorTestHarness";
import {LONG_REQUEST_AFTERMATH_MS} from "../../src/editor/model/editorClient";
import type {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {STASH_AFTER_QUIET_MS} from "../../src/editor/model/stashRefresh";
import {REPEATED_FAILURE_MS} from "../../src/editor/model/worldRestarts";
import {copyProjectSources, createBuildingProjectServer, ServedProjectSession, withServedProject} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {sleep, waitUntil} from "../support/waiting";

const ROOT = resolve(__dirname, "..", "..");
const SOURCE_PROJECT = join(ROOT, "demo", "widgets");
const FIXTURE_PREFIX = "editorGameCrash-";
const EDITED_SCRIPT = join("scripts", "galleryConsole.ts");
const CRASH_SCRIPT = join("scripts", "crashSwitch.ts");
const SCENE = "scenes/other.scene.json";
const SCENE_TEXT = JSON.stringify({format: "jsengine-scene", version: 3, entities: [{id: 1, name: "Root", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}]});
const PROJECT_WORLD_BACKEND = "pixels";
const VIEW_WIDTH_PX = 64;
const VIEW_HEIGHT_PX = 48;
const FRAME_INTERVAL_MS = 30;
const LOAD_TIMEOUT_MS = 180_000;
const RESTART_TIMEOUT_MS = 60_000;
const ANSWER_TIMEOUT_MS = 10_000;
const STASHED_MS = STASH_AFTER_QUIET_MS + 500;
const THROWN_LATER = "thrown later by crashSwitch";
const THROWN_IN_SYSTEM = "thrown in onUpdate";
const HANG_TEXT = "did not answer for 10 s; CrashSwitchSystem was running";
const WORKER_ENDED_TEXT = "the game code ended its own worker";

enum CrashMode {
    None,
    ThrowsLater,
    EndsWorker,
    LoopsForever,
    ThrowsInSystem,
}

const CRASH_SCRIPT_SOURCE = `import {Component} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";

export class CrashSwitch extends Component {
    public mode = ${CrashMode.None};
}

export class CrashSwitchSystem extends GallerySystem {
    private readonly _switches = this.createEntityQuery([CrashSwitch]);

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    onUpdate(): void {
        this._switches.stream({write: {item: CrashSwitch}}).consume(({item}) => {
            const mode = item.mode;
            if (mode !== ${CrashMode.LoopsForever}) item.mode = ${CrashMode.None};
            if (mode === ${CrashMode.ThrowsLater}) setTimeout(() => {
                throw new Error("${THROWN_LATER}");
            }, 0);
            if (mode === ${CrashMode.EndsWorker}) (globalThis as unknown as {process: {exit(code: number): void}}).process.exit(0);
            if (mode === ${CrashMode.LoopsForever}) while (true) Math.random();
            if (mode === ${CrashMode.ThrowsInSystem}) throw new Error("${THROWN_IN_SYSTEM}");
        });
    }
}
`;

function copyProject(folder: string): void {
    copyProjectSources(SOURCE_PROJECT, folder);
    writeFileSync(join(folder, CRASH_SCRIPT), CRASH_SCRIPT_SOURCE);
    writeFileSync(join(folder, SCENE), SCENE_TEXT);
}

function rootName(workspace: EditorWorkspace): string | undefined {
    return workspace.entities.find(entity => entity.name?.startsWith("Root") === true)?.name ?? undefined;
}

class CrashingEditor {
    public constructor(public readonly folder: string, public readonly served: ServedProjectSession, public readonly workspace: EditorWorkspace, private readonly consoleTexts: () => string[]) {
    }

    public get workerCount(): number {
        return this.served.workers.spawned.length;
    }

    public async renameRoot(name: string): Promise<void> {
        const root = this.workspace.entities.find(entity => entity.name === rootName(this.workspace));
        if (root !== undefined) await this.workspace.rename(root.entity, name);
        await sleep(STASHED_MS);
    }

    public async crash(mode: CrashMode): Promise<void> {
        const root = this.workspace.entities.find(entity => entity.name === rootName(this.workspace));
        if (root !== undefined) await this.workspace.addComponent([root.entity], "CrashSwitch", {mode});
    }

    public rootBecomes(name: string): Promise<boolean> {
        return waitUntil(() => rootName(this.workspace) === name, ANSWER_TIMEOUT_MS);
    }

    public reported(text: string): Promise<boolean> {
        return waitUntil(() => this.consoleTexts().some(shown => shown.includes(text)), ANSWER_TIMEOUT_MS);
    }

    public startedAgain(workersBefore: number): Promise<boolean> {
        return waitUntil(() => this.workerCount === workersBefore + 1 && this.served.session.running && this.workspace.status.text.includes("started again"), RESTART_TIMEOUT_MS);
    }

    public async savedRootName(): Promise<string | undefined> {
        const saved = await this.workspace.scenes.save();
        const {entities} = JSON.parse(readFileSync(join(this.folder, SCENE), "utf8")) as {entities: readonly {name: string}[]};
        return saved ? entities[0].name : undefined;
    }
}

async function verifyErrorsThatGoOn(editor: CrashingEditor): Promise<void> {
    await editor.renameRoot("Root 1");
    for (const [mode, text] of [[CrashMode.ThrowsLater, THROWN_LATER], [CrashMode.ThrowsInSystem, THROWN_IN_SYSTEM]] as const) {
        await editor.crash(mode);
        expect(await editor.reported(text), `an error ${text} is shown in the console`);
        await editor.workspace.undoLast();
    }
    expect(editor.workerCount === 1 && await editor.savedRootName() === "Root 1", "after both errors the same game goes on and the unsaved edit is saved");
}

async function verifyRestart(editor: CrashingEditor, mode: CrashMode, unsavedName: string, reason: string): Promise<void> {
    const {workspace} = editor;
    await editor.renameRoot(unsavedName);
    const workers = editor.workerCount, earlierName = "Root 1";
    await editor.crash(mode);
    const restarted = await editor.startedAgain(workers);
    expect(restarted && await editor.reported(reason), `the game is started again by itself and the console says why: ${reason} (${JSON.stringify(editor.served.lines.slice(-4))})`);
    expect(rootName(workspace) === unsavedName, `the scene has its unsaved edit again (${rootName(workspace)}; ${workspace.status.text})`);
    await workspace.undoLast();
    const undone = await editor.rootBecomes(earlierName);
    await workspace.redoLast();
    const redone = await editor.rootBecomes(unsavedName);
    expect(undone && redone, `undo and redo still work (undone ${undone}, redone ${redone}, ${rootName(workspace)})`);
    const saved = await editor.savedRootName();
    expect(saved === unsavedName, `saving writes the scene with the edit (${saved})`);
    await editor.renameRoot(earlierName);
}

async function verifyRebuildWhileHanging(editor: CrashingEditor): Promise<void> {
    await editor.renameRoot("Root 4");
    const workers = editor.workerCount;
    await editor.crash(CrashMode.LoopsForever);
    appendFileSync(join(editor.folder, EDITED_SCRIPT), "\n");
    const answers = await waitUntil(() => editor.workerCount === workers + 2 && editor.served.session.running && editor.workspace.status.text.includes("started again"), RESTART_TIMEOUT_MS);
    const saved = await editor.savedRootName();
    expect(answers && saved === "Root 4", `new game code replaces a game that hangs, with the unsaved edit (${saved}; ${JSON.stringify(editor.served.lines.slice(-4))})`);
}

async function verifyCrashes(server: ProjectServer, folder: string): Promise<void> {
    const inspector = new InspectorTestWorld(new MemoryPlatform()), project = inspector.project;
    const served = new ServedProjectSession(server, folder, PROJECT_WORLD_BACKEND, project), {session, lines} = served;
    const frames = setInterval(() => session.frames.frameShown(), FRAME_INTERVAL_MS);
    try {
        await session.open();
        const opened = await waitUntil(() => (project.workspace?.entities.length ?? 0) > 0, LOAD_TIMEOUT_MS);
        const workspace = project.workspace;
        expect(opened && workspace !== undefined, `the project opens (${JSON.stringify(lines)})`);
        if (!opened || workspace === undefined) return;
        await project.workspaceHost.whenSettled();
        session.frames.show(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
        await workspace.scenes.openScene(SCENE);
        await waitUntil(() => rootName(workspace) !== undefined, ANSWER_TIMEOUT_MS);
        const editor = new CrashingEditor(folder, served, workspace, () => [...lines, ...project.console.log.entries.map(entry => entry.text)]);
        await verifyErrorsThatGoOn(editor);
        await verifyRestart(editor, CrashMode.EndsWorker, "Root 2", WORKER_ENDED_TEXT);
        await sleep(REPEATED_FAILURE_MS);
        await verifyRestart(editor, CrashMode.LoopsForever, "Root 3", HANG_TEXT);
        await sleep(LONG_REQUEST_AFTERMATH_MS);
        await verifyRebuildWhileHanging(editor);
    } finally {
        clearInterval(frames);
        inspector.dispose();
    }
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withServedProject({prefix: FIXTURE_PREFIX, label: "editor game crash", fill: copyProject}, createBuildingProjectServer(), verifyCrashes);
    finishTest("editor game crash");
}

void main();
