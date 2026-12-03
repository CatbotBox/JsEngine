import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";
import {installLaunchParameters, launchParametersFromArguments} from "./terminalLaunchParameters";

const RUNTIME_AND_SCRIPT = ["bun", "src/editor/app/generated/main.terminal.ts"];
const EDITED_PROJECT = "demo/2d";
const PROJECT_PARAMETER = "project";

function parametersOf(...userArguments: string[]): LaunchParameters {
    return launchParametersFromArguments([...RUNTIME_AND_SCRIPT, ...userArguments]);
}

describe("launch parameters from the command line", () => {
    test("--name value and --name=value both name a parameter", () => {
        expect(parametersOf("--project", EDITED_PROJECT).get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
        expect(parametersOf(`--project=${EDITED_PROJECT}`).get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
        expect(parametersOf("--project=a=b").get(PROJECT_PARAMETER)).toBe("a=b");
    });

    test("a flag without a value is empty, also when another option follows it", () => {
        const parameters = parametersOf("--verbose", "--project", EDITED_PROJECT, "--trace");
        expect(parameters.get("verbose")).toBe("");
        expect(parameters.get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
        expect(parameters.get("trace")).toBe("");
    });

    test("the first value wins, like a repeated query parameter", () => {
        expect(parametersOf("--project", EDITED_PROJECT, "--project", "demo/3d").get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
    });

    test("the runtime and script, bare words, an empty name and everything after -- are no parameters", () => {
        const parameters = launchParametersFromArguments(["--runtime", "--script", "loose", "--=x", "--", "--project", EDITED_PROJECT]);
        expect(parameters.get("runtime")).toBe(undefined);
        expect(parameters.get("script")).toBe(undefined);
        expect(parameters.get("")).toBe(undefined);
        expect(parameters.get(PROJECT_PARAMETER)).toBe(undefined);
    });

    test("a value may start with a single dash", () => {
        expect(parametersOf("--offset", "-5").get("offset")).toBe("-5");
    });
});

describe("installLaunchParameters on the terminal", () => {
    test("inserts the command line's parameters as the world's LaunchParameters", () => {
        const world = new World({platform: new MemoryPlatform()});
        const installed = installLaunchParameters(world, [...RUNTIME_AND_SCRIPT, "--project", EDITED_PROJECT]);
        expect(world.resources.tryGet(LaunchParameters)).toBe(installed);
        expect(installed.get(PROJECT_PARAMETER)).toBe(EDITED_PROJECT);
    });
});
