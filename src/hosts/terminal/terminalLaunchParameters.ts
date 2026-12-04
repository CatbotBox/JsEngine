import type {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";

const FIRST_USER_ARGUMENT_INDEX = 2;
const OPTION_PREFIX = "--";
const END_OF_OPTIONS = "--";
const ASSIGNMENT = "=";
const NOT_FOUND = -1;
const FLAG_VALUE = "";

interface ParsedOption {
    readonly name: string;
    readonly value: string;
    readonly consumedNext: boolean;
}

function isOption(argument: string | undefined): boolean {
    return argument !== undefined && argument.startsWith(OPTION_PREFIX);
}

function parsedOption(argument: string, next: string | undefined): ParsedOption {
    const option = argument.slice(OPTION_PREFIX.length);
    const assignment = option.indexOf(ASSIGNMENT);
    if (assignment !== NOT_FOUND) return {name: option.slice(0, assignment), value: option.slice(assignment + ASSIGNMENT.length), consumedNext: false};
    if (next === undefined || isOption(next)) return {name: option, value: FLAG_VALUE, consumedNext: false};
    return {name: option, value: next, consumedNext: true};
}

export function launchParametersFromArguments(args: readonly string[]): LaunchParameters {
    const values = new Map<string, string>();
    for (let i = FIRST_USER_ARGUMENT_INDEX; i < args.length; i++) {
        const argument = args[i];
        if (argument === END_OF_OPTIONS) break;
        if (!isOption(argument)) continue;
        const {name, value, consumedNext} = parsedOption(argument, args[i + 1]);
        if (consumedNext) i++;
        if (name.length > 0 && !values.has(name)) values.set(name, value);
    }
    return new LaunchParameters(values);
}

export function installLaunchParameters(world: World, args: readonly string[] = process.argv): LaunchParameters {
    return world.resources.insert(launchParametersFromArguments(args));
}
