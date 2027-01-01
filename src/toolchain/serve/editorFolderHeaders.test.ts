import {describe, expect, test} from "../../engine/testing/harness";
import {webSiteProjectFolders, editorAppFolder} from "../projectSites";
import {NO_PROJECTS_ON_A_WEBSITE, serveSite} from "./devServer";
import {EDITOR_SITE_FOLDER, withEditorFolderHeaders} from "./editorFolderHeaders";

const HOST = "games.example";
const TUNNEL_HOST = "play.example:8443";

async function headersAt(path: string, headers: Readonly<Record<string, string>> = {}): Promise<Headers> {
    const respond = withEditorFolderHeaders(async () => new Response("", {headers: {Vary: "Accept-Encoding"}}));
    return (await respond(new Request(`http://${HOST}${path}`, {headers: {host: HOST, ...headers}})))!.headers;
}

function policyPart(headers: Headers, name: string): string | undefined {
    return headers.get("Content-Security-Policy")?.split("; ").find(part => part.startsWith(`${name} `));
}

describe("the headers of the editor's folder on a website", () => {
    test("everything in the folder may reach only the folder, under each name the site has", async () => {
        const own = await headersAt(`${EDITOR_SITE_FOLDER}app-gpu.worker.js`);
        expect(policyPart(own, "connect-src")).toBe(`connect-src https://${HOST}/app/ http://${HOST}/app/`);
        expect(policyPart(own, "default-src")).toBe("default-src 'none'");
        const tunnelled = await headersAt(EDITOR_SITE_FOLDER, {"x-forwarded-host": TUNNEL_HOST});
        expect(policyPart(tunnelled, "connect-src")).toBe(`connect-src https://${HOST}/app/ http://${HOST}/app/ https://${TUNNEL_HOST}/app/ http://${TUNNEL_HOST}/app/`);
        expect(tunnelled.get("Vary")).toBe("Accept-Encoding, X-Forwarded-Host");
    });

    test("a forwarded name cannot add anything else to the policy", async () => {
        const headers = await headersAt(EDITOR_SITE_FOLDER, {"x-forwarded-host": "evil.example/; connect-src *, two words, https://evil.example, *"});
        expect(policyPart(headers, "connect-src")).toBe(`connect-src https://${HOST}/app/ http://${HOST}/app/`);
    });

    test("only the prebuilt engine can be loaded by code without an origin", async () => {
        expect((await headersAt(`${EDITOR_SITE_FOLDER}inPage/engine.js`)).get("Access-Control-Allow-Origin")).toBe("*");
        expect((await headersAt(`${EDITOR_SITE_FOLDER}inPage/projectServer.worker.js`)).has("Access-Control-Allow-Origin")).toBe(false);
    });

    test("games keep their headers", async () => {
        expect((await headersAt("/marble/marble.js")).has("Content-Security-Policy")).toBe(false);
        expect((await headersAt("/application/")).has("Content-Security-Policy")).toBe(false);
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
});
