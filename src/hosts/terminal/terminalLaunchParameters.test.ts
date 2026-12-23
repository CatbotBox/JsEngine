import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {LaunchParameters} from "../../engine/project/launchParameters";
import {installLaunchParameters} from "./terminalLaunchParameters";

const RUNTIME_AND_SCRIPT = ["--runtime", "--script"];

describe("installLaunchParameters on the terminal", () => {
    const CASES: [proves: string, userArguments: string[], parameters: Record<string, string | undefined>][] = [
        ["--name value and --name=value both name a parameter", ["--project", "demo/2d", "--assigned=a=b"], {project: "demo/2d", assigned: "a=b"}],
        ["a flag without a value is empty, also when another option follows it", ["--verbose", "--project", "demo/2d", "--trace"], {verbose: "", project: "demo/2d", trace: ""}],
        ["the first value wins, like a repeated query parameter", ["--project", "demo/2d", "--project", "demo/3d"], {project: "demo/2d"}],
        ["a value may start with a single dash", ["--offset", "-5"], {offset: "-5"}],
        ["the runtime and script, bare words, an empty name and everything after -- are no parameters",
            ["loose", "--=x", "--", "--project", "demo/2d"], {runtime: undefined, script: undefined, "": undefined, project: undefined}],
    ];
    for (const [proves, userArguments, parameters] of CASES) {
        test(proves, () => {
            const world = new World({platform: new MemoryPlatform()});
            installLaunchParameters(world, [...RUNTIME_AND_SCRIPT, ...userArguments]);
            const installed = world.resources.get(LaunchParameters);
            for (const [name, value] of Object.entries(parameters)) expect([name, installed.get(name)]).toEqual([name, value]);
        });
    }
});
