import {describe, expect, test} from "../../engine/testing/harness";
import {CliError, EXIT_USAGE} from "../cliArguments";
import {TERMINAL_EDITOR_MAIN, TERMINAL_EDITOR_NEEDS_BUN, terminalEditorCommand} from "../launch/terminalEditorLaunch";
import {editCommand} from "./edit";

const EDITED_PROJECT = "demo/2d";
const EDITOR_APP_PROJECT = "src/editor/app";

async function usageErrorOf(args: readonly string[]): Promise<string> {
    try {
        await editCommand(args);
    } catch (error) {
        if (error instanceof CliError && error.exitCode === EXIT_USAGE) return error.message;
        throw error;
    }
    throw new Error(`jsengine edit ${args.join(" ")} did not fail`);
}

describe("jsengine edit --target terminal", () => {
    test("refuses the options of the page editors and every backend but cells", async () => {
        expect(await usageErrorOf(["--target", "terminal", "--no-build"])).toBe("--no-build applies to --target web or window only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--smoke"])).toBe("--smoke applies to --target window only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--backend", "pixels"])).toBe("the terminal renders cells only; drop --backend pixels or use --backend cells");
    });

    test("--node belongs to the terminal and says why the terminal editor needs bun", async () => {
        expect(await usageErrorOf(["--target", "web", "--node"])).toBe("--node applies to --target terminal only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--node"])).toBe(TERMINAL_EDITOR_NEEDS_BUN);
    });

    test("runs the terminal editor main under this bun, naming the edited project when there is one", () => {
        expect(terminalEditorCommand(EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT]);
        expect(terminalEditorCommand(undefined)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN]);
    });

    test("--nested-project belongs to the engine-drawn editor and reaches the terminal editor's command line", async () => {
        expect(await usageErrorOf(["--target", "web", "--nested-project", EDITED_PROJECT])).toBe("--nested-project applies to the engine-drawn editor (--app or --target terminal) only; drop it");
        expect(terminalEditorCommand(EDITOR_APP_PROJECT, EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITOR_APP_PROJECT, "--nested-project", EDITED_PROJECT]);
    });
});
