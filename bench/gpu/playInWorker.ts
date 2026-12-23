import type {World} from "../../src/engine/core";
import {FrameLoopSettings, UNCAPPED_RENDER_RATE} from "../../src/engine/core/frameLoopSettings";
import {PlayedGame} from "../scenes/playedGame";
import type {BeforeFrame} from "../scenes/playedGame";
import {play3dDemo, playBugatti, playMarbleBumpers, playSwarmWave} from "../scenes/plays";
import {PassTimer} from "./passTimer";
import type {PassTime} from "./passTimer";

export interface GpuRun {
    readonly scene: string;
    readonly uncapped: boolean;
}

export interface GpuTimes {
    readonly framesPerSecond: number;
    readonly workerMs: readonly number[];
    readonly frames: readonly (readonly PassTime[])[];
    readonly error?: string;
}

declare const GPU_RUN: GpuRun;

const LOADED_FRAMES = 90;
const SETTLE_FRAMES = 180;
const MEASURED_MS = 8000;
const MS_PER_SECOND = 1000;
const RESULT_PATH = "/gpu-times";
const PLAYS: Readonly<Record<string, (game: PlayedGame) => Promise<BeforeFrame>>> = {"swarm late wave": playSwarmWave, "marble bumper alley": playMarbleBumpers, "3d demo": play3dDemo, "3d bugatti": playBugatti};

const frames: (readonly PassTime[])[] = [], workerMs: number[] = [];
let measuring = false;
const timer = new PassTimer(passes => {
    if (measuring) frames.push(passes);
});

class LiveGame extends PlayedGame {
    public beforeFrame: BeforeFrame | undefined;
    private readonly waiting: {readonly frame: number, readonly done: () => void}[] = [];

    public constructor(world: World) {
        super(world);
        const presentFrame = world["presentFrame" as keyof World] as unknown as (...args: number[]) => void;
        Object.assign(world, {presentFrame: (...args: number[]) => {
            const startMs = performance.now(), frame = world.time.frameCount;
            this.beforeFrame?.(frame);
            presentFrame.apply(world, args);
            if (measuring) workerMs.push(performance.now() - startMs);
            timer.endFrame();
            for (const {done} of this.waiting.filter(each => each.frame <= frame)) done();
        }});
    }

    public run(count: number): Promise<void> {
        const frame = this.world.time.frameCount + count;
        return new Promise(done => this.waiting.push({frame, done}));
    }
}

async function play(world: World): Promise<GpuTimes> {
    const game = new LiveGame(world);
    await game.run(LOADED_FRAMES);
    game.beforeFrame = await PLAYS[GPU_RUN.scene](game);
    if (GPU_RUN.uncapped) {
        const settings = world.resources.getOrCreate(FrameLoopSettings);
        settings.renderRate = settings.cpuRenderRateLimit = UNCAPPED_RENDER_RATE;
    }
    await game.run(SETTLE_FRAMES);
    const firstFrame = world.time.frameCount, startMs = performance.now();
    measuring = true;
    await new Promise(done => setTimeout(done, MEASURED_MS));
    measuring = false;
    return {framesPerSecond: (world.time.frameCount - firstFrame) / (performance.now() - startMs) * MS_PER_SECOND, workerMs, frames};
}

export function playAndReport(world: World): void {
    const report = (times: GpuTimes): void => void fetch(RESULT_PATH, {method: "POST", body: JSON.stringify(times)});
    play(world).then(report, error => report({framesPerSecond: 0, workerMs, frames, error: String(error)}));
}
