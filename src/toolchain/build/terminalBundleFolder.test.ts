import {mkdtempSync, realpathSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {expect, test} from "../../engine/testing/harness";
import {TERMINAL_BUNDLE_BANNER, TERMINAL_BUNDLE_DEFINES} from "./terminalBundleFolder";

test("a terminal bundle doesn't name the folder it was built in and finds its own folder when it runs", async () => {
    const sources = realpathSync(mkdtempSync(join(tmpdir(), "bundle-sources-"))), site = realpathSync(mkdtempSync(join(tmpdir(), "bundle-site-")));
    try {
        const entry = join(sources, "main.ts"), bundle = join(site, "main.js");
        writeFileSync(entry, "process.stdout.write(`${__dirname}/..`);");
        const built = await Bun.build({entrypoints: [entry], target: "bun", minify: true, define: TERMINAL_BUNDLE_DEFINES, banner: TERMINAL_BUNDLE_BANNER});
        const text = await built.outputs[0].text();
        expect(text.includes(sources)).toBe(false);
        writeFileSync(bundle, text);
        expect(Bun.spawnSync([process.execPath, bundle]).stdout.toString()).toBe(`${site}/..`);
    } finally {
        rmSync(sources, {recursive: true});
        rmSync(site, {recursive: true});
    }
});
