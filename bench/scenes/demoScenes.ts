import {Key} from "../../src/engine/input";
import {DEMO_FRAME_HASH_SCRIPTS, ScriptedInput} from "../../tests/support/demoFrameHashScripts";
import type {ScriptPhase} from "../../tests/support/demoFrameHashScripts";
import {DEMO_3D_CONFIG_FILE} from "../../demo/3d/scripts/modelCatalog";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo, withFields} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const START_FRAMES = 30;
const DEMO_3D_SEED = 20261128;
const BUGATTI_PREFAB = "prefabs/bugatti.prefab.json";
const SOFTWARE_3D_BACKENDS: readonly BenchBackend[] = ["gpu", "pixels"];
const BOX_FRAMES = 12;
const FRAMES_WIDGETS_SCRIPT_REPEATS = 600;
const TURN_LEFT: readonly Key[] = [Key.Left];
const LOADED_UP_FRONT = false;

async function startScripted(demo: "2d" | "widgets", backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo, backend}), script = DEMO_FRAME_HASH_SCRIPTS[demo], keys = new ScriptedInput(game.input);
    await game.run(START_FRAMES);
    let phaseIndex = 0, tick = 0;
    return {
        game,
        beforeFrame: () => {
            const phase: ScriptPhase = script[phaseIndex % script.length];
            if (tick === 0) phase.atStart?.(keys, game.world);
            phase.eachTick?.(tick, keys, game.world);
            tick++;
            if (tick < phase.ticks) return;
            tick = 0;
            phaseIndex++;
        },
    };
}

async function start3dDemo(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "3d", backend, overlays: {[DEMO_3D_CONFIG_FILE]: withFields(fields => {
        fields.randomSeed = DEMO_3D_SEED;
    })}});
    await game.run(START_FRAMES);
    for (const key of [Key.Space, Key.N, Key.Space, Key.N, Key.N, Key.Space, Key.N, Key.Space]) {
        game.tap(key);
        await game.run(START_FRAMES);
    }
    return {
        game,
        beforeFrame: frame => {
            if (frame % BOX_FRAMES === 0) game.tap(Key.Enter);
        },
    };
}

async function startBugatti(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "3d", backend, overlays: {[DEMO_3D_CONFIG_FILE]: withFields(fields => {
        fields.randomSeed = DEMO_3D_SEED;
        fields.models = [{prefab: {path: BUGATTI_PREFAB}, loadOnDemand: LOADED_UP_FRONT}];
    })}});
    await game.run(START_FRAMES);
    game.tap(Key.Backspace);
    await game.run(START_FRAMES);
    game.tap(Key.Space);
    await game.run(START_FRAMES);
    return {
        game,
        beforeFrame: () => {
            game.hold();
            game.hold(TURN_LEFT);
        },
    };
}

export const DEMO_SCENES: readonly BenchScene[] = [
    {name: "2d demo", backends: ALL_BACKENDS, start: backend => startScripted("2d", backend)},
    {name: "3d demo", backends: ALL_BACKENDS, start: start3dDemo},
    {name: "3d bugatti", backends: SOFTWARE_3D_BACKENDS, start: startBugatti},
    {name: "widgets gallery", backends: ALL_BACKENDS, warmUpFrames: FRAMES_WIDGETS_SCRIPT_REPEATS, start: backend => startScripted("widgets", backend)},
];
