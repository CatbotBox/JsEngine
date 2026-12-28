import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {pageFileVersions} from "../../hosts/web/fileVersions";
import {fileVersionOf} from "../fileVersion";
import {projectPageHtml} from "./projectPage";
import {fileVersionsIn, pageWithFileVersions} from "./siteFileVersions";
import type {VersionedGamePage} from "./siteFileVersions";

const PAGE: VersionedGamePage = {name: "demo/rock/web/index.html", siteFolder: "rock", bootstrap: "rock.js", filesItAsksFor: ["rock-gpu.js", "rock-gpu.worker.js", "jsengine.assets.json"]};
const ASKED = {"rock-gpu.js": "a1", "rock-gpu.worker.js": "a2", "jsengine.assets.json": "a3"};
const VERSIONS = {...ASKED, "rock.js": "b1", "demo.css": "c1", "coi-serviceworker.js": "d1", "favicon.ico": "e1", "sounds/hum.wav": "f1"};
const HANDLER = `onerror="document.body.textContent='This page is out of date. Reload it.'"`;
const LISTED = /<script type="application\/json" id="file-versions">([^<]*)<\/script>\n<\/head>/;

function listedOn(page: string): unknown {
    return pageFileVersions({getElementById: () => ({textContent: LISTED.exec(page)?.[1] ?? null})});
}

function handWritten(head: string, script: string): string {
    return `<!doctype html>\n<html>\n<head>\n${head}\n</head>\n<body>${script}</body>\n</html>\n`;
}

describe("the versions of a built folder", () => {
    test("are those of the files as they are stored, by path in the folder and in order", () => {
        const folder = mkdtempSync(join(tmpdir(), "jsengine-versions-"));
        try {
            mkdirSync(join(folder, "sounds"));
            writeFileSync(join(folder, "sounds", "x.wav.gz.part0"), "zipped");
            writeFileSync(join(folder, "a.js"), "code");
            const versions = fileVersionsIn(folder, ["sounds/x.wav.gz.part0", "a.js"]);
            expect(Object.entries(versions)).toEqual([["a.js", fileVersionOf(Buffer.from("code"))], ["sounds/x.wav.gz.part0", fileVersionOf(Buffer.from("zipped"))]]);
        } finally {
            rmSync(folder, {recursive: true, force: true});
        }
    });
});

describe("a page with file versions", () => {
    test("a generated page asks for its bootstrap and stylesheet by version and lists what it asks for itself", () => {
        const html = projectPageHtml({title: "Rock", defaultBackend: "gpu", start: "click", script: "rock.js", stylesheet: "demo.css", isolationScript: "coi-serviceworker.js", favicon: "favicon.ico"});
        const page = pageWithFileVersions(html, PAGE, VERSIONS);
        for (const expected of [`<script type="module" src="rock.js?v=b1" ${HANDLER}></script>`, `<link rel="stylesheet" href="demo.css?v=c1">`, `<script src="coi-serviceworker.js"></script>`, `<link rel="icon" href="favicon.ico">`]) {
            expect([expected, page.includes(expected)]).toEqual([expected, true]);
        }
        expect(listedOn(page)).toEqual(ASKED);
    });

    test("a hand-written page keeps its own way of naming the files", () => {
        const html = handWritten(`<link href="/rock/demo.css" rel="stylesheet">`, `<script src="./rock.js" type="module"></script>`), page = pageWithFileVersions(html, PAGE, VERSIONS);
        expect([page.includes(`<link href="/rock/demo.css?v=c1" rel="stylesheet">`), page.includes(`<script src="./rock.js?v=b1" ${HANDLER} type="module"></script>`)]).toEqual([true, true]);
        expect(listedOn(page)).toEqual(ASKED);
    });

    test("leaves files of other sites, unknown files and addresses with a query of their own alone", () => {
        const links = [`<link rel="stylesheet" href="https://fonts.example/demo.css">`, `<link rel="stylesheet" href="other.css">`, `<link rel="stylesheet" href="demo.css?theme=dark">`];
        const page = pageWithFileVersions(handWritten(links.join("\n"), ""), PAGE, VERSIONS);
        expect(links.filter(link => !page.includes(link))).toEqual([]);
    });
});
