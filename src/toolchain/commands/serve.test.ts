import {describe, expect, test} from "../../engine/testing/harness";
import {usageErrorOf} from "../testing/cliFailures";
import {serveCommand} from "./serve";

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
