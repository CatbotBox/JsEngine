import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {Vec3} from "../../engine/math";
import {ask, disposeEditorWorlds, editorWorld} from "../../editor/world/service/editorServiceTestHarness";
import type {Harnessed} from "../../editor/world/service/editorServiceTestHarness";
import {Alarm, AlarmSystem} from "./fixtures/generated/customEvents";

const LOUDNESS = 3;
const AT = Vec3.alloc(1, 2, 3);
const RAISED_IN_EDIT_MODE = 4;
const ONE_FRAME = 1;
const PAUSED_FRAMES = 5;
const NO_RINGS = 0;
const ONE_RING = 1;

interface GatedAlarm {
    readonly harnessed: Harnessed;
    readonly owner: Entity;
}

afterEach(() => {
    disposeEditorWorlds();
});

function gatedAlarm(): GatedAlarm {
    const owners: Entity[] = [];
    const harnessed = editorWorld(world => {
        world.getOrCreateSystem(AlarmSystem);
        owners.push(world.entityManager.createEntity("owner", [new Alarm()]));
    }, {drivenFrames: false, gameplaySystems: [AlarmSystem], register: registry => registry.registerComponentClasses([Alarm])});
    return {harnessed, owner: owners[0]};
}

function runFrames(harnessed: Harnessed, frames: number): void {
    for (let frame = 0; frame < frames; frame++) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function ringsOf(alarm: GatedAlarm): number | undefined {
    return alarm.harnessed.world.entityManager.getComponent<Alarm>(alarm.owner, Alarm)?.rings;
}

describe("custom event queues under the editor's gameplay gate", () => {
    test("calls raised in edit mode are dropped, so play does not start with them", async () => {
        const alarm = gatedAlarm();
        runFrames(alarm.harnessed, ONE_FRAME);
        for (let raise = 0; raise < RAISED_IN_EDIT_MODE; raise++) Alarm.raiseRang(alarm.harnessed.world, alarm.owner, LOUDNESS, alarm.owner, AT);
        await ask(alarm.harnessed, {op: "setMode", mode: "play"});
        runFrames(alarm.harnessed, ONE_FRAME);
        expect(ringsOf(alarm)).toBe(NO_RINGS);
    });

    test("while paused the world keeps ticking, yet each step still runs the calls the graph raised in the step before", async () => {
        const alarm = gatedAlarm();
        await ask(alarm.harnessed, {op: "setMode", mode: "play"});
        runFrames(alarm.harnessed, ONE_FRAME);
        await ask(alarm.harnessed, {op: "setMode", mode: "paused"});
        runFrames(alarm.harnessed, PAUSED_FRAMES);
        await ask(alarm.harnessed, {op: "step"});
        runFrames(alarm.harnessed, PAUSED_FRAMES);
        await ask(alarm.harnessed, {op: "step"});
        expect(ringsOf(alarm)).toBe(ONE_RING);
    });
});
