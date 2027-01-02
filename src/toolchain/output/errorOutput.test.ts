import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {CliError} from "../cliArguments";
import {errorLines} from "./errorOutput";

const MANY_DETAILS = 50;
const DETAILS_SHOWN = 20;

function errorWithStack(message: string, stack: readonly string[]): Error {
    return Object.assign(new Error(message), {stack: [`Error: ${message}`, ...stack].join("\n")});
}

describe("error output", () => {
    test("a project's own error shows its message and place, without the toolchain's stack", () => {
        const error = errorWithStack("oops", [
            `    at <anonymous> (${join(process.cwd(), "game", "scripts", "color.ts")}:15:11)`,
            `    at run (${join(process.cwd(), "src", "toolchain", "cli.ts")}:19:65)`,
        ]);
        expect(errorLines(error)).toEqual(["jsengine: oops", `  at <anonymous> (${join("game", "scripts", "color.ts")}:15:11)`, "  JSENGINE_STACK=1 shows the whole stack"]);
    });

    test("many problems are cut, and the rest is counted", () => {
        const lines = errorLines(new CliError("bad graphs:", Array.from({length: MANY_DETAILS}, (_, index) => `problem ${index}`)));
        expect(lines.length).toBe(DETAILS_SHOWN + 2);
        expect(lines[DETAILS_SHOWN + 1]).toBe(`  … ${MANY_DETAILS - DETAILS_SHOWN} more; fix these first and run it again`);
    });

    test("paths below the current folder are shown from there", () => {
        expect(errorLines(new CliError(`cannot read ${join(process.cwd(), "a.json")}`))).toEqual(["jsengine: cannot read a.json"]);
    });
});
