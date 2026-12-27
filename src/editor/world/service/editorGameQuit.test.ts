import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import {NULL_ENTITY, QuitSystemGroup, System} from "../../../engine/core";
import type {Entity, SystemCtor} from "../../../engine/core";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {Color} from "../../../engine/rendering/color";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import type {EditorMode, EditorServiceState} from "../../editorProtocol";
import {SPRITE_PATH, ask, disposeEditorWorlds, editorWorld, failureOf, fieldsOf, waitUntil} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const EDIT_X = 1;
const PLAY_X = 9;
const QUIT_FAILURE = "failed right after requesting the quit";
const SOLID_GREEN_RGB = Color.hex("#00ff00");
const STEPS_PAST_THE_QUIT = 5;

class QuitRequestingSystem extends System {
    public quitOnNextUpdate = false;
    public failAfterQuitting = false;

    public onUpdate(): void {
        if (!this.quitOnNextUpdate) return;
        this.quitOnNextUpdate = false;
        this.world.requestQuit();
        if (this.failAfterQuitting) throw new Error(QUIT_FAILURE);
    }
}

class RecordPositionOnQuitSystem extends System {
    public watched: Entity = NULL_ENTITY;
    public readonly seenX: number[] = [];

    protected override systemGroup() {
        return QuitSystemGroup;
    }

    public onUpdate(): void {
        this.seenX.push(this.world.entityManager.getComponent<LocalPosition>(this.watched, LocalPosition)!.x);
    }
}

interface QuittingGameOptions {
    readonly gameplaySystems: readonly SystemCtor<System>[];
    readonly debugWorld?: boolean;
    readonly preloadsFinishWhen?: Promise<void>;
}

interface QuittingGame {
    readonly harnessed: Harnessed;
    readonly player: Entity;
    readonly quitter: QuitRequestingSystem;
    readonly recorder: RecordPositionOnQuitSystem;
}

const LISTED_QUIT_SYSTEMS: readonly SystemCtor<System>[] = [QuitRequestingSystem, RecordPositionOnQuitSystem];
const ONLY_QUIT_RECORDER_LISTED: readonly SystemCtor<System>[] = [RecordPositionOnQuitSystem];

afterEach(disposeEditorWorlds);

function quittingGame(options: QuittingGameOptions): QuittingGame {
    let player = NULL_ENTITY;
    const harnessed = editorWorld(world => {
        player = world.entityManager.createEntity("player", [new LocalPosition(EDIT_X, 0, 0), new LocalToWorld(), new Sprite(SpriteImage.solid(1, 1, SOLID_GREEN_RGB))]);
        world.getOrCreateSystem(QuitRequestingSystem);
        world.getOrCreateSystem(RecordPositionOnQuitSystem).watched = player;
    }, {gameplaySystems: options.gameplaySystems, debugWorld: options.debugWorld, preloadsFinishWhen: options.preloadsFinishWhen, drivenFrames: false});
    const world = harnessed.world;
    return {harnessed, player, quitter: world.tryGetSystem(QuitRequestingSystem)!, recorder: world.tryGetSystem(RecordPositionOnQuitSystem)!};
}

function runOneFrame(harnessed: Harnessed): void {
    harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function quitWithinNextFrame(game: QuittingGame): void {
    game.quitter.quitOnNextUpdate = true;
    runOneFrame(game.harnessed);
}

function serviceState(mode: EditorMode, gameplayTicks: number): EditorServiceState {
    return {mode, gameplayTicks, worldStoppedError: null};
}

function modesReported(harnessed: Harnessed): EditorMode[] {
    return harnessed.events.flatMap(event => event.kind === "modeChanged" ? [event.mode] : []);
}

async function playerPosition(game: QuittingGame): Promise<unknown> {
    return fieldsOf(await ask(game.harnessed, {op: "getEntity", entity: game.player}), "LocalPosition");
}

describe("a game that requests quit in the editor", () => {
    test("during play its quit systems run on the play state, then play stops as Stop does: the edit snapshot returns, the editor keeps running and the next play can quit again", async () => {
        const game = quittingGame({gameplaySystems: LISTED_QUIT_SYSTEMS});
        const {harnessed, player, recorder} = game;
        const {counter, platform, probe, scheduler, service, world} = harnessed;
        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setField", entity: player, typeName: "LocalPosition", key: "xyz", value: [PLAY_X, 0, 0]});
        quitWithinNextFrame(game);

        expect(recorder.seenX).toEqual([PLAY_X]);
        expect([service.mode, service.gameplayTicks]).toEqual(["edit", 0]);
        expect(await waitUntil(() => modesReported(harnessed).length === 2)).toBe(true);
        expect(modesReported(harnessed)).toEqual(["play", "edit"]);
        expect(await playerPosition(game)).toEqual({xyz: [EDIT_X, 0, 0]});
        expect([platform.quitCount, world.app?.quitPending, scheduler.running]).toEqual([0, false, true]);
        expect(service.worldStoppedError).toBeUndefined();

        const framesBefore = probe.frames;
        const gameplayRunsBefore = counter.runs;
        runOneFrame(harnessed);
        expect([probe.frames, counter.runs]).toEqual([framesBefore + 1, gameplayRunsBefore]);

        expect(await ask(harnessed, {op: "setMode", mode: "play"})).toEqual(serviceState("play", 0));
        quitWithinNextFrame(game);
        expect(recorder.seenX).toEqual([PLAY_X, EDIT_X]);
        expect(service.mode).toBe("edit");
        expect(platform.quitCount).toBe(0);
    });

    test("during a Step, from paused play or from edit, the quit systems run and the step answers in edit mode with the snapshot restored", async () => {
        const game = quittingGame({gameplaySystems: LISTED_QUIT_SYSTEMS});
        const {harnessed, player, quitter, recorder} = game;
        const {platform, service} = harnessed;
        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setMode", mode: "paused"});
        await ask(harnessed, {op: "setField", entity: player, typeName: "LocalPosition", key: "xyz", value: [PLAY_X, 0, 0]});

        quitter.quitOnNextUpdate = true;
        expect(await ask(harnessed, {op: "step"})).toEqual(serviceState("edit", 0));
        expect(recorder.seenX).toEqual([PLAY_X]);
        expect(await playerPosition(game)).toEqual({xyz: [EDIT_X, 0, 0]});
        expect(modesReported(harnessed)).toEqual(["play", "paused", "edit"]);

        quitter.quitOnNextUpdate = true;
        expect(await ask(harnessed, {op: "step"})).toEqual(serviceState("edit", 0));
        expect(recorder.seenX).toEqual([PLAY_X, EDIT_X]);

        expect(await ask(harnessed, {op: "step"})).toEqual(serviceState("paused", 1));
        expect(recorder.seenX).toEqual([PLAY_X, EDIT_X]);
        expect(platform.quitCount).toBe(0);
        expect(service.worldStoppedError).toBeUndefined();
    });

    test("a counted Step ends at the tick that quit, in edit mode with the snapshot restored, without stepping on from the restored scene", async () => {
        const game = quittingGame({gameplaySystems: LISTED_QUIT_SYSTEMS});
        const {harnessed, player, quitter, recorder} = game;
        await ask(harnessed, {op: "step"});
        await ask(harnessed, {op: "setField", entity: player, typeName: "LocalPosition", key: "xyz", value: [PLAY_X, 0, 0]});
        quitter.quitOnNextUpdate = true;
        expect(await ask(harnessed, {op: "step", count: STEPS_PAST_THE_QUIT})).toEqual(serviceState("edit", 0));
        expect(recorder.seenX).toEqual([PLAY_X]);
        expect(await playerPosition(game)).toEqual({xyz: [EDIT_X, 0, 0]});
        expect(modesReported(harnessed)).toEqual(["paused", "edit"]);
    });

    test("while gameplay is suspended, in edit or paused mode, the request is cleared without running the gated quit systems or leaving the mode", async () => {
        const game = quittingGame({gameplaySystems: ONLY_QUIT_RECORDER_LISTED});
        const {harnessed, recorder} = game;
        const {platform, scheduler, service, world} = harnessed;
        quitWithinNextFrame(game);
        expect([service.mode, recorder.seenX.length, world.app?.quitPending, platform.quitCount, scheduler.running]).toEqual(["edit", 0, false, 0, true]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setMode", mode: "paused"});
        quitWithinNextFrame(game);
        expect([service.mode, recorder.seenX.length, world.app?.quitPending, platform.quitCount]).toEqual(["paused", 0, false, 0]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        quitWithinNextFrame(game);
        expect([service.mode, recorder.seenX]).toEqual(["edit", [EDIT_X]]);
    });

    test("during play, an edit still loading its assets when the game quits fails instead of landing on the restored edit scene", async () => {
        let finishPreloads = (): void => undefined;
        const preloadsFinishWhen = new Promise<void>(finish => finishPreloads = finish);
        const game = quittingGame({gameplaySystems: LISTED_QUIT_SYSTEMS, preloadsFinishWhen});
        const {harnessed, player} = game;
        await ask(harnessed, {op: "setMode", mode: "play"});
        const edit = ask(harnessed, {op: "setField", entity: player, typeName: "Sprite", key: "image", value: {path: SPRITE_PATH}});
        expect(await waitUntil(() => harnessed.preloaded.length === 1)).toBe(true);
        quitWithinNextFrame(game);
        finishPreloads();

        expect((await failureOf(edit)).includes("the edit was not applied")).toBe(true);
        expect(harnessed.service.mode).toBe("edit");
        expect(fieldsOf(await ask(harnessed, {op: "getEntity", entity: player}), "Sprite")?.image).not.toEqual({path: SPRITE_PATH});
        expect((await ask(harnessed, {op: "listEntities"})).editedSceneIds).toEqual([]);
    });

    test("a system that throws right after requesting the quit is reported, and the quit still stops play without ending the session", async () => {
        const game = quittingGame({gameplaySystems: LISTED_QUIT_SYSTEMS, debugWorld: true});
        const {harnessed, quitter, recorder} = game;
        const {platform, scheduler, service, world} = harnessed;
        await ask(harnessed, {op: "setMode", mode: "play"});
        quitter.failAfterQuitting = true;
        quitWithinNextFrame(game);

        expect([service.mode, recorder.seenX, world.app?.quitPending, platform.quitCount, scheduler.running]).toEqual(["edit", [EDIT_X], false, 0, true]);
        expect(service.worldStoppedError).toBeUndefined();
        expect(await waitUntil(() => harnessed.events.some(event => event.kind === "console" && event.level === "error" && event.text.includes(QUIT_FAILURE)))).toBe(true);
    });
});
