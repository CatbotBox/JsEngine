import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {World} from "./world";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {Resource} from "./resource";
import type {RendererKind} from "./activeRenderers";
import {Component} from "./component";
import {commandBufferOf} from "./entityCommandBufferSystem";
import {FrameLoopSettings, UNCAPPED_RENDER_RATE} from "./frameLoopSettings";
import {MAX_FRAME_DELTA_MS} from "./frameLoop";
import {DISPLAY_CAPPED_PACING, displayPacing, intervalPacing} from "../platform/framePacing";
import {Input} from "../input/input";
import {Key} from "../input/key";
import {NO_MODIFIERS} from "../input/inputEvent";
import type {KeyDownEvent} from "../input/inputEvent";
import {MS_PER_SECOND} from "../math/units";

const TICK_RATE = 60;
const TICK_MS = MS_PER_SECOND / TICK_RATE;
const LONG_WORK_MS = 20;
const SHORT_WORK_MS = 5;
const SLOW_PRESENTATION_MS = 30;
const UNCAPPED_FRAME_MS = 4;
const DEFAULT_MAX_CATCH_UP_TICKS = 5;
const DELTA_DECIMALS = 2;
const NO_WORK_MS = 0;
const NOT_REPEATED = false;
const CPU_RENDERER: RendererKind = "cpu";
const GPU_RENDERER: RendererKind = "gpu";
const CPU_LIMIT = 60;
const CPU_LIMIT_MS = MS_PER_SECOND / CPU_LIMIT;
const SLOW_TICK_RATE = 30;
const STALL_MS = 10 * MS_PER_SECOND;

class Recorder extends Resource {
    public readonly entries: string[] = [];
}

function recordOf(world: World): string[] {
    return world.resources.getOrCreate(Recorder).entries;
}

function platformOf(world: World): MemoryPlatform {
    return world.platform as MemoryPlatform;
}

type GroupCtor = new () => SystemGroup;

interface WorkOptions {
    readonly name: string;
    readonly workMs?: number;
    readonly group?: () => GroupCtor;
    readonly run?: (world: World) => void;
}

function workSystem(options: WorkOptions): SystemCtor<System> {
    return class extends System {
        override systemGroup(): GroupCtor | undefined {
            return options.group?.();
        }

        public onUpdate(): void {
            recordOf(this.world).push(options.name);
            options.run?.(this.world);
            platformOf(this.world).advance(options.workMs ?? NO_WORK_MS);
        }
    };
}

function barrierGroup(parent?: () => GroupCtor): GroupCtor {
    return class extends SystemGroup {
        override systemGroup(): GroupCtor | undefined {
            return parent?.();
        }

        protected override blocksPresentation(): boolean {
            return true;
        }
    };
}

function plainGroup(parent: () => GroupCtor): GroupCtor {
    return class extends SystemGroup {
        override systemGroup(): GroupCtor {
            return parent();
        }
    };
}

class FramePresentation extends PresentationSystemGroup {
}

class Marker extends Component {
}

class MarkerProbe extends System {
    private readonly markers = this.createEntityQuery([Marker]);

    override systemGroup() {
        return FramePresentation;
    }

    public onUpdate(): void {
        recordOf(this.world).push(`markers ${this.markers.enabledEntityCount()}`);
    }
}

class FrameProbe extends System {
    public presentationMs = NO_WORK_MS;

    override systemGroup() {
        return FramePresentation;
    }

    public onUpdate(): void {
        recordOf(this.world).push(`frame ${this.world.time.deltaTimeMs.toFixed(DELTA_DECIMALS)}`);
        platformOf(this.world).advance(this.presentationMs);
    }
}

interface LoopRig {
    readonly world: World;
    readonly platform: MemoryPlatform;
    readonly scheduler: ManualFrameScheduler;
    readonly record: string[];
    frameAt(frameTimeMs: number): void;
}

function loopRig(...systems: readonly SystemCtor<System>[]): LoopRig {
    return loopRigOn(new ManualFrameScheduler(), systems);
}

function loopRigOn(scheduler: ManualFrameScheduler, systems: readonly SystemCtor<System>[]): LoopRig {
    const platform = new MemoryPlatform({frameScheduler: scheduler});
    const world = new World({platform});
    for (const system of systems) world.ensureSystemExists(system);
    world.ensureSystemExists(FrameProbe);
    return {
        world,
        platform,
        scheduler,
        record: recordOf(world),
        frameAt(frameTimeMs: number): void {
            platform.setNow(frameTimeMs);
            scheduler.frame(frameTimeMs);
        },
    };
}

function renderedLoopRig(...systems: readonly SystemCtor<System>[]): LoopRig {
    const rig = loopRig(...systems);
    rig.world.renderers.add(GPU_RENDERER);
    return rig;
}

function withSettings(world: World, configure: (settings: FrameLoopSettings) => void): void {
    const settings = new FrameLoopSettings();
    configure(settings);
    world.resources.insert(settings);
}

function keyDown(key: Key): KeyDownEvent {
    return {type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS};
}

function frameEntry(deltaMs: number): string {
    return `frame ${deltaMs.toFixed(DELTA_DECIMALS)}`;
}

describe("World loop pacing", () => {
    test("by default the loop asks for 60 Hz frames and runs exactly one tick before each", () => {
        const rig = renderedLoopRig(workSystem({name: "tick"}));
        rig.world.startLoop();
        expect(rig.scheduler.pacing).toEqual({kind: "interval", intervalMs: TICK_MS});
        expect(rig.scheduler.backlog).toBe(rig.world.presenterBacklogs);
        for (let frame = 1; frame <= 3; frame++) rig.frameAt(frame * TICK_MS);
        expect(rig.record).toEqual(["tick", frameEntry(TICK_MS), "tick", frameEntry(TICK_MS), "tick", frameEntry(TICK_MS)]);
        expect([rig.world.time.tickCount, rig.world.time.frameCount]).toEqual([3, 3]);
    });

    test("an uncapped render rate presents every frame while ticks stay at the tick rate", () => {
        const rig = renderedLoopRig();
        withSettings(rig.world, settings => settings.renderRate = UNCAPPED_RENDER_RATE);
        rig.world.startLoop();
        expect(rig.scheduler.pacing).toEqual({kind: "uncapped"});
        for (let timeMs = UNCAPPED_FRAME_MS; timeMs <= MS_PER_SECOND; timeMs += UNCAPPED_FRAME_MS) rig.frameAt(timeMs);
        expect(rig.world.time.frameCount).toBe(MS_PER_SECOND / UNCAPPED_FRAME_MS);
        expect(rig.world.time.tickCount).toBe(TICK_RATE);
        expect(rig.world.time.frameDeltaTimeMs).toBe(UNCAPPED_FRAME_MS);
    });

    test("settings changed while running take effect after the frame, restarting the scheduler only for new pacing", () => {
        const rig = renderedLoopRig(workSystem({name: "tick"}));
        rig.world.startLoop();
        const settings = new FrameLoopSettings();
        settings.renderRate = UNCAPPED_RENDER_RATE;
        rig.world.resources.insert(settings);
        rig.frameAt(TICK_MS);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([2, {kind: "uncapped"}]);
        expect(rig.scheduler.backlog).toBe(rig.world.presenterBacklogs);
        settings.simulationTickRate = TICK_RATE / 2;
        rig.frameAt(2 * TICK_MS);
        expect(rig.scheduler.starts).toBe(2);
        rig.frameAt(4 * TICK_MS);
        expect(rig.world.time.tickDeltaTimeMs).toBe(2 * TICK_MS);
        expect(rig.world.loopTiming.tickDeltaMs).toBe(2 * TICK_MS);
        settings.matchDisplay = true;
        rig.frameAt(5 * TICK_MS);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([3, displayPacing()]);
    });

    test("a frame long after the last runs at most maxCatchUpTicks ticks and drops the rest", () => {
        const rig = renderedLoopRig(workSystem({name: "tick"}));
        rig.world.startLoop();
        rig.frameAt(STALL_MS);
        expect(rig.world.time.tickCount).toBe(DEFAULT_MAX_CATCH_UP_TICKS);
        expect(rig.world.time.frameDeltaTimeMs).toBe(MAX_FRAME_DELTA_MS);
        rig.frameAt(STALL_MS + TICK_MS);
        expect(rig.world.time.tickCount).toBe(DEFAULT_MAX_CATCH_UP_TICKS + 1);
    });

    test("a frame without a tick leaves input queued, and of several ticks in a frame only the first sees it", () => {
        const seen: number[] = [];
        const rig = renderedLoopRig(workSystem({name: "tick", run: world => seen.push(world.resources.getOrCreate(Input).events.length)}));
        withSettings(rig.world, settings => settings.renderRate = UNCAPPED_RENDER_RATE);
        const input = rig.world.resources.getOrCreate(Input);
        rig.world.startLoop();
        input.enqueue(keyDown(Key.A));
        rig.frameAt(UNCAPPED_FRAME_MS);
        expect(seen).toEqual([]);
        rig.frameAt(TICK_MS);
        expect(seen).toEqual([1]);
        input.enqueue(keyDown(Key.B));
        rig.frameAt(3 * TICK_MS);
        expect(seen).toEqual([1, 1, 0]);
        expect(input.keyHeld(Key.A) && input.keyHeld(Key.B)).toBe(true);
    });

    test("a renderer appearing switches the running loop to render pacing, and its going away switches back to the tick rate", () => {
        const rig = loopRig(workSystem({name: "tick"}));
        withSettings(rig.world, settings => {
            settings.simulationTickRate = SLOW_TICK_RATE;
            settings.renderRate = UNCAPPED_RENDER_RATE;
        });
        const slowTickMs = MS_PER_SECOND / SLOW_TICK_RATE;
        rig.world.startLoop();
        expect(rig.scheduler.pacing).toEqual({kind: "interval", intervalMs: slowTickMs});
        rig.world.renderers.add(GPU_RENDERER);
        rig.frameAt(slowTickMs);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([2, {kind: "uncapped"}]);
        rig.world.renderers.remove(GPU_RENDERER);
        rig.world.renderers.add(CPU_RENDERER);
        rig.frameAt(2 * slowTickMs);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([3, {kind: "interval", intervalMs: CPU_LIMIT_MS}]);
        rig.world.renderers.remove(CPU_RENDERER);
        rig.frameAt(3 * slowTickMs);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([4, {kind: "interval", intervalMs: slowTickMs}]);
        rig.frameAt(4 * slowTickMs);
        expect(rig.scheduler.starts).toBe(4);
        expect(rig.world.time.tickCount).toBe(4);
    });

    test("on a scheduler that caps display frames the loop asks for them, and matching the display at the same rate restarts nothing", () => {
        const rig = loopRigOn(new ManualFrameScheduler(DISPLAY_CAPPED_PACING), []);
        rig.world.renderers.add(GPU_RENDERER);
        const settings = rig.world.resources.insert(new FrameLoopSettings());
        rig.world.startLoop();
        expect([rig.scheduler.pacing, rig.scheduler.backlog === rig.world.presenterBacklogs]).toEqual([displayPacing(TICK_MS), true]);
        settings.matchDisplay = true;
        rig.frameAt(TICK_MS);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([1, displayPacing(TICK_MS)]);
        rig.world.renderers.remove(GPU_RENDERER);
        rig.frameAt(2 * TICK_MS);
        expect([rig.scheduler.starts, rig.scheduler.pacing]).toEqual([2, intervalPacing(TICK_MS)]);
    });
});

describe("World loop command playback", () => {
    test("commands recorded in a tick are played back as the next tick starts, so frames between ticks never show them half done", () => {
        const rig = renderedLoopRig(workSystem({name: "spawner", run: world => {
            if (world.time.tickCount === 1) commandBufferOf(world).createEntity("marked", [new Marker()]);
        }}));
        rig.world.ensureSystemExists(MarkerProbe);
        withSettings(rig.world, settings => settings.renderRate = UNCAPPED_RENDER_RATE);
        rig.world.startLoop();
        rig.frameAt(TICK_MS);
        rig.frameAt(TICK_MS + UNCAPPED_FRAME_MS);
        rig.frameAt(2 * TICK_MS);
        expect(rig.record.filter(entry => entry.startsWith("markers"))).toEqual(["markers 0", "markers 0", "markers 1"]);
    });
});

describe("World loop control", () => {
    test("step, stepSimulation and renderFrame are refused while the loop runs, and work again after pause", () => {
        const rig = loopRig();
        rig.world.startLoop();
        expect(() => rig.world.step()).toThrow("pause()");
        expect(() => rig.world.stepSimulation()).toThrow("pause()");
        expect(() => rig.world.renderFrame(TICK_MS)).toThrow("pause()");
        rig.world.pause();
        expect(rig.scheduler.running).toBe(false);
        rig.world.step();
        expect(rig.world.time.frameCount).toBe(1);
        rig.world.startLoop();
        expect([rig.scheduler.running, rig.scheduler.starts]).toEqual([true, 2]);
    });

    test("an error thrown in a frame stops the loop and reaches the scheduler", () => {
        const rig = loopRig(workSystem({name: "boom", run: () => {
            throw new Error("boom");
        }}));
        rig.world.startLoop();
        expect(() => rig.frameAt(TICK_MS)).toThrow("boom");
        expect(rig.scheduler.running).toBe(false);
        expect(rig.world.presentationBarriers.blocking).toBe(false);
    });

    test("stopping the world inside a tick ends the frame without presenting it", () => {
        const rig = loopRig(
            workSystem({name: "stopper", run: world => world.stop()}),
            workSystem({name: "after"}),
        );
        rig.world.startLoop();
        rig.frameAt(TICK_MS);
        expect(rig.record).toEqual(["stopper"]);
        expect(rig.scheduler.running).toBe(false);
    });
});

describe("World loop interleaving", () => {
    test("a long tick presents a due frame between its systems, then resumes with the tick delta", () => {
        const rig = loopRig(
            workSystem({name: "slow", workMs: LONG_WORK_MS}),
            workSystem({name: "next", run: world => recordOf(world).push(`next sees ${world.time.deltaTimeMs.toFixed(DELTA_DECIMALS)}`)}),
        );
        rig.world.startLoop();
        rig.frameAt(TICK_MS);
        expect(rig.record).toEqual(["slow", frameEntry(TICK_MS + LONG_WORK_MS), "next", `next sees ${TICK_MS.toFixed(DELTA_DECIMALS)}`, frameEntry(NO_WORK_MS)]);
        expect([rig.world.time.tickCount, rig.world.time.frameCount]).toEqual([1, 2]);
    });

    const Barrier = barrierGroup();
    const Nested = plainGroup(() => Barrier);
    const interleavings: readonly (readonly [string, readonly SystemCtor<System>[], readonly string[]])[] = [
        ["a tick that fits in a frame never interleaves", [
            workSystem({name: "quick", workMs: SHORT_WORK_MS}),
            workSystem({name: "next", workMs: SHORT_WORK_MS}),
        ], ["quick", "next", frameEntry(TICK_MS)]],
        ["a barrier group delays a due frame until the whole group has run", [
            workSystem({name: "a", workMs: LONG_WORK_MS, group: () => Barrier}),
            workSystem({name: "b", group: () => Barrier}),
            workSystem({name: "after"}),
        ], ["a", "b", frameEntry(TICK_MS + LONG_WORK_MS), "after", frameEntry(NO_WORK_MS)]],
        ["a due frame may present before a barrier group starts", [
            workSystem({name: "before", workMs: LONG_WORK_MS}),
            workSystem({name: "a", group: () => Barrier}),
        ], ["before", frameEntry(TICK_MS + LONG_WORK_MS), "a", frameEntry(NO_WORK_MS)]],
        ["groups nested in a barrier group are blocked too", [
            workSystem({name: "a", workMs: LONG_WORK_MS, group: () => Nested}),
            workSystem({name: "b", workMs: LONG_WORK_MS, group: () => Nested}),
            workSystem({name: "c", group: () => Barrier}),
        ], ["a", "b", "c", frameEntry(TICK_MS)]],
    ];
    for (const [name, systems, record] of interleavings) {
        test(name, () => {
            const rig = loopRig(...systems);
            rig.world.startLoop();
            rig.frameAt(TICK_MS);
            expect(rig.record).toEqual(record);
        });
    }

    test("an uncapped loop interleaves a long tick at the assumed display rate, not at every boundary", () => {
        const rig = renderedLoopRig(
            workSystem({name: "quick", workMs: SHORT_WORK_MS}),
            workSystem({name: "slow", workMs: LONG_WORK_MS}),
            workSystem({name: "next"}),
        );
        withSettings(rig.world, settings => settings.renderRate = UNCAPPED_RENDER_RATE);
        rig.world.startLoop();
        rig.frameAt(TICK_MS);
        expect(rig.record).toEqual(["quick", "slow", frameEntry(TICK_MS + SHORT_WORK_MS + LONG_WORK_MS), "next", frameEntry(NO_WORK_MS)]);
    });

    test("a slow presentation leaves the tick at least as long to run before the next interleaved frame", () => {
        const work = Array.from({length: 10}, (_, index) => workSystem({name: `s${index + 1}`, workMs: SHORT_WORK_MS}));
        const rig = loopRig(...work);
        rig.world.getOrCreateSystem(FrameProbe).presentationMs = SLOW_PRESENTATION_MS;
        rig.world.startLoop();
        rig.frameAt(TICK_MS);
        const frames = rig.record.map((entry, index) => entry.startsWith("frame") ? index : -1).filter(index => index >= 0);
        expect(rig.record.filter(entry => entry.startsWith("frame")).length).toBe(2);
        expect(frames[0]).toBe(4);
        expect(frames[1]).toBe(rig.record.length - 1);
    });

    test("ticks of one frame may be separated by an interleaved frame", () => {
        const rig = loopRig(workSystem({name: "tick", workMs: LONG_WORK_MS}));
        rig.world.startLoop();
        rig.frameAt(2 * TICK_MS);
        expect(rig.record).toEqual(["tick", frameEntry(2 * TICK_MS + LONG_WORK_MS), "tick", frameEntry(LONG_WORK_MS)]);
    });

    test("World.step never interleaves, however long the tick runs", () => {
        const rig = loopRig(
            workSystem({name: "slow", workMs: MS_PER_SECOND}),
            workSystem({name: "next"}),
        );
        rig.world.step();
        expect(rig.record).toEqual(["slow", "next", frameEntry(TICK_MS)]);
    });
});
