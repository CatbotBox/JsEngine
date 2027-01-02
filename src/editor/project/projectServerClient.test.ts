import {errorText} from "../../engine/debugging/errorText";
import {describe, expect, test} from "../../engine/testing/harness";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {NESTED_EDITOR_RIGHTS, NESTED_PROJECT_NEEDED, NO_OWNER_RIGHTS, OPEN_FROM_LOCALHOST_PAGE, ownerRightsOf} from "./ownerRights";
import type {OwnerRights} from "./ownerRights";
import {HTTP_FORBIDDEN, PROJECT_API_PREFIX} from "./projectServerApi";
import type {ProjectCapabilities} from "./projectServerApi";
import {ProjectServerClient} from "./projectServerClient";
import type {StreamingFetch, StreamingResponse} from "./serverEvents";
import {OWNER_KEY_HEADER} from "./sharingApi";

const KEY = "owner-key";
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const CAPABILITIES: ProjectCapabilities = {build: true, pickFolder: true, browse: true, showInFolder: true, openExternally: true};
const NOT_A_FOLDER = "/games/marble is not a folder";
const SERVERS_REFUSAL = "only the owner's own editor page can do this";
const SHARED_SERVERS_REFUSAL = "this server shares one project with other machines";

interface Asked {
    readonly route: string;
    readonly keyOrNone: string | undefined;
}

async function connected(rights: OwnerRights, status: number = HTTP_OK, answer: unknown = {}, capabilities: ProjectCapabilities = CAPABILITIES): Promise<{readonly client: ProjectServerClient, readonly asked: Asked[]}> {
    const asked: Asked[] = [];
    const fetch = async (url: string, init?: HttpRequestInit): Promise<HttpResponseLike & StreamingResponse> => {
        const route = url.slice(PROJECT_API_PREFIX.length), isConnecting = route === "capabilities";
        asked.push({route, keyOrNone: init?.headers?.[OWNER_KEY_HEADER]});
        const text = JSON.stringify(isConnecting ? capabilities : answer), given = isConnecting ? HTTP_OK : status;
        return {ok: given === HTTP_OK, status: given, body: null, text: async () => text, arrayBuffer: async () => new ArrayBuffer(0)};
    };
    const client = await ProjectServerClient.connect(fetch as HttpFetch & StreamingFetch, rights);
    if (client === undefined) throw new Error("the server answers its capabilities");
    return {client, asked};
}

function problemOf(answer: Promise<unknown>): Promise<string> {
    return answer.then(() => "", errorText);
}

describe("the owner's key", () => {
    test("goes with the requests that reach beyond the project, change its files or allow its controls, and with no other", async () => {
        const {client, asked} = await connected(ownerRightsOf(KEY));
        const events = client.events("p1"), files = client.files("p1", "Marble", events);
        for (const ask of [
            () => client.open("/games/marble"), () => client.create("/games/new", "New"), () => client.browse(undefined), () => client.pickFolder(),
            () => files.openExternally!("game.ts"), () => files.showInFolder!("game.ts"),
            () => client.shared(), () => client.build("p1"), () => client.latestBuild("p1"), () => client.packageProject("p1"), () => client.editorSettings("p1"),
            () => files.list(), () => files.read("menu.ts"), () => files.makeDirectory("art"), () => files.write("game.ts", ""), () => files.remove("menu.ts"), () => files.move({moves: [{from: "game.ts", to: "main.ts"}], updates: {}}),
            () => client.allowControls("p1", "revision"),
        ]) await ask().catch(() => undefined);
        events.close();
        const carrying = (keyOrNone: string | undefined): string[] => [...new Set(asked.filter(each => each.keyOrNone === keyOrNone).map(({route}) => route))];
        expect(carrying(KEY)).toEqual(["open", "create", "browse", "pick-folder", "p1/open-external", "p1/show-in-folder", "p1/file/game.ts", "p1/rename", "p1/allow-controls"]);
        expect(carrying(undefined)).toEqual(["capabilities", "shared", "p1/build", "p1/latest-build", "p1/package", "p1/editor-settings", "p1/files", "p1/file/menu.ts", "p1/mkdir", "p1/events"]);
    });

    test("stays with the owner's own server: an editor that visits a shared project sends it nowhere", async () => {
        const {client, asked} = await connected(ownerRightsOf(KEY), HTTP_OK, {}, {...CAPABILITIES, sharedProjectOnly: true});
        const events = client.events("p1"), files = client.files("p1", "Marble", events);
        for (const ask of [() => files.write("game.ts", ""), () => files.move({moves: [{from: "game.ts", to: "main.ts"}], updates: {}}), () => files.openExternally!("game.ts")]) await ask().catch(() => undefined);
        events.close();
        expect([asked.length > 3, asked.filter(({keyOrNone}) => keyOrNone !== undefined)]).toEqual([true, []]);
    });

    test("an editor without it asks without a key, and says where to open a project when it is refused", async () => {
        for (const [rights, problem] of [[NO_OWNER_RIGHTS, OPEN_FROM_LOCALHOST_PAGE], [NESTED_EDITOR_RIGHTS, NESTED_PROJECT_NEEDED]] as const) {
            const {client, asked} = await connected(rights, HTTP_FORBIDDEN, {error: SERVERS_REFUSAL});
            for (const ask of [() => client.open("/games/marble"), () => client.create("/games/new", "New"), () => client.browse(undefined), () => client.pickFolder()]) expect(await problemOf(ask())).toBe(problem);
            expect(asked.filter(({keyOrNone}) => keyOrNone !== undefined)).toEqual([]);
        }
    });

    test("any other answer of the server is passed on, with the key and without it", async () => {
        expect(await problemOf((await connected(NO_OWNER_RIGHTS, HTTP_NOT_FOUND, {error: NOT_A_FOLDER})).client.open("/games/marble"))).toBe(NOT_A_FOLDER);
        expect(await problemOf((await connected(ownerRightsOf(KEY), HTTP_FORBIDDEN, {error: SERVERS_REFUSAL})).client.open("/games/marble"))).toBe(SERVERS_REFUSAL);
    });

    test("a visitor hears the shared server's own reason", async () => {
        const {client} = await connected(NO_OWNER_RIGHTS, HTTP_FORBIDDEN, {error: SHARED_SERVERS_REFUSAL}, {...CAPABILITIES, sharedProjectOnly: true});
        expect(await problemOf(client.open("/games/marble"))).toBe(SHARED_SERVERS_REFUSAL);
    });
});
