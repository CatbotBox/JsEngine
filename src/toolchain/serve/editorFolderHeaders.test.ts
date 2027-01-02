import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {ISOLATION_HEADERS} from "../../hosts/desktop";
import {webSiteProjectFolders, editorAppFolder} from "../projectSites";
import {NO_PROJECTS_ON_A_WEBSITE, ONLY_THE_EDITOR_IS_PLAIN, serveSite, SiteOffer} from "./devServer";
import {EDITOR_SITE_FOLDER, editorFolderHeaders, staticEditorFolderHeaders} from "./editorFolderHeaders";
import {configuredPublicAddresses, publicAddressesIn} from "./publicAddresses";
import {productionSiteResponder, VersionedCaching} from "./siteFiles";

const HOST = "games.example";
const PUBLIC_ADDRESS = "https://play.example:8443";
const PAGE_TEXT = "the page";
const FILES = ["index.html", "app/index.html", "app/app-gpu.worker.js", "app/inPage/engine.js", "app/inPage/projectServer.worker.js", "marble/index.html", "application/index.html"];
const LONGEST_HEADER_LINE = 2000;

let folder: string;

beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "jsengine-editor-folder-"));
    for (const file of FILES) {
        mkdirSync(join(folder, file, ".."), {recursive: true});
        writeFileSync(join(folder, file), PAGE_TEXT);
    }
});

afterEach(() => rmSync(folder, {recursive: true, force: true}));

async function answerAt(path: string, headers: Readonly<Record<string, string>> = {}, publicAddresses: readonly string[] = []): Promise<Response> {
    const respond = productionSiteResponder(folder, {headers: ISOLATION_HEADERS, versionedCaching: VersionedCaching.Forever}, {setHeaders: editorFolderHeaders(publicAddresses)});
    return (await respond(new Request(`http://${HOST}${path}`, {headers: {host: HOST, ...headers}})))!;
}

async function headersAt(...asked: Parameters<typeof answerAt>): Promise<Headers> {
    return (await answerAt(...asked)).headers;
}

function policyPart(headers: Headers, name: string): string | undefined {
    return headers.get("Content-Security-Policy")?.split("; ").find(part => part.startsWith(`${name} `));
}

describe("the headers of the editor's folder on a website", () => {
    test("everything in the folder may reach only the folder", async () => {
        const headers = await headersAt(`${EDITOR_SITE_FOLDER}app-gpu.worker.js`);
        expect(policyPart(headers, "connect-src")).toBe(`connect-src https://${HOST}/app/ http://${HOST}/app/`);
        expect(policyPart(headers, "default-src")).toBe("default-src 'none'");
        expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    });

    test("no spelling of an address serves one of its files without them", async () => {
        for (const path of ["/app/", "/app", "/%61pp/", "/%61pp/index.html", "//app/", "//app/index.html", "/app//index.html", "/APP/", "/App/Index.html", "/app%2f", "/x/..%2fapp/", "/app/%69nPage/engine.js", "/app%2f../marble/"]) {
            const answer = await answerAt(path), text = await answer.text();
            expect([path, text !== PAGE_TEXT || answer.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'") === true]).toEqual([path, true]);
            expect([path, text === PAGE_TEXT && path !== "/app/"]).toEqual([path, false]);
        }
        expect(new URL((await headersAt("/%61pp/")).get("Location")!, `http://${HOST}/%61pp/`).pathname).toBe("/app/");
        expect((await headersAt("//app/")).get("Location")).toBe("/app/");
    });

    test("only a configured address replaces the one of the Host header", async () => {
        const forwarded = {"x-forwarded-host": "elsewhere.example"};
        expect(policyPart(await headersAt(EDITOR_SITE_FOLDER, forwarded), "connect-src")).toBe(`connect-src https://${HOST}/app/ http://${HOST}/app/`);
        expect(policyPart(await headersAt(EDITOR_SITE_FOLDER, forwarded, [PUBLIC_ADDRESS]), "connect-src")).toBe(`connect-src ${PUBLIC_ADDRESS}/app/`);
        expect(policyPart(await headersAt(EDITOR_SITE_FOLDER, {host: "evil.example/; connect-src *"}), "connect-src")).toBe("connect-src ");
    });

    test("only the prebuilt engine can be loaded by code without an origin", async () => {
        expect((await headersAt(`${EDITOR_SITE_FOLDER}inPage/engine.js`)).get("Access-Control-Allow-Origin")).toBe("*");
        expect((await headersAt(`${EDITOR_SITE_FOLDER}inPage/projectServer.worker.js`)).has("Access-Control-Allow-Origin")).toBe(false);
    });

    test("games keep their headers", async () => {
        for (const path of ["/", "/marble/", "/application/"]) expect([path, (await headersAt(path)).has("Content-Security-Policy")]).toEqual([path, false]);
    });

    test("a host of plain files gets the same policy in its headers file", async () => {
        const served = (await headersAt(EDITOR_SITE_FOLDER, {}, [PUBLIC_ADDRESS])).get("Content-Security-Policy")!;
        const lines = staticEditorFolderHeaders([PUBLIC_ADDRESS]).split("\n");
        expect(lines.slice(0, 2)).toEqual(["/app/*", `  Content-Security-Policy: ${served}`]);
        expect(lines.slice(2)).toEqual(["/app/inPage/engine.js", "  Access-Control-Allow-Origin: *", ""]);
        expect(staticEditorFolderHeaders([]).split("\n")[1]).toBe(`  Content-Security-Policy: ${served.replaceAll(`${PUBLIC_ADDRESS}/app/`, "'self'")}`);
        expect(lines.every(line => line.length < LONGEST_HEADER_LINE)).toBe(true);
    });
});

describe("the address visitors open", () => {
    test("is a web address without a path", () => {
        expect(publicAddressesIn("https://play.example, http://localhost:8094/", "--public-address")).toEqual(["https://play.example", "http://localhost:8094"]);
        expect(configuredPublicAddresses(PUBLIC_ADDRESS, "--public-address")).toEqual([PUBLIC_ADDRESS]);
        for (const text of ["", "play.example", "ftp://play.example", "https://play.example/app/", "https://a@play.example", "https://play.example; connect-src *"]) expect(() => publicAddressesIn(text, "--public-address")).toThrow("--public-address needs the address visitors open");
    });
});

describe("the public website", () => {
    test("is built without the editor", () => {
        expect(webSiteProjectFolders().includes(editorAppFolder())).toBe(false);
    });

    test("never starts a project server", async () => {
        const sharing = {terms: {}, sharedFolderOrNone: undefined} as unknown as Parameters<typeof serveSite>[0]["editor"];
        const refusal = await serveSite({prod: true, build: false, isolated: true, editor: sharing}).then(() => "served", (error: Error) => error.message);
        expect(refusal).toBe(NO_PROJECTS_ON_A_WEBSITE);
    });

    test("with the editor alone has no scores and no matches", async () => {
        for (const options of [{prod: true, online: {dataFolder: folder}}, {prod: false}]) {
            const refusal = await serveSite({...options, build: false, isolated: true, offer: SiteOffer.OnlyTheEditor}).then(() => "served", (error: Error) => error.message);
            expect(refusal).toBe(ONLY_THE_EDITOR_IS_PLAIN);
        }
    });
});
