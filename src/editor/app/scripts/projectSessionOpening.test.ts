import {World} from "@jsengine/engine/core";
import {LaunchParameters} from "@jsengine/engine/project";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {ProjectServerProbe} from "../../model/projectStart";
import {provideProjectWorldHost} from "../../model/providedProjectWorldHost";
import {NESTED_EDITOR_RIGHTS, NESTED_PROJECT_NEEDED, NO_OWNER_RIGHTS, OPEN_FROM_LOCALHOST_PAGE, ownerRightsOf} from "../../project/ownerRights";
import type {OwnerRights} from "../../project/ownerRights";
import {HTTP_FORBIDDEN, HTTP_UNAUTHORIZED, projectApiUrl} from "../../project/projectServerApi";
import {EditorAppProject} from "./editorAppProject";
import {projectOpenerOf} from "./projectSessionOpening";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const ORIGIN = "http://localhost:8080";
const OWN = {build: true, pickFolder: false, browse: true, showInFolder: false, openExternally: false};
const SHARED = {...OWN, browse: false, sharedProjectOnly: true};
const OWNER = ownerRightsOf("key");

let withdraw: () => void = () => undefined;

interface Server {
    readonly status: number;
    readonly capabilities?: object;
}

function openerWith(ownerRights: OwnerRights, {status, capabilities = {}}: Server, serverOrigin?: string) {
    withdraw = provideProjectWorldHost({
        fetch: async (url: string) => {
            const connecting = url === projectApiUrl("capabilities"), given = connecting ? status : HTTP_FORBIDDEN;
            const text = JSON.stringify(connecting ? capabilities : {error: "refused"});
            return {ok: given === HTTP_OK, status: given, body: null, text: async () => text, arrayBuffer: async () => new ArrayBuffer(0)};
        },
        spawnWorker: () => {
            throw new Error("no project opens here");
        },
        createCanvas: () => {
            throw new Error("no canvas here");
        },
        ownerRights,
        ...(serverOrigin === undefined ? {} : {serverOrigin}),
    });
    const world = new World({platform: new MemoryPlatform()});
    world.resources.insert(LaunchParameters.fromQuery(""));
    insertRenderBackendMarker(world, "cells");
    return projectOpenerOf(world, world.resources.getOrCreate(EditorAppProject));
}

afterEach(() => withdraw());

describe("what the start screen learns of the project server", () => {
    async function probed(ownerRights: OwnerRights, server: Server, serverOrigin?: string): Promise<ProjectServerProbe> {
        const probe = await openerWith(ownerRights, server, serverOrigin).probe!();
        withdraw();
        return probe;
    }

    test("an owner may open folders; a page without the key and an editor inside Play may not, and say what to do", async () => {
        for (const origin of [undefined, ORIGIN]) {
            expect(await probed(OWNER, {status: HTTP_OK, capabilities: OWN}, origin)).toEqual({kind: "local"});
            expect(await probed(NO_OWNER_RIGHTS, {status: HTTP_OK, capabilities: OWN}, origin)).toEqual({kind: "refused", problem: OPEN_FROM_LOCALHOST_PAGE});
            expect(await probed(NESTED_EDITOR_RIGHTS, {status: HTTP_OK, capabilities: OWN}, origin)).toEqual({kind: "refused", problem: NESTED_PROJECT_NEEDED});
        }
    });

    test("a visitor of a shared project has no key and is sent to the shared project", async () => {
        for (const server of [{status: HTTP_OK, capabilities: SHARED}, {status: HTTP_UNAUTHORIZED}]) expect(await probed(NO_OWNER_RIGHTS, server, ORIGIN)).toEqual({kind: "shared", label: ORIGIN});
    });

    test("where no server answers nothing is refused yet", async () => {
        expect(await probed(NO_OWNER_RIGHTS, {status: HTTP_NOT_FOUND}, ORIGIN)).toEqual({kind: "local"});
    });
});

test("an editor inside Play that opens another folder than the named one says how to name it", async () => {
    const opening = await openerWith(NESTED_EDITOR_RIGHTS, {status: HTTP_OK, capabilities: OWN}).open("demo/3d");
    expect(opening).toEqual({kind: "failed", problem: `Could not open demo/3d: ${NESTED_PROJECT_NEEDED}`});
});
