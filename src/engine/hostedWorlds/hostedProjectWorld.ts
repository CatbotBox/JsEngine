import {App} from "../core/app";
import type {RequestedQuitHandling} from "../core/app";
import type {DebugWorld} from "../core/debugWorld";
import type {World} from "../core/world";
import type {Platform} from "../platform/platform";
import {HostGlyphSource} from "../rendering/text/hostGlyphSource";
import {HostedWorldClock, platformOnClock} from "./hostedWorldClock";

export interface HostedProjectWorldOptions {
    readonly clock?: HostedWorldClock;
}

const GOES_ON: RequestedQuitHandling = "handled";
const NOT_PROVIDED = {value: undefined, enumerable: true};

function ignore(): void {
}

function neverCalled(): () => void {
    return ignore;
}

function withoutQuitting(platform: Platform): Platform {
    return Object.create(platform, {
        quit: {value: ignore, enumerable: true},
        onExit: {value: neverCalled, enumerable: true},
        onQuitRequested: NOT_PROVIDED,
        answerQuitRequest: NOT_PROVIDED,
        confirmLeaving: NOT_PROVIDED,
        holdQuitUntil: NOT_PROVIDED,
        holdReloadUntil: NOT_PROVIDED,
        site: NOT_PROVIDED,
    }) as Platform;
}

export function hostedProjectWorld(parent: World, {clock = new HostedWorldClock(() => parent.platform.now())}: HostedProjectWorldOptions = {}): DebugWorld {
    const world = new App({platform: platformOnClock(withoutQuitting(parent.platform), clock), handleRequestedQuit: () => GOES_ON}).createDebugWorld();
    const glyphs = parent.resources.tryGet(HostGlyphSource);
    if (glyphs !== undefined) world.resources.insert(new HostGlyphSource(glyphs.source, glyphs.canvas));
    return world;
}
