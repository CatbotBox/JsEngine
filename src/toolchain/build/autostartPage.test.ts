import {readdirSync, existsSync, readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {AUTOSTART_HEAD, projectPageHtml, withAutostartHead} from "./projectPage";
import {PAGE_AUTOSTARTS, startsByItself} from "../../engine/project/pageAutostart";
import {renderBackendFromQuery} from "../../hosts/web/pageQueryParameters";

const DEMO = join(__dirname, "..", "..", "..", "demo");
const HAND_WRITTEN_PAGE = join("web", "index.html");
const HEAD_SCRIPT = /<script>(if \(new URLSearchParams.*)<\/script>/;
const PLAY_HIDDEN = "[data-autostart=\"on\"] #play";
const HINT_HIDDEN = "[data-autostart=\"on\"] #focus-hint";
const STARTING = ["?autostart=1", "?backend=gpu&autostart=1", "?autostart=1&backend=cells&cols=80", "?cols=80&autostart=1#x"];
const WAITING = ["", "?", "?autostart", "?autostart=", "?autostart=0", "?autostart=true", "?autostart=11", "?Autostart=1", "?backend=pixels"];

function headScriptAutostarts(html: string, search: string): boolean {
    const dataset: {autostart?: string} = {};
    const script = HEAD_SCRIPT.exec(html)![1];
    new Function("location", "document", script)({search: new URL(search, "https://example.test/").search}, {documentElement: {dataset}});
    return dataset.autostart !== undefined;
}

function shippedPages(): {readonly name: string, readonly html: string}[] {
    const generated = projectPageHtml({title: "Rock", defaultBackend: "gpu", start: "click", script: "rock.js", stylesheet: "demo.css", isolationScript: "coi-serviceworker.js", favicon: "favicon.ico"});
    const handWritten = readdirSync(DEMO).map(name => ({name, file: join(DEMO, name, HAND_WRITTEN_PAGE)})).filter(({file}) => existsSync(file));
    return [{name: "generated", html: generated}, ...handWritten.map(({name, file}) => ({name, html: readFileSync(file, "utf8")}))];
}

describe("?autostart=1", () => {
    test("is read beside the other parameters, and nothing but 1 asks for it", () => {
        expect(STARTING.map(search => startsByItself(new URL(search, "https://example.test/").search, undefined))).toEqual(STARTING.map(() => true));
        expect(WAITING.map(search => startsByItself(search, undefined))).toEqual(WAITING.map(() => false));
        expect(renderBackendFromQuery("?autostart=1&backend=gpu")).toBe("gpu");
    });

    test("a page that starts by itself does so unless its address says 0, and no other page does", () => {
        expect(["", "?backend=gpu", "?autostart=1", "?autostart=0"].map(search => startsByItself(search, PAGE_AUTOSTARTS))).toEqual([true, true, true, false]);
        expect(["", "?autostart=1"].map(search => startsByItself(search, "off"))).toEqual([false, true]);
    });

    test("the generated page and every hand-written demo page hide the play button and the focus hint in their head, before the body is parsed", () => {
        const pages = shippedPages();
        expect(pages.map(({name}) => name).sort()).toEqual(["2d", "3d", "generated", "swarm"]);
        for (const {name, html} of pages) {
            const page = withAutostartHead(html, name);
            const head = page.slice(0, page.indexOf("</head>"));
            expect(head.includes(PLAY_HIDDEN) && head.includes(HINT_HIDDEN) && HEAD_SCRIPT.test(head)).toBe(true);
            expect(page.replace(readFileSync(AUTOSTART_HEAD, "utf8"), "")).toBe(html);
        }
    });

    test("the head script and the world page agree on every query", () => {
        const page = withAutostartHead("<head></head>", "page");
        for (const search of [...STARTING, ...WAITING]) expect(headScriptAutostarts(page, search)).toBe(startsByItself(new URL(search, "https://example.test/").search, undefined));
    });

    test("a page without a head is an error that names the page", () => {
        expect(() => withAutostartHead("<body></body>", "demo/rock/web/index.html")).toThrow("demo/rock/web/index.html has no </head>");
    });
});
