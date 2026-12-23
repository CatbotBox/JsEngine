import {describe, expect, test} from "../testing/harness";
import {ActiveRenderers} from "./activeRenderers";
import type {RendererKind} from "./activeRenderers";
import {FrameLoopSettings, resolveLoopTiming, UNCAPPED_RENDER_RATE} from "./frameLoopSettings";
import {MAX_FRAME_DELTA_MS} from "./frameLoop";
import {DISPLAY_CAPPED_PACING, displayPacing, INTERVAL_CAPPED_PACING, intervalPacing, UNCAPPED_PACING} from "../platform/framePacing";
import type {CappedPacingKind, FramePacing} from "../platform/platform";
import {MS_PER_SECOND} from "../math/units";

const CATCH_UP_FRAMES = 5;
const NO_RENDERER = undefined;
const at = (rate: number): number => MS_PER_SECOND / rate;

function settingsWith(changes: Partial<FrameLoopSettings>): FrameLoopSettings {
    return Object.assign(new FrameLoopSettings(), changes);
}

type PacingCase = readonly [string, Partial<FrameLoopSettings>, RendererKind | undefined, FramePacing, CappedPacingKind?];

const UNCAPPED = {renderRate: UNCAPPED_RENDER_RATE};
const PACING_CASES: readonly PacingCase[] = [
    ["the defaults draw at 60 Hz", {}, "gpu", intervalPacing(at(60))],
    ["an uncapped rate", UNCAPPED, "gpu", UNCAPPED_PACING],
    ["matching the display, capped by the rate", {matchDisplay: true}, "gpu", displayPacing(at(60))],
    ["matching the display without a rate", {matchDisplay: true, ...UNCAPPED}, "gpu", displayPacing()],

    ["no renderer: the tick rate, not the render rate", {renderRate: 120}, NO_RENDERER, intervalPacing(at(60))],
    ["no renderer: not uncapped or the display either", {matchDisplay: true, simulationTickRate: 30, ...UNCAPPED}, NO_RENDERER, intervalPacing(at(30))],
    ["no renderer: a tick longer than the longest frame", {simulationTickRate: 2}, NO_RENDERER, intervalPacing(MAX_FRAME_DELTA_MS)],

    ["CPU renderer: uncapped becomes the limit", UNCAPPED, "cpu", intervalPacing(at(60))],
    ["CPU renderer: a faster rate becomes the limit", {renderRate: 120}, "cpu", intervalPacing(at(60))],
    ["CPU renderer: a slower rate stays", {renderRate: 30}, "cpu", intervalPacing(at(30))],
    ["CPU renderer: the display is capped at the limit", {matchDisplay: true, ...UNCAPPED}, "cpu", displayPacing(at(60))],
    ["CPU renderer: a slower display cap stays", {matchDisplay: true, renderRate: 30}, "cpu", displayPacing(at(30))],
    ["CPU renderer: no limit", {cpuRenderRateLimit: UNCAPPED_RENDER_RATE, ...UNCAPPED}, "cpu", UNCAPPED_PACING],

    ["display scheduler: a rate caps display frames", {renderRate: 30}, "gpu", displayPacing(at(30)), DISPLAY_CAPPED_PACING],
    ["display scheduler: uncapped stays", UNCAPPED, "gpu", UNCAPPED_PACING, DISPLAY_CAPPED_PACING],
    ["display scheduler: the CPU limit still caps", {renderRate: 120}, "cpu", displayPacing(at(60)), DISPLAY_CAPPED_PACING],
    ["display scheduler: no renderer keeps the interval", {}, NO_RENDERER, intervalPacing(at(60)), DISPLAY_CAPPED_PACING],
];

const FAST_TICKS = {simulationTickRate: 600};
const TICKS_PER_FRAME_CASES: readonly (readonly [string, Partial<FrameLoopSettings>, RendererKind | undefined, number, CappedPacingKind?])[] = [
    ["ticks at the render rate", {}, "gpu", 1],
    ["ticks slower than frames", {simulationTickRate: 30}, "gpu", 1],
    ["ticks longer than the longest frame", {simulationTickRate: 2}, NO_RENDERER, 1],
    ["fast ticks at 60 Hz", FAST_TICKS, "gpu", 10],
    ["fast ticks at 30 Hz", {renderRate: 30, ...FAST_TICKS}, "gpu", 20],
    ["fast ticks at 120 Hz", {renderRate: 120, ...FAST_TICKS}, "gpu", 5],
    ["uncapped counts as the assumed 60 Hz display", {...UNCAPPED, ...FAST_TICKS}, "gpu", 10],
    ["display frames are never faster than the assumed display", {renderRate: 120, ...FAST_TICKS}, "gpu", 10, DISPLAY_CAPPED_PACING],
    ["no renderer: one per tick", FAST_TICKS, NO_RENDERER, 1],
];

describe("resolveLoopTiming", () => {
    test("paces frames by the render settings, the renderer and what the scheduler can cap", () => {
        for (const [name, changes, renderer, pacing, cappedPacing] of PACING_CASES) {
            expect([name, resolveLoopTiming(settingsWith(changes), renderer, cappedPacing ?? INTERVAL_CAPPED_PACING).pacing]).toEqual([name, pacing]);
        }
    });

    test("a frame may catch up maxCatchUpTicks frames' worth of ticks", () => {
        for (const [name, changes, renderer, ticks, cappedPacing] of TICKS_PER_FRAME_CASES) {
            expect([name, resolveLoopTiming(settingsWith(changes), renderer, cappedPacing).maxTicksPerFrame]).toEqual([name, ticks * CATCH_UP_FRAMES]);
        }
    });

    test("only frames drawn on the CPU report the render rate limit", () => {
        const limitFor = (renderer: RendererKind | undefined) => resolveLoopTiming(new FrameLoopSettings(), renderer).renderRateLimit;
        expect([limitFor("cpu"), limitFor("gpu"), limitFor(NO_RENDERER)]).toEqual([60, UNCAPPED_RENDER_RATE, UNCAPPED_RENDER_RATE]);
    });

    test("an invalid setting is rejected by name, also when it is not in use", () => {
        const invalid: readonly (readonly [keyof FrameLoopSettings, number])[] = [
            ["simulationTickRate", 0], ["simulationTickRate", UNCAPPED_RENDER_RATE], ["renderRate", Number.NaN], ["renderRate", 0],
            ["cpuRenderRateLimit", 0], ["cpuRenderRateLimit", Number.NaN], ["maxCatchUpTicks", 0], ["maxCatchUpTicks", 1.5],
        ];
        for (const [setting, value] of invalid) expect(() => resolveLoopTiming(settingsWith({[setting]: value}), NO_RENDERER)).toThrow(setting);
    });
});

describe("ActiveRenderers", () => {
    test("a GPU renderer draws the frames even while a CPU renderer draws its overlay", () => {
        const renderers = new ActiveRenderers();
        renderers.add("cpu");
        expect(renderers.framesRenderedOnCpu).toBe(true);
        renderers.add("gpu");
        expect(renderers.framesRenderedOnCpu).toBe(false);
        renderers.remove("gpu");
        renderers.remove("cpu");
        expect(renderers.framesRenderedOnCpu).toBe(false);
        expect(() => renderers.remove("cpu")).toThrow("no cpu renderer");
    });
});
