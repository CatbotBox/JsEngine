import {IN_PAGE_PROJECTS_FOLDER, IN_PAGE_PROJECTS_MANIFEST, isInPageProjectsManifest} from "../project/inPageProjects";
import type {ExampleProject} from "../project/inPageProjects";
import type {OwnerRights} from "../project/ownerRights";
import {ProjectServerClient} from "../project/projectServerClient";
import {relayedFetchOver} from "../project/relayedFetch";
import type {FetchRelayPort} from "../project/relayedFetch";
import type {HttpFetch} from "../project/httpFetch";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";
import {GameIsolation, NOT_ISOLATED_TEXT, probedGameIsolation} from "./gameIsolation";
import {isolatedBundleWorkers} from "./isolatedBundleWorkers";
import {libraryProjectKey} from "./libraryProjectKeys";
import type {ProjectWorldHost} from "./projectWorldSession";
import {BundleStackMapper} from "./stackMapper";

export interface InPageProjects {
    readonly host: ProjectWorldHost;
    readonly examples: readonly ExampleProject[];
    readonly gamesProblemOrNone: string | undefined;
}

export interface InPageProjectsPage {
    readonly baseUrl: string;
    readonly fetchPageFile: HttpFetch;
    readonly spawnScript: ScriptWorkerSpawner;
}

export const IN_PAGE_SHARING_PROBLEM = "A project in the editor on a website cannot be shared; the editor you run on your own computer can share one.";

const NO_SHARING: OwnerRights = {kind: "refused", sharingProblem: IN_PAGE_SHARING_PROBLEM, openingProblem: IN_PAGE_SHARING_PROBLEM};

export const GAMES_CANNOT_FETCH = "A game in the editor on a website cannot load addresses";

function refusedToGames(): Promise<never> {
    return Promise.reject(new Error(GAMES_CANNOT_FETCH));
}

async function bundleText(fetch: HttpFetch, url: string): Promise<string | undefined> {
    const response = await fetch(url).catch(() => undefined);
    return response?.ok === true ? await response.text() : undefined;
}

export async function inPageProjectsOrNone(host: ProjectWorldHost, {baseUrl, fetchPageFile, spawnScript}: InPageProjectsPage): Promise<InPageProjects | undefined> {
    const response = await fetchPageFile(new URL(IN_PAGE_PROJECTS_MANIFEST, baseUrl).href).catch(() => undefined);
    if (response?.ok !== true) return undefined;
    const manifest = JSON.parse(await response.text()) as unknown;
    if (!isInPageProjectsManifest(manifest)) return undefined;
    const server = spawnScript(new URL(`${IN_PAGE_PROJECTS_FOLDER}/${manifest.serverUrl}`, baseUrl).href);
    const fetch = relayedFetchOver(server as FetchRelayPort), isolation = await probedGameIsolation(spawnScript);
    return {
        gamesProblemOrNone: isolation === GameIsolation.Missing ? NOT_ISOLATED_TEXT : undefined,
        examples: manifest.examples,
        host: {
            ...host,
            fetch,
            fetchForGame: refusedToGames,
            serverOrigin: undefined,
            ownerRights: NO_SHARING,
            storageKeyOf: libraryProjectKey,
            spawnWorker: isolatedBundleWorkers(fetch, baseUrl, spawnScript, isolation),
            stackMapper: new BundleStackMapper(baseUrl, url => bundleText(fetch, url)),
        },
    };
}

export async function answersProjects(host: ProjectWorldHost): Promise<boolean> {
    return (await ProjectServerClient.connection(host.fetch)).kind !== "absent";
}
