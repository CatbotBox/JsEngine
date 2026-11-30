import {LoopMode} from "./loopMode";
import type {SpriteAnimationClip} from "./spriteAnimation";

const START_MS = 0;
const FIRST_FRAME = 0;
const PING_PONG_REPEATS = 2;
const FRAMES_SKIPPED_AT_TURN = 2;

export function clipCycleMs(clip: SpriteAnimationClip): number {
    const {durationMs, frameDurationsMs} = clip;
    if (clip.loop !== LoopMode.PingPong || frameDurationsMs.length === 1) return durationMs;
    return PING_PONG_REPEATS * durationMs - frameDurationsMs[FIRST_FRAME] - frameDurationsMs[frameDurationsMs.length - 1];
}

export function wrappedClipTimeMs(clip: SpriteAnimationClip, timeMs: number): number {
    if (clip.loop === LoopMode.Once) return Math.min(Math.max(timeMs, START_MS), clip.durationMs);
    const cycleMs = clipCycleMs(clip);
    return (timeMs % cycleMs + cycleMs) % cycleMs;
}

export function clipFrameAt(clip: SpriteAnimationClip, wrappedTimeMs: number): number {
    const durations = clip.frameDurationsMs, lastFrame = durations.length - 1;
    if (wrappedTimeMs >= clip.durationMs) return clip.loop === LoopMode.PingPong ? returningFrameAt(durations, wrappedTimeMs - clip.durationMs) : lastFrame;
    let frameEndMs = START_MS;
    for (let frame = FIRST_FRAME; frame < lastFrame; frame++) {
        frameEndMs += durations[frame];
        if (frameEndMs > wrappedTimeMs) return frame;
    }
    return lastFrame;
}

function returningFrameAt(durations: readonly number[], msIntoReturn: number): number {
    let frameEndMs = START_MS;
    for (let frame = durations.length - FRAMES_SKIPPED_AT_TURN; frame > FIRST_FRAME; frame--) {
        frameEndMs += durations[frame];
        if (frameEndMs > msIntoReturn) return frame;
    }
    return FIRST_FRAME;
}

export function isClipFinished(clip: SpriteAnimationClip, wrappedTimeMs: number, speed: number): boolean {
    if (clip.loop !== LoopMode.Once) return false;
    return (speed > 0 && wrappedTimeMs >= clip.durationMs) || (speed < 0 && wrappedTimeMs <= START_MS);
}
