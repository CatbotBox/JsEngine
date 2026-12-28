import {UiPlate} from "../../demo/tanks/scripts/ui/skin/uiPlates";
import {EntityQuery, Unchanged} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {NamedPiece, SceneLoader} from "../../src/engine/scene";
import type {SceneLoadReport} from "../../src/engine/scene/sceneReports";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {OpenGameMenu} from "../../src/engine/ui/gameMenu";
import type {PixelPresenterSize} from "../../src/backends/pixels";
import type {ExportSnapshotResult} from "../../src/editor/editorProtocol";
import {importSnapshotRequest} from "../../src/editor/model/hotReload";
import {EDITOR_SCHEMAS} from "../../src/editor/world/editorSchemas";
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
    readonly pauses?: boolean;
    readonly startsWithMenu?: boolean;
    readonly platesPanels?: boolean;
}

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 320, heightPx: 192};
const EDITOR_HOST: DemoHost = {hostSchemas: EDITOR_SCHEMAS, unknownComponentTypes: "skip", schemaChanges: "report"};
const SETTLE_FRAMES = 60;
const KEY_FRAMES = 3;
const SCENE_CHANGE_FRAMES = 100;
const PLAYED_FRAMES = 120;
const RESTORED_FRAMES = 30;
const MENU_FRAMES = 20;
const PLAY = "play";
const MOVING_KEYS: readonly Key[] = [Key.W, Key.D, Key.Space];
const CLOSED_THEN_PAUSED_TWICE: readonly number[] = [1, 0, 1, 0];

const DEMOS: readonly PlayedDemo[] = [
    {demo: "swarm", project: SWARM_PROJECT, sceneAfterMenu: "scenes/main.scene.json", pauses: true},
    {demo: "tanks", project: TANKS_PROJECT, sceneAfterMenu: "scenes/arena.scene.json", pauses: true, startsWithMenu: true, platesPanels: true},
    {demo: "marble", project: MARBLE_PROJECT, sceneAfterMenu: "scenes/level1.scene.json", pauses: true},
    {demo: "shopkeeper", project: SHOPKEEPER_PROJECT, sceneAfterMenu: "scenes/shop.scene.json", pauses: true},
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
        const pieces = pieceNamesOf(editor), found = pieceNamesOf(next);
        expect(found.join() === pieces.join(), `${label}: the new world has each named piece once (${pieces.join(", ")}, then ${found.join(", ")})`);
        if (played.platesPanels === true) expectOnePlateEach(next, label);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        next.close();
    }
}

async function tap(editor: EditorDemoWorld, key: Key, framesAfter: number): Promise<void> {
    pressKey(editor.world, key);
    await editor.frames(KEY_FRAMES);
    releaseKey(editor.world, key);
    await editor.frames(framesAfter);
}

function pieceNamesOf({world}: EditorDemoWorld): string[] {
    const names: string[] = [];
    new EntityQuery(world, [NamedPiece]).stream({read: {piece: NamedPiece}}, {includeDisabled: true}).consume(({piece}) => {
        names.push(piece.name);
        return Unchanged;
    });
    return names.sort();
}

function openMenusOf({world}: EditorDemoWorld): number {
    return new EntityQuery(world, [OpenGameMenu]).entityCountIncludingDisabled();
}

function expectOnePlateEach({world}: EditorDemoWorld, label: string): void {
    const plates: string[] = [];
    new EntityQuery(world, [UiPlate]).stream({read: {plate: UiPlate}}, {includeDisabled: true}).consume(({plate}) => {
        plates.push(`${plate.host} ${plate.style}`);
        return Unchanged;
    });
    const different = new Set(plates).size;
    expect(different > 0 && plates.length === different, `${label}: the new world has each plate once (${plates.length} plates, ${different} different)`);
}

async function checkOpenMenu(played: PlayedDemo, editor: EditorDemoWorld, label: string): Promise<void> {
    expect(openMenusOf(editor) === 1, `${label}: one menu is open (now ${openMenusOf(editor)})`);
    const exported = await savedPlay(editor, label);
    if (exported === undefined) return;
    const next = await openInEditor(played);
    try {
        await next.ask(importSnapshotRequest(exported));
        await next.frames(RESTORED_FRAMES);
        if (played.platesPanels === true) expectOnePlateEach(next, label);
        const menus = [openMenusOf(next)];
        while (menus.length < CLOSED_THEN_PAUSED_TWICE.length) {
            await tap(next, Key.Escape, MENU_FRAMES);
            menus.push(openMenusOf(next));
        }
        expect(menus.join() === CLOSED_THEN_PAUSED_TWICE.join(), `${label}: the new world shows the menu, and Escape closes it, pauses and goes on (menus: ${menus.join(", ")})`);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        next.close();
    }
}

async function checkDemo(played: PlayedDemo): Promise<void> {
    log(`--- ${played.demo}`);
    const editor = await openInEditor(played);
    try {
        await editor.ask({op: "setMode", mode: PLAY});
        await editor.frames(SETTLE_FRAMES);
        if (played.sceneAfterMenu !== undefined) {
            await checkCarriedOver(played, editor, `${played.demo}, in its menu`);
            await tap(editor, Key.Enter, SCENE_CHANGE_FRAMES);
            expect(sceneOf(editor) === played.sceneAfterMenu, `${played.demo}: Enter starts a game in ${played.sceneAfterMenu} (now in ${sceneOf(editor)})`);
        }
        if (played.startsWithMenu === true) await checkOpenMenu(played, editor, `${played.demo}, in the menu a game starts with`);
        for (const key of MOVING_KEYS) pressKey(editor.world, key);
        await editor.frames(PLAYED_FRAMES);
        await checkCarriedOver(played, editor, `${played.demo}, while playing`);
        for (const key of MOVING_KEYS) releaseKey(editor.world, key);
        if (played.pauses === true) {
            await tap(editor, Key.Escape, MENU_FRAMES);
            await checkOpenMenu(played, editor, `${played.demo}, while paused`);
        }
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
