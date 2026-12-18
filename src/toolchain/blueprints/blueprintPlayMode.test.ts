import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {Vec} from "../../engine/math";
import {LocalScale} from "../../engine/translation";
import {ask, disposeEditorWorlds, editorWorld} from "../../editor/world/service/editorServiceTestHarness";
import type {Harnessed} from "../../editor/world/service/editorServiceTestHarness";
import {Starter, StarterStarted, StarterSystem} from "./fixtures/generated/begin";

const PLAYED_TICKS = 3;
const EDITED_SCALE = 1;
const STARTED_SCALE = 2;
const PLAY_EDITED_SCALE = 5;

afterEach(disposeEditorWorlds);

interface StarterWorld {
    readonly harnessed: Harnessed;
    readonly starter: Entity;
}

function starterWorld(): StarterWorld {
    const handles: Entity[] = [];
    const harnessed = editorWorld(world => {
        world.getOrCreateSystem(StarterSystem);
        handles.push(world.entityManager.createEntity("starter", [new LocalScale(EDITED_SCALE, EDITED_SCALE, EDITED_SCALE), new Starter()]));
    }, {
        drivenFrames: false,
        gameplaySystems: [StarterSystem],
        register: registry => registry.registerComponentClasses([Starter, StarterStarted]),
    });
    return {harnessed, starter: handles[0]};
}

function runTicks(harnessed: Harnessed, ticks: number): void {
    for (let tick = 0; tick < ticks; tick++) harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
}

function scaleOf({harnessed, starter}: StarterWorld): number[] {
    return Vec.toArray(harnessed.world.entityManager.getComponent<LocalScale>(starter, LocalScale)!.xyz);
}

function isStarted({harnessed, starter}: StarterWorld): boolean {
    return harnessed.world.entityManager.hasComponent(starter, StarterStarted);
}

describe("blueprint Begin in the editor", () => {
    test("Begin waits for Play, runs once per entity while playing, and runs again on the next Play after Stop restores the scene", async () => {
        const starter = starterWorld();
        const {harnessed} = starter;
        runTicks(harnessed, PLAYED_TICKS);
        expect([scaleOf(starter), isStarted(starter)]).toEqual([[EDITED_SCALE, EDITED_SCALE, EDITED_SCALE], false]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        runTicks(harnessed, PLAYED_TICKS);
        expect([scaleOf(starter), isStarted(starter)]).toEqual([[STARTED_SCALE, STARTED_SCALE, STARTED_SCALE], true]);
        await ask(harnessed, {op: "setField", entity: starter.starter, typeName: "LocalScale", key: "xyz", value: [PLAY_EDITED_SCALE, PLAY_EDITED_SCALE, PLAY_EDITED_SCALE]});
        runTicks(harnessed, PLAYED_TICKS);
        expect(scaleOf(starter)).toEqual([PLAY_EDITED_SCALE, PLAY_EDITED_SCALE, PLAY_EDITED_SCALE]);

        await ask(harnessed, {op: "setMode", mode: "edit"});
        runTicks(harnessed, PLAYED_TICKS);
        expect([scaleOf(starter), isStarted(starter)]).toEqual([[EDITED_SCALE, EDITED_SCALE, EDITED_SCALE], false]);

        await ask(harnessed, {op: "setMode", mode: "play"});
        runTicks(harnessed, PLAYED_TICKS);
        expect([scaleOf(starter), isStarted(starter)]).toEqual([[STARTED_SCALE, STARTED_SCALE, STARTED_SCALE], true]);
    });
});
