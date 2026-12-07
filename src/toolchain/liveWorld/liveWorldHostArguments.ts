import {join} from "path";
import {parseOptions, usageError} from "../cliArguments";
import type {LiveWorldHostOptions} from "./liveWorldHost";
import {LIVE_WORLD_BACKENDS} from "./liveWorldState";
import type {LiveWorldBackend} from "./liveWorldState";

export const LIVE_WORLD_HOST_MAIN = join(__dirname, "liveWorldHostMain.ts");

const HOST_COMMAND = "world host";
const OPTIONS = {
    project: {kind: "value"},
    backend: {kind: "value", values: LIVE_WORLD_BACKENDS},
    scene: {kind: "value"},
    state: {kind: "value"},
    "start-id": {kind: "value"},
} as const;

type HostOption = keyof typeof OPTIONS;

function optionArgument(name: HostOption, value: string): string {
    return `--${name}=${value}`;
}

export function liveWorldHostArguments(options: LiveWorldHostOptions): string[] {
    const scene = options.scenePathOrNull;
    return [
        optionArgument("project", options.projectFolder),
        optionArgument("backend", options.backend),
        optionArgument("state", options.statePath),
        optionArgument("start-id", options.startId),
        ...(scene === null ? [] : [optionArgument("scene", scene)]),
    ];
}

export function liveWorldHostOptionsOf(args: readonly string[]): LiveWorldHostOptions {
    const options = parseOptions(HOST_COMMAND, args, OPTIONS);
    const required = (name: HostOption): string => {
        const value = options.value(name);
        if (value === undefined) throw usageError(`jsengine ${HOST_COMMAND} needs --${name}`);
        return value;
    };
    return {
        projectFolder: required("project"),
        backend: required("backend") as LiveWorldBackend,
        scenePathOrNull: options.value("scene") ?? null,
        statePath: required("state"),
        startId: required("start-id"),
    };
}
