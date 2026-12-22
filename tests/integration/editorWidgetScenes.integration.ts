import {readFileSync} from "fs";
import {join, resolve} from "path";
import type {DebugWorld, Entity} from "../../src/engine/core";
import {PROJECT_MANIFEST_FILE} from "../../src/engine/project/projectManifest";
import type {StartedGame} from "../../src/engine/project/startGameTypes";
import {UiButtonTheme} from "../../src/engine/ui/controls/uiButtonTheme";
import {colorFieldLeadingColumns} from "../../src/engine/ui/fields/uiColorFieldColumns";
import {colorFieldThemeOf} from "../../src/engine/ui/fields/uiColorFieldTheme";
import {UiBox} from "../../src/engine/ui/node/uiBox";
import {UiContentDrawers} from "../../src/engine/ui/node/uiContentDrawers";
import {uiTextMetricsOf} from "../../src/engine/ui/node/uiLayoutHooks";
import {UiText} from "../../src/engine/ui/node/uiText";
import {UiTextAreaDrawer} from "../../src/engine/ui/textArea/uiTextAreaDrawer";
import type {CellPresenterSize} from "../../src/backends/cells";
import type {PixelPresenterSize} from "../../src/backends/pixels";
import type {EditorSession} from "../../src/editor/model/editorSession";
import {EditorWorkspace} from "../../src/editor/model/editorWorkspace";
import {memoryWorkspaceServices} from "../../src/editor/model/editorWorkspaceTestHarness";
import {MemoryProjectTree} from "../../src/editor/model/memoryProjectTree";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT, WIDGETS_PROJECT} from "../support/demoProjects";
import type {DemoProject} from "../support/demoProjects";
import type {HashedDemo} from "../support/demoFrameHashLaunch";
import {openEditorDemoWorld, RecordingCellPresenter, RecordingPixelPresenter} from "../support/editorDemoWorld";
import type {DemoBackend, EditorDemoWorld} from "../support/editorDemoWorld";

interface SceneCase {
    readonly demo: HashedDemo;
    readonly project: DemoProject;
    readonly themedButton?: string;
    readonly colorField?: string;
    readonly textArea?: string;
}

interface OpenedScene {
    readonly editor: EditorDemoWorld;
    readonly files: MemoryProjectTree;
    readonly workspace: EditorWorkspace;
    readonly scenePath: string;
}

interface ProjectManifestStart {
    readonly name: string;
    readonly startScene: string;
}

const ROOT = resolve(__dirname, "..", "..");
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const CELL_SIZE: CellPresenterSize = {columns: 100, rows: 30};
const SETTLE_FRAMES = 10;
const BACKENDS: readonly DemoBackend[] = ["pixels", "cells"];
const TEXT_ENCODING = "utf8";
const NO_LEADING_COLUMNS = 0;

const CASES: readonly SceneCase[] = [
    {demo: "swarm", project: SWARM_PROJECT, themedButton: "playButton"},
    {demo: "widgets", project: WIDGETS_PROJECT, colorField: "fieldsTint", textArea: "textAreaField"},
];

let failures = 0;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function projectFile(project: DemoProject, path: string): string {
    return readFileSync(join(ROOT, project.directory, path), TEXT_ENCODING);
}

function manifestOf(project: DemoProject): ProjectManifestStart {
    return JSON.parse(projectFile(project, PROJECT_MANIFEST_FILE)) as ProjectManifestStart;
}

function startGame(project: DemoProject, backend: DemoBackend): (world: DebugWorld) => Promise<StartedGame> {
    return backend === "pixels"
        ? world => startPixelsDemo(world, new RecordingPixelPresenter(PIXEL_SIZE), project)
        : world => startCellsDemo(world, new RecordingCellPresenter(CELL_SIZE), project);
}

async function openScene(sceneCase: SceneCase, backend: DemoBackend, sceneText: string): Promise<OpenedScene> {
    const manifest = manifestOf(sceneCase.project);
    const editor = await openEditorDemoWorld(sceneCase.demo, sceneCase.project, backend, startGame(sceneCase.project, backend));
    const files = new MemoryProjectTree();
    await files.write(PROJECT_MANIFEST_FILE, projectFile(sceneCase.project, PROJECT_MANIFEST_FILE));
    await files.write(manifest.startScene, sceneText);
    const session: EditorSession = {
        client: editor.client,
        events: {onEvent: () => () => undefined},
        files,
        project: {name: manifest.name, startScene: manifest.startScene},
    };
    const workspace = new EditorWorkspace(session, memoryWorkspaceServices());
    await workspace.loadSchemas();
    await workspace.scenes.openStartScene();
    await editor.frames(SETTLE_FRAMES);
    workspace.scenes.acceptListing(await editor.ask({op: "listEntities"}));
    return {editor, files, workspace, scenePath: manifest.startScene};
}

function close(opened: OpenedScene): void {
    opened.workspace.stop();
    opened.editor.close();
}

async function entityNamed(editor: EditorDemoWorld, name: string): Promise<Entity | undefined> {
    return (await editor.ask({op: "listEntities"})).entities.find(entity => entity.name === name)?.entity;
}

async function checkOpenedClean(opened: OpenedScene, sceneCase: SceneCase, label: string): Promise<void> {
    const {editor, workspace} = opened;
    expect(!workspace.scenes.dirty, `${label}: the scene tab is not dirty after opening and drawing`);
    expect((await editor.ask({op: "listEntities"})).editedSceneIds.length === 0, `${label}: the world reports no edited scene`);
    expect(!workspace.undo.canUndo && !workspace.undo.canRedo, `${label}: the undo history is empty`);
    expect(editor.errors.length === 0, `${label}: no errors logged${editor.errors.length > 0 ? ": " + editor.errors.join(" | ") : ""}`);
    if (sceneCase.themedButton !== undefined) await checkThemedButton(editor, sceneCase.themedButton, label);
    if (sceneCase.colorField !== undefined) await checkColorFieldColumns(editor, sceneCase.colorField, label);
    if (sceneCase.textArea !== undefined) await checkTextAreaDrawn(editor, sceneCase.textArea, label);
}

async function checkThemedButton(editor: EditorDemoWorld, name: string, label: string): Promise<void> {
    const button = await entityNamed(editor, name);
    const box = button === undefined ? undefined : editor.world.entityManager.getComponent<UiBox>(button, UiBox);
    const themed = editor.world.resources.get(UiButtonTheme).focusedBackground;
    expect(themed !== new UiBox().focusedBackground && box?.focusedBackground === themed, `${label}: ${name} already has its themed focus colour while editing`);
}

async function checkColorFieldColumns(editor: EditorDemoWorld, name: string, label: string): Promise<void> {
    const world = editor.world;
    const field = await entityNamed(editor, name);
    const text = field === undefined ? undefined : world.entityManager.getComponent<UiText>(field, UiText);
    const derived = text === undefined ? NO_LEADING_COLUMNS : colorFieldLeadingColumns(colorFieldThemeOf(world), text.text, uiTextMetricsOf(world));
    expect(text !== undefined && derived > NO_LEADING_COLUMNS && text.leadingColumns === derived, `${label}: ${name} already leaves room for its swatch and hex while editing`);
}

async function checkTextAreaDrawn(editor: EditorDemoWorld, name: string, label: string): Promise<void> {
    const area = await entityNamed(editor, name);
    const drawers = editor.world.resources.tryGet(UiContentDrawers)?.drawers ?? [];
    expect(area !== undefined && drawers.some(drawer => drawer instanceof UiTextAreaDrawer), `${label}: ${name} already draws as a text area while editing`);
}

async function savedText(opened: OpenedScene, label: string): Promise<string | undefined> {
    const saved = await opened.workspace.scenes.save();
    expect(saved, `${label}: saving succeeds`);
    return opened.files.text(opened.scenePath);
}

async function checkSaveIsStable(sceneCase: SceneCase, backend: DemoBackend): Promise<void> {
    const label = `${sceneCase.demo} on ${backend}`;
    log(`--- ${label}`);
    const manifest = manifestOf(sceneCase.project);
    const first = await openScene(sceneCase, backend, projectFile(sceneCase.project, manifest.startScene));
    let firstSave: string | undefined;
    try {
        await checkOpenedClean(first, sceneCase, `${label}, the project's scene`);
        firstSave = await savedText(first, `${label}, first save`);
    } finally {
        close(first);
    }
    if (firstSave === undefined) return;
    const reopened = await openScene(sceneCase, backend, firstSave);
    try {
        await checkOpenedClean(reopened, sceneCase, `${label}, the saved scene reopened`);
        const secondSave = await savedText(reopened, `${label}, second save`);
        expect(secondSave === firstSave, `${label}: saving the reopened scene writes the same bytes as the first save`);
    } finally {
        close(reopened);
    }
}

async function main(): Promise<void> {
    for (const sceneCase of CASES) {
        for (const backend of BACKENDS) await checkSaveIsStable(sceneCase, backend);
    }
    if (failures > 0) {
        console.error(`${failures} editor widget scene failures`);
        process.exit(1);
    }
    log("editor widget scenes OK");
    process.exit(0);
}

void main();
