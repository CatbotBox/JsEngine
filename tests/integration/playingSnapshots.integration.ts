import {Key} from "../../src/engine/input";
import {SceneLoader} from "../../src/engine/scene";
import type {SceneLoadReport} from "../../src/engine/scene/sceneReports";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import type {PixelPresenterSize} from "../../src/backends/pixels";
import type {ExportSnapshotResult} from "../../src/editor/editorProtocol";
import {importSnapshotRequest} from "../../src/editor/model/hotReload";
import {DEMO_2D_PROJECT, DEMO_3D_PROJECT, MARBLE_PROJECT, SHOPKEEPER_PROJECT, startPixelsDemo, SWARM_PROJECT, TANKS_PROJECT, WIDGETS_PROJECT} from "../support/demoProjects";
import type {DemoHost, DemoProject} from "../support/demoProjects";
import type {OpenedDemo} from "../support/demoFrameHashLaunch";
import {openEditorDemoWorld, RecordingPixelPresenter} from "../support/editorDemoWorld";
import type {EditorDemoWorld} from "../support/editorDemoWorld";
import {expect, finishTest, log} from "../support/integrationReport";

interface PlayedDemo {
    readonly demo: OpenedDemo;
    readonly project: DemoProject;
    readonly sceneAfterMenu?: string;
}

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 320, heightPx: 192};
const EDITOR_HOST: DemoHost = {unknownComponentTypes: "skip", schemaChanges: "report"};
const SETTLE_FRAMES = 60;
const KEY_FRAMES = 3;
const SCENE_CHANGE_FRAMES = 100;
const PLAYED_FRAMES = 120;
const RESTORED_FRAMES = 30;
const PLAY = "play";
const MOVING_KEYS: readonly Key[] = [Key.W, Key.D, Key.Space];

const DEMOS: readonly PlayedDemo[] = [
    {demo: "swarm", project: SWARM_PROJECT, sceneAfterMenu: "scenes/main.scene.json"},
    {demo: "tanks", project: TANKS_PROJECT, sceneAfterMenu: "scenes/arena.scene.json"},
    {demo: "marble", project: MARBLE_PROJECT, sceneAfterMenu: "scenes/level1.scene.json"},
    {demo: "shopkeeper", project: SHOPKEEPER_PROJECT, sceneAfterMenu: "scenes/shop.scene.json"},
    {demo: "widgets", project: WIDGETS_PROJECT},
    {demo: "2d", project: DEMO_2D_PROJECT},
    {demo: "3d", project: DEMO_3D_PROJECT},
];

function openInEditor({demo, project}: PlayedDemo): Promise<EditorDemoWorld> {
    return openEditorDemoWorld(demo, project, "pixels", world => startPixelsDemo(world, new RecordingPixelPresenter(PIXEL_SIZE), project, EDITOR_HOST));
}

function sceneOf(editor: EditorDemoWorld): string | undefined {
    return editor.world.resources.get(SceneLoader).active()?.path;
}

function listed(errors: readonly string[]): string {
    return errors.length === 0 ? "" : `: ${errors.join(" | ")}`;
}

function lostIn(report: SceneLoadReport): string[] {
    return [
        ...report.skippedComponentTypes.map(skipped => skipped.typeName),
        ...report.skippedResourceTypes,
        ...report.droppedComponents,
        ...report.danglingEntityRefs,
    ];
}

async function savedPlay(editor: EditorDemoWorld, label: string): Promise<ExportSnapshotResult | undefined> {
    try {
        return await editor.ask({op: "exportSnapshot"});
    } catch (error) {
        expect(false, `${label}: the running game is saved: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
    }
}

async function checkCarriedOver(played: PlayedDemo, editor: EditorDemoWorld, label: string): Promise<void> {
    const exported = await savedPlay(editor, label);
    if (exported === undefined) return;
    const next = await openInEditor(played);
    try {
        const imported = await next.ask(importSnapshotRequest(exported));
        const lost = lostIn(imported.report);
        expect(lost.length === 0, `${label}: nothing is lost on the way to the new world${listed(lost)}`);
        expect(imported.entities.length === exported.records.length, `${label}: all ${exported.records.length} entities are carried over`);
        await next.frames(RESTORED_FRAMES);
        expect(next.service.mode === PLAY && sceneOf(next) === sceneOf(editor), `${label}: the new world plays on in the same scene (${sceneOf(editor)}, then ${sceneOf(next)})`);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        next.close();
    }
}

async function leaveMenu(editor: EditorDemoWorld): Promise<void> {
    pressKey(editor.world, Key.Enter);
    await editor.frames(KEY_FRAMES);
    releaseKey(editor.world, Key.Enter);
    await editor.frames(SCENE_CHANGE_FRAMES);
}

async function checkDemo(played: PlayedDemo): Promise<void> {
    log(`--- ${played.demo}`);
    const editor = await openInEditor(played);
    try {
        await editor.ask({op: "setMode", mode: PLAY});
        await editor.frames(SETTLE_FRAMES);
        if (played.sceneAfterMenu !== undefined) {
            await checkCarriedOver(played, editor, `${played.demo}, in its menu`);
            await leaveMenu(editor);
            expect(sceneOf(editor) === played.sceneAfterMenu, `${played.demo}: Enter starts a game in ${played.sceneAfterMenu} (now in ${sceneOf(editor)})`);
        }
        for (const key of MOVING_KEYS) pressKey(editor.world, key);
        await editor.frames(PLAYED_FRAMES);
        await checkCarriedOver(played, editor, `${played.demo}, while playing`);
        expect(editor.errors.length === 0, `${played.demo}: the played world runs without errors${listed(editor.errors)}`);
    } finally {
        editor.close();
    }
}

async function main(): Promise<void> {
    for (const played of DEMOS) await checkDemo(played);
    finishTest("playing snapshots");
}

void main();
