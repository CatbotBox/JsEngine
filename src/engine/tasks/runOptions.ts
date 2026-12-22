import {Component} from "../core/component";

export type RunRepeat = "once" | "untilRemoved";

export type RunMode =
    | {readonly kind: "freeRunning"}
    | {readonly kind: "polled", readonly repeat: RunRepeat}
    | {readonly kind: "synchronous", readonly repeat: RunRepeat};

export type TaskRunMode = Exclude<RunMode, {readonly kind: "synchronous"}>;

export const FREE_RUNNING: TaskRunMode = {kind: "freeRunning"};
export const POLLED_ONCE: TaskRunMode = {kind: "polled", repeat: "once"};
export const POLLED_UNTIL_REMOVED: TaskRunMode = {kind: "polled", repeat: "untilRemoved"};

export const NO_RUN_CREDITS = 0;
export const ONE_RUN_CREDIT = 1;
export const UNLIMITED_RUN_CREDITS = Infinity;

export function runCreditsOf(mode: RunMode): number {
    switch (mode.kind) {
        case "freeRunning":
            return UNLIMITED_RUN_CREDITS;
        case "polled":
            return ONE_RUN_CREDIT;
        case "synchronous":
            return NO_RUN_CREDITS;
    }
}

export function runRepeatOf(mode: RunMode): RunRepeat {
    return mode.kind === "freeRunning" ? "once" : mode.repeat;
}

export class RunOptions extends Component {
    public constructor(public readonly mode: RunMode) {
        super();
    }
}
