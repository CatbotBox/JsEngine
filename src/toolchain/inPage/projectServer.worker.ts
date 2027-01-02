import "./pageProcess";
import {serveFetchRelay} from "../../editor/project/fetchRelayServing";
import type {FetchRelayServedPort} from "../../editor/project/fetchRelayServing";
import {IN_PAGE_PROJECTS_MANIFEST_FILE, isInPageProjectsManifest} from "../../editor/project/inPageProjects";
import {errorText} from "../../engine/debugging/errorText";
import {BrowserKeptFolders, browserFolderWatchSources} from "../../hosts/web/folders";
import {BrowserProjectStore} from "./browserProjectStore";
import {BrowserProjectLocks, MemoryProjectLocks} from "./projectLocks";
import {MemoryProjectStore} from "./projectStore";
import type {ProjectStore} from "./projectStore";
import {browserStorageRoom} from "./storageRoom";
import {MemoryFileSystem} from "../files/memoryFileSystem";
import {mountEngineSources} from "./engineSources";
import type {EngineSources} from "./engineSources";
import {exampleFilesOf} from "./exampleFiles";
import type {ExampleFilesDocument} from "./exampleFiles";
import {InPageProjectServer} from "./inPageProjectServer";
import {InPageToolchain} from "./inPageToolchain";

const PROJECT_ADDRESS_BASE = "http://in-page.invalid";
const scope = globalThis as unknown as FetchRelayServedPort & {readonly location: {readonly href: string}};

function absolute(url: string): string {
    return new URL(url, scope.location.href).href;
}

async function jsonAt(url: string): Promise<unknown> {
    const response = await fetch(absolute(url));
    if (!response.ok) throw new Error(`could not load ${url}: HTTP ${response.status}`);
    return await response.json();
}

async function browserStoreOrNone(): Promise<ProjectStore | undefined> {
    try {
        return await BrowserProjectStore.open(indexedDB);
    } catch (error) {
        console.warn(`projects are not kept: ${errorText(error)}`);
        return undefined;
    }
}

async function startServer(): Promise<InPageProjectServer> {
    const manifest = await jsonAt(IN_PAGE_PROJECTS_MANIFEST_FILE);
    if (!isInPageProjectsManifest(manifest)) throw new Error(`${IN_PAGE_PROJECTS_MANIFEST_FILE} does not list the parts of the editor`);
    const fileSystem = new MemoryFileSystem();
    const toolchain = jsonAt(manifest.engineSourcesUrl).then(sources => {
        mountEngineSources(fileSystem, sources as EngineSources);
        return new InPageToolchain(fileSystem, absolute(manifest.engineUrl));
    });
    toolchain.catch(() => undefined);
    const {storage, locks} = navigator, store = await browserStoreOrNone();
    return new InPageProjectServer({
        fileSystem,
        store: store ?? new MemoryProjectStore(),
        folders: new BrowserKeptFolders(indexedDB),
        folderWatch: browserFolderWatchSources(),
        keepsProjects: store !== undefined,
        locks: locks === undefined ? new MemoryProjectLocks() : new BrowserProjectLocks(locks),
        room: browserStorageRoom(storage),
        examples: manifest.examples,
        toolchain: () => toolchain,
        readExample: async name => exampleFilesOf(await jsonAt(manifest.examples.find(example => example.name === name)!.filesUrl) as ExampleFilesDocument),
    });
}

const server = startServer();
server.catch(() => undefined);

serveFetchRelay(scope, async (url, init) => await (await server).handle(new Request(new URL(url, PROJECT_ADDRESS_BASE), init as RequestInit)));
