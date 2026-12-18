import {keyEventsOfChord, mouseEventsOfClick} from "./smokeInput";
import type {SmokeInputEvent, SmokeKeyEvent} from "./smokeInput";

export type PositionedSmokeStep =
    | {readonly kind: "click", readonly x: number, readonly y: number}
    | {readonly kind: "doubleClick", readonly x: number, readonly y: number}
    | {readonly kind: "key", readonly chord: string}
    | {readonly kind: "type", readonly text: string}
    | {readonly kind: "wait", readonly ms: number}
    | {readonly kind: "shot", readonly path: string};

export interface PositionedSmokeHost {
    sendInput(event: SmokeInputEvent): void;
    sleep(ms: number): Promise<void>;
    capture(path: string): Promise<void>;
}

export class SmokeStepError extends Error {
}

export const SMOKE_STEP_SEPARATOR = ";";
export const NO_SMOKE_STEPS: readonly PositionedSmokeStep[] = [];

const KIND_SEPARATOR = ":";
const POINT_SEPARATOR = ",";
const POINT_PARTS = 2;
const SETTLE_AFTER_INPUT_MS = 250;
const WHOLE_NUMBER = /^\d+$/;
const NOT_FOUND = -1;

function pointOf(step: string, text: string): {readonly x: number, readonly y: number} {
    const parts = text.split(POINT_SEPARATOR).map(part => part.trim());
    if (parts.length !== POINT_PARTS || !parts.every(part => WHOLE_NUMBER.test(part))) throw new SmokeStepError(`"${step}" needs a point such as click:120,40`);
    return {x: Number(parts[0]), y: Number(parts[1])};
}

function stepOf(step: string): PositionedSmokeStep {
    const split = step.indexOf(KIND_SEPARATOR);
    if (split === NOT_FOUND) throw new SmokeStepError(`"${step}" has no kind: use click, double, key, type, wait or shot followed by ":"`);
    const kind = step.slice(0, split).trim(), value = step.slice(split + KIND_SEPARATOR.length);
    if (kind === "click") return {kind: "click", ...pointOf(step, value)};
    if (kind === "double") return {kind: "doubleClick", ...pointOf(step, value)};
    if (kind === "key" && value.trim().length > 0) return {kind: "key", chord: value.trim()};
    if (kind === "type") return {kind: "type", text: value};
    if (kind === "wait" && WHOLE_NUMBER.test(value.trim())) return {kind: "wait", ms: Number(value.trim())};
    if (kind === "shot" && value.trim().length > 0) return {kind: "shot", path: value.trim()};
    throw new SmokeStepError(`"${step}" is not a step: use click:x,y, double:x,y, key:<chord>, type:<text>, wait:<ms> or shot:<png>`);
}

export function positionedSmokeStepsOf(textOrNone: string | undefined): readonly PositionedSmokeStep[] {
    if (textOrNone === undefined) return NO_SMOKE_STEPS;
    return textOrNone.split(SMOKE_STEP_SEPARATOR).filter(step => step.trim().length > 0).map(stepOf);
}

function clickEvents(x: number, y: number): SmokeInputEvent[] {
    return mouseEventsOfClick(x, y, "left");
}

function typedEvents(text: string): SmokeKeyEvent[] {
    return [...text].flatMap(keyCode => [
        {type: "keyDown" as const, keyCode, modifiers: []},
        {type: "char" as const, keyCode, modifiers: []},
        {type: "keyUp" as const, keyCode, modifiers: []},
    ]);
}

export async function runPositionedSmokeSteps(steps: readonly PositionedSmokeStep[], host: PositionedSmokeHost): Promise<void> {
    for (const step of steps) {
        if (step.kind === "click") clickEvents(step.x, step.y).forEach(event => host.sendInput(event));
        else if (step.kind === "doubleClick") [...clickEvents(step.x, step.y), ...clickEvents(step.x, step.y)].forEach(event => host.sendInput(event));
        else if (step.kind === "key") keyEventsOfChord(step.chord).forEach(event => host.sendInput(event));
        else if (step.kind === "type") typedEvents(step.text).forEach(event => host.sendInput(event));
        else if (step.kind === "wait") await host.sleep(step.ms);
        else await host.capture(step.path);
        if (step.kind !== "wait" && step.kind !== "shot") await host.sleep(SETTLE_AFTER_INPUT_MS);
    }
}
