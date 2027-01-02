import {describe, expect, test} from "../../engine/testing/harness";
import {DEFAULT_GAME_TARGET} from "../project/editorSettings";
import type {HttpFetch, HttpResponseLike} from "../project/httpFetch";
import {ownerRightsOf} from "../project/ownerRights";
import type {OwnerRights} from "../project/ownerRights";
import type {ProjectCapabilities} from "../project/projectServerApi";
import type {StreamingFetch, StreamingResponse} from "../project/serverEvents";
import {FAKE_PROJECT_ID, FAKE_PROJECT_NAME} from "./fakeProjectSharing";
import type {ProjectSharingAccess} from "./projectSharingAccess";
import {openProjectWorld} from "./projectWorldOpening";

const HTTP_OK = 200;
const PROJECT_PATH = "/games/marble";
const OWNERS: ProjectCapabilities = {build: true, pickFolder: false, browse: true, showInFolder: false, openExternally: false};
const SHARED: ProjectCapabilities = {build: false, pickFolder: false, browse: false, showInFolder: false, openExternally: false, sharedProjectOnly: true};
const OPENED = {id: FAKE_PROJECT_ID, path: PROJECT_PATH, validation: {ok: true, manifest: {name: FAKE_PROJECT_NAME}}};
const BUILT = {workerUrl: "/worker.js", gameTarget: DEFAULT_GAME_TARGET, warnings: []};

function response(body: unknown): HttpResponseLike & StreamingResponse {
    const text = JSON.stringify(body);
    return {ok: true, status: HTTP_OK, body: null, text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer};
}

function serverWith(capabilities: ProjectCapabilities): HttpFetch & StreamingFetch {
    return async (url: string) => {
        if (url.endsWith("/capabilities")) return response(capabilities);
        if (url.endsWith("/open") || url.endsWith("/shared")) return response(OPENED);
        return response(url.endsWith("build") ? BUILT : {});
    };
}

async function accessWith(capabilities: ProjectCapabilities, ownerRights: OwnerRights): Promise<ProjectSharingAccess["kind"] | undefined> {
    const opened = await openProjectWorld({fetch: serverWith(capabilities), ownerRights}, PROJECT_PATH, () => DEFAULT_GAME_TARGET, () => undefined);
    return opened?.services.sharing.kind;
}

describe("opening a project on a project server", () => {
    test("gives the sharing to the page with the owner's key, and to nobody who joined through a shared project", async () => {
        const withKey = ownerRightsOf("key"), withoutKey = ownerRightsOf(undefined);
        expect([await accessWith(OWNERS, withKey), await accessWith(OWNERS, withoutKey)]).toEqual(["owner", "refused"]);
        expect([await accessWith(SHARED, withKey), await accessWith(SHARED, withoutKey)]).toEqual(["visitor", "visitor"]);
    });
});
