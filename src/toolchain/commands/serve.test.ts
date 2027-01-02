import {describe, expect, test} from "../../engine/testing/harness";
import {usageErrorOf} from "../testing/cliFailures";
import {serveCommand} from "./serve";

const NEEDS_PORT = "--port needs a port number, e.g. --port 8094; got ";
const NEEDS_ONLINE = "--online-data applies to a server with online scores (--prod without --no-online, or --online) only; drop it";

describe("the online options of jsengine serve", () => {
    test("belong to the server they change", async () => {
        expect(await usageErrorOf(serveCommand(["--no-online"]))).toBe("--no-online applies to --prod only; drop it");
        expect(await usageErrorOf(serveCommand(["--prod", "--online"]))).toBe("--online applies to the dev server (--prod has online scores anyway) only; drop it");
        expect(await usageErrorOf(serveCommand(["--online-data", "scores"]))).toBe(NEEDS_ONLINE);
        expect(await usageErrorOf(serveCommand(["--prod", "--no-online", "--online-data", "scores"]))).toBe(NEEDS_ONLINE);
    });

    test("--online-data needs a folder", async () => {
        expect(await usageErrorOf(serveCommand(["--prod", "--online-data"]))).toBe("--online-data needs a value, e.g. --online-data <value>");
        expect(await usageErrorOf(serveCommand(["--prod", "--online-data="]))).toBe("--online-data needs a folder, e.g. --online-data ../scores");
    });
});

describe("where jsengine serve offers the site", () => {
    test("the editor alone is a production server without online options", async () => {
        expect(await usageErrorOf(serveCommand(["--only-editor"]))).toBe("--only-editor applies to --prod only; drop it");
        expect(await usageErrorOf(serveCommand(["--prod", "--only-editor", "--online-data", "scores"]))).toBe(NEEDS_ONLINE);
        expect(await usageErrorOf(serveCommand(["--prod", "--only-editor", "--no-online"]))).toBe("--no-online applies to a server with games (--only-editor never has online scores) only; drop it");
    });

    test("the public address and the port have to be usable", async () => {
        expect(await usageErrorOf(serveCommand(["--public-address", "https://games.example"]))).toBe("--public-address applies to --prod only; drop it");
        expect((await usageErrorOf(serveCommand(["--prod", "--no-build", "--public-address", "games.example"])))!.startsWith("--public-address needs the address visitors open")).toBe(true);
        for (const port of ["x", "-1", "70000"]) expect(await usageErrorOf(serveCommand(["--prod", "--no-build", `--port=${port}`]))).toBe(`${NEEDS_PORT}"${port}"`);
    });
});
