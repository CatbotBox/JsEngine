import {describe, expect, test} from "../../engine/testing/harness";
import {SharedBuilds} from "../../editor/desktop";
import {DEFAULT_SHARE_PORT} from "../../editor/project/projectServerApi";
import {CliError, EXIT_USAGE} from "../cliArguments";
import {TERMINAL_EDITOR_MAIN, TERMINAL_EDITOR_NEEDS_BUN, terminalConnectionArguments, terminalEditorCommand, terminalSharingArguments} from "../launch/terminalEditorLaunch";
import {connectedOriginOf, editCommand, SHARE_NEEDS_PROJECT, sharePortOf} from "./edit";

const EDITED_PROJECT = "demo/2d";
const EDITOR_APP_PROJECT = "src/editor/app";
const REMOTE_URL = "http://192.168.1.20:8090";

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

describe("jsengine edit --share and --connect", () => {
    test("the share options need --share, and --code needs --connect", async () => {
        expect(await usageErrorOf(["--host", "0.0.0.0"])).toBe("--host applies to --share only; drop it");
        expect(await usageErrorOf(["--port", "8091"])).toBe("--port applies to --share only; drop it");
        expect(await usageErrorOf(["--share-builds"])).toBe("--share-builds applies to --share only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--code", "ABCD"])).toBe("--code applies to --connect only; drop it");
    });

    test("--connect runs a terminal or window editor and takes no project of this machine", async () => {
        expect(await usageErrorOf(["--connect", REMOTE_URL])).toBe("--connect applies to --target terminal or window (a browser opens the shared URL itself) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", REMOTE_URL, "--project", EDITED_PROJECT])).toBe("--project applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", REMOTE_URL, "--share"])).toBe("--share applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", "ftp://host"])).toBe(`--connect takes the URL the sharing editor printed, e.g. http://192.168.1.20:${DEFAULT_SHARE_PORT}; got "ftp://host"`);
    });

    test("--share needs a project", async () => {
        expect(await usageErrorOf(["--share"])).toBe(SHARE_NEEDS_PROJECT);
    });

    test("the share port is a whole number up to 65535, 8090 when not given; --connect keeps only the URL's origin", () => {
        expect([sharePortOf(undefined), sharePortOf("0"), sharePortOf("9000")]).toEqual([DEFAULT_SHARE_PORT, 0, 9000]);
        for (const port of ["", "x", "1.5", "-1", "65536"]) expect(() => sharePortOf(port)).toThrow(`--port must be a whole number from 0 to 65535; got "${port}"`);
        expect(connectedOriginOf(`${REMOTE_URL}/editor.html?x=1`)).toBe(REMOTE_URL);
    });

    test("the terminal editor's command line carries the share or the connection", () => {
        expect(terminalEditorCommand(EDITED_PROJECT, undefined, terminalSharingArguments({host: "0.0.0.0", port: DEFAULT_SHARE_PORT, builds: SharedBuilds.Allowed})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT, "--share-host", "0.0.0.0", "--share-port", "8090", "--share-builds"]);
        expect(terminalEditorCommand(undefined, undefined, terminalConnectionArguments({url: REMOTE_URL, pairingCodeOrNone: "ABCD-EFGH-JKMN"})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--connect", REMOTE_URL, "--pairing-code", "ABCD-EFGH-JKMN"]);
    });
});
