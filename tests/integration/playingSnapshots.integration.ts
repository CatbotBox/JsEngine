import {attractPlaybackOf} from "../../demo/marble/scripts/attractPlayback";
import {Decoration} from "../../demo/marble/scripts/looks/lookComponents";
import {HiddenDuringAttract, LevelSelect, ShownDuringAttract} from "../../demo/marble/scripts/menuComponents";
import {shopGoalsOf} from "../../demo/shopkeeper/scripts/shopGoals";
import {markTipsSeen, swarmProgressOf, UnlockedOption} from "../../demo/swarm/scripts/progress/progress";
import {SwarmHud} from "../../demo/swarm/scripts/ui/hud/hudComponents";
import {Decal} from "../../demo/tanks/scripts/fx/decals";
import {UiPlate} from "../../demo/tanks/scripts/ui/skin/uiPlates";
import {EntityQuery, Unchanged} from "../../src/engine/core";
import type {Component, ComponentCtor, World} from "../../src/engine/core";
import {CoopStage, coopSessionOf, coopSettingsOf} from "../../src/engine/coop";
import {Key} from "../../src/engine/input";
import {NetworkClient} from "../../src/engine/network";
import {NamedPiece, SceneInstance, SceneLoader} from "../../src/engine/scene";
import type {SceneLoadReport} from "../../src/engine/scene/sceneReports";
import {LocalPosition, Parent} from "../../src/engine/translation";
import {pressKey, releaseKey} from "../../src/engine/testing/keyPresses";
import {MemoryNetwork} from "../../src/engine/testing/memoryNetwork";
import {showUiNode, UiListRow, UiOffset, UiTabsPart, UiText} from "../../src/engine/ui";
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

interface PassingNotices {
    prepare?(world: World): void;
    show(world: World): void;
    shownIn(world: World): string[];
}

interface PlayedDemo {
    readonly demo: OpenedDemo;
    readonly project: DemoProject;
    readonly sceneAfterMenu?: string;
    readonly pauses?: boolean;
    readonly startsWithMenu?: boolean;
    readonly platesPanels?: boolean;
    readonly playsCoop?: boolean;
    readonly leavesMarks?: boolean;
    readonly notices?: PassingNotices;
    readonly showsItselfOff?: boolean;
    readonly madeOnce?: readonly ComponentCtor<Component>[];
}

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 320, heightPx: 192};
const EDITOR_HOST: DemoHost = {hostSchemas: EDITOR_SCHEMAS, unknownComponentTypes: "skip", schemaChanges: "report"};
const SETTLE_FRAMES = 60;
const KEY_FRAMES = 3;
const SCENE_CHANGE_FRAMES = 100;
const PLAYED_FRAMES = 120;
const RESTORED_FRAMES = 30;
const MENU_FRAMES = 20;
const NOTICE_SHOWN_FRAMES = 5;
const NOTICE_GONE_FRAMES = 320;
const TITLE_SHOW_FRAMES = 540;
const PLAY = "play";
const SHOWN = true;
const NETWORK_SEED = 7;
const COOP_TITLE_SCENE = "scenes/title.scene.json";
const PASSING_DECORATION = "ripple";
const MOVING_KEYS: readonly Key[] = [Key.W, Key.D, Key.Space];
const CLOSED_THEN_PAUSED_TWICE: readonly number[] = [1, 0, 1, 0];

const SHOP_GOAL = "greatSale";
const SHOP_TOAST_TEXT = "Goal reached";
const UNLOCKED_NAME = "WRECKING CREW";
const SWARM_NOTICE_NODES = ["unlockBanner", "bossIntro", "tip"] as const;

const SWARM_NOTICES: PassingNotices = {
    prepare: markTipsSeen,
    show: world => {
        const hud = swarmHudOf(world);
        swarmProgressOf(world).notices.push({option: UnlockedOption.Medal, name: UNLOCKED_NAME});
        showUiNode(world, hud.bossIntro, SHOWN);
        showUiNode(world, hud.tip, SHOWN);
    },
    shownIn: world => {
        const hud = swarmHudOf(world);
        return SWARM_NOTICE_NODES.filter(node => world.entityManager.isEnabled(hud[node]));
    },
};

const SHOP_NOTICES: PassingNotices = {
    show: world => {
        shopGoalsOf(world).unannounced.push(SHOP_GOAL);
    },
    shownIn: world => shownTextsIn(world).filter(text => text.startsWith(SHOP_TOAST_TEXT)),
};

const DEMOS: readonly PlayedDemo[] = [
    {demo: "swarm", project: SWARM_PROJECT, sceneAfterMenu: "scenes/main.scene.json", pauses: true, playsCoop: true, notices: SWARM_NOTICES},
    {demo: "tanks", project: TANKS_PROJECT, sceneAfterMenu: "scenes/arena.scene.json", pauses: true, startsWithMenu: true, platesPanels: true, playsCoop: true, leavesMarks: true},
    {demo: "marble", project: MARBLE_PROJECT, sceneAfterMenu: "scenes/level1.scene.json", pauses: true, madeOnce: [Decoration], showsItselfOff: true},
    {demo: "shopkeeper", project: SHOPKEEPER_PROJECT, sceneAfterMenu: "scenes/shop.scene.json", pauses: true, madeOnce: [UiTabsPart, UiListRow], notices: SHOP_NOTICES},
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

async function checkCarriedOver(played: PlayedDemo, editor: EditorDemoWorld, label: string, sceneAfterEnter?: string): Promise<void> {
    const exported = await savedPlay(editor, label);
    if (exported === undefined) return;
    const next = await openInEditor(played);
    try {
        const imported = await next.ask(importSnapshotRequest(exported));
        const lost = lostIn(imported.report);
        expect(lost.length === 0, `${label}: nothing is lost on the way to the new world${listed(lost)}`);
        expect(imported.entities.length === exported.records.length, `${label}: all ${exported.records.length} entities are carried over`);
        const outside = namesOutsideScenes(editor.world), outsideAgain = new Set(namesOutsideScenes(next.world)), moved = outside.filter(name => !outsideAgain.has(name));
        expect(moved.length === 0, `${label}: what the game keeps outside its scenes stays outside (${outside.join(", ")}${moved.length === 0 ? "" : `, now in a scene: ${moved.join(", ")}`})`);
        await next.frames(RESTORED_FRAMES);
        expect(next.service.mode === PLAY && sceneOf(next) === sceneOf(editor), `${label}: the new world plays on in the same scene (${sceneOf(editor)}, then ${sceneOf(next)})`);
        const pieces = pieceNamesIn(editor.world), found = pieceNamesIn(next.world);
        expect(found.join() === pieces.join(), `${label}: the new world has each named piece once (${pieces.join(", ")}, then ${found.join(", ")})`);
        for (const kind of played.madeOnce ?? []) {
            const made = namesWith(editor, kind).join(", "), madeAgain = namesWith(next, kind).join(", ");
            expect(madeAgain === made, `${label}: the new world has every ${kind.name} once (${made}, then ${madeAgain})`);
        }
        if (sceneAfterEnter !== undefined) await expectStarts(next, sceneAfterEnter, label);
        if (played.platesPanels === true) expectOnePlateEach(next, label);
        if (played.leavesMarks === true) {
            const marks = markPlacesOf(editor), kept = new Set(markPlacesOf(next)), lost = marks.filter(place => !kept.has(place));
            expect(lost.length === 0, `${label}: the ${marks.length} tracks and scorch marks are where they were${listed(lost)}`);
        }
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

function swarmHudOf(world: World): Readonly<SwarmHud> {
    return new EntityQuery(world, [SwarmHud]).tryGetSingleton({hud: SwarmHud})!.hud;
}

async function expectStarts(editor: EditorDemoWorld, scene: string, label: string): Promise<void> {
    await tap(editor, Key.Enter, SCENE_CHANGE_FRAMES);
    expect(sceneOf(editor) === scene, `${label}: Enter starts a game in the new world (${sceneOf(editor)})`);
}

function pieceNamesIn(world: World): string[] {
    const names: string[] = [];
    new EntityQuery(world, [NamedPiece]).stream({read: {piece: NamedPiece}}, {includeDisabled: true}).consume(({piece}) => {
        names.push(piece.name);
        return Unchanged;
    });
    return names.sort();
}

function namesWith({world}: EditorDemoWorld, kind: ComponentCtor<Component>): string[] {
    const names: string[] = [];
    new EntityQuery(world, [kind]).stream({}, {includeEntity: true}).consume(({entity}) => {
        const name = world.entityManager.nameOf(entity) ?? "";
        if (name !== PASSING_DECORATION) names.push(name);
    });
    return names.sort();
}

function namesOutsideScenes(world: World): string[] {
    const names = new Set<string>();
    new EntityQuery(world, []).stream({optional: {parent: Parent, scene: SceneInstance}}, {includeDisabled: true, includeEntity: true}).consume(({entity, parent, scene}) => {
        if (parent === undefined && scene === undefined) names.add(world.entityManager.nameOf(entity) ?? "");
        return Unchanged;
    });
    return [...names].sort();
}

function markPlacesOf({world}: EditorDemoWorld): string[] {
    const places: string[] = [];
    new EntityQuery(world, [Decal, LocalPosition]).stream({read: {position: LocalPosition}}).consume(({position}) => {
        places.push(`${position.x}, ${position.y}`);
    });
    return places;
}

function shownTextsIn(world: World): string[] {
    const texts: string[] = [];
    new EntityQuery(world, [UiText]).stream({read: {label: UiText}}).consume(({label}) => {
        texts.push(label.text);
    });
    return texts;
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

async function checkNoticesLeave(played: PlayedDemo, notices: PassingNotices, editor: EditorDemoWorld): Promise<void> {
    const label = `${played.demo}, with a notice on the screen`;
    notices.prepare?.(editor.world);
    notices.show(editor.world);
    await editor.frames(NOTICE_SHOWN_FRAMES);
    const shown = notices.shownIn(editor.world), exported = await savedPlay(editor, label);
    if (exported === undefined) return;
    const next = await openInEditor(played);
    try {
        notices.prepare?.(next.world);
        await next.ask(importSnapshotRequest(exported));
        await next.frames(NOTICE_GONE_FRAMES);
        const left = notices.shownIn(next.world);
        expect(shown.length > 0 && left.length === 0, `${label}: it goes by itself in the new world (${shown.join(", ")}${left.length === 0 ? "" : `, still there: ${left.join(", ")}`})`);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        next.close();
    }
}

function titleLayoutOf(world: World): string {
    const parts: string[] = [];
    for (const kind of [HiddenDuringAttract, ShownDuringAttract]) {
        new EntityQuery(world, [kind]).stream({}, {includeDisabled: true, includeEntity: true}).consume(({entity}) => {
            parts.push(`${world.entityManager.nameOf(entity)} ${world.entityManager.isEnabled(entity) ? "shown" : "hidden"}`);
        });
    }
    new EntityQuery(world, [LevelSelect, UiOffset]).stream({read: {offset: UiOffset}}).consume(({offset}) => {
        parts.push(`panel at ${offset.anchorY}`);
    });
    return parts.sort().join(", ");
}

async function checkTitleShow(played: PlayedDemo): Promise<void> {
    const label = `${played.demo}, while its title shows a run`, editor = await openInEditor(played), next = await openInEditor(played);
    try {
        await editor.ask({op: "setMode", mode: PLAY});
        await editor.frames(SETTLE_FRAMES);
        const awake = titleLayoutOf(editor.world);
        await editor.frames(TITLE_SHOW_FRAMES);
        const asleep = titleLayoutOf(editor.world);
        expect(attractPlaybackOf(editor.world).playing && asleep !== awake, `${label}: the menu makes room (${asleep})`);
        await next.ask(importSnapshotRequest(await editor.ask({op: "exportSnapshot"})));
        await next.frames(RESTORED_FRAMES);
        expect(attractPlaybackOf(next.world).playing && titleLayoutOf(next.world) === asleep, `${label}: the run goes on in the new world (${titleLayoutOf(next.world)})`);
        await tap(next, Key.Enter, KEY_FRAMES);
        expect(titleLayoutOf(next.world) === awake, `${label}: a key brings the menu back (${titleLayoutOf(next.world)}, before ${awake})`);
        await expectStarts(next, played.sceneAfterMenu!, label);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        editor.close();
        next.close();
    }
}

async function checkEndedSession(played: PlayedDemo, editor: EditorDemoWorld): Promise<void> {
    const label = `${played.demo}, in a co-op session`;
    coopSessionOf(editor.world).stage = CoopStage.Connected;
    const exported = await savedPlay(editor, label);
    if (exported === undefined) return;
    const next = await openInEditor(played), network = new MemoryNetwork({seed: NETWORK_SEED});
    next.world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    try {
        await next.ask(importSnapshotRequest(exported));
        await next.frames(SCENE_CHANGE_FRAMES);
        const heading = coopSettingsOf(next.world).disconnectedHeading;
        expect(sceneOf(next) === COOP_TITLE_SCENE && shownTextsIn(next.world).includes(heading), `${label}: the new world is back at the title and says ${heading} (${sceneOf(next)})`);
        expect(next.errors.length === 0, `${label}: the new world runs without errors${listed(next.errors)}`);
    } finally {
        next.close();
    }
}

async function checkDemo(played: PlayedDemo): Promise<void> {
    log(`--- ${played.demo}`);
    if (played.showsItselfOff === true) await checkTitleShow(played);
    const editor = await openInEditor(played);
    try {
        await editor.ask({op: "setMode", mode: PLAY});
        await editor.frames(SETTLE_FRAMES);
        if (played.sceneAfterMenu !== undefined) {
            await checkCarriedOver(played, editor, `${played.demo}, in its menu`, played.sceneAfterMenu);
            await tap(editor, Key.Enter, SCENE_CHANGE_FRAMES);
            expect(sceneOf(editor) === played.sceneAfterMenu, `${played.demo}: Enter starts a game in ${played.sceneAfterMenu} (now in ${sceneOf(editor)})`);
        }
        if (played.startsWithMenu === true) await checkOpenMenu(played, editor, `${played.demo}, in the menu a game starts with`);
        for (const key of MOVING_KEYS) pressKey(editor.world, key);
        await editor.frames(PLAYED_FRAMES);
        await checkCarriedOver(played, editor, `${played.demo}, while playing`);
        for (const key of MOVING_KEYS) releaseKey(editor.world, key);
        if (played.notices !== undefined) await checkNoticesLeave(played, played.notices, editor);
        if (played.pauses === true) {
            await tap(editor, Key.Escape, MENU_FRAMES);
            await checkOpenMenu(played, editor, `${played.demo}, while paused`);
        }
        if (played.playsCoop === true) await checkEndedSession(played, editor);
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
