import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {Mesh} from "../../engine/rendering/3d/mesh";
import {MESH_ASSET_TYPE} from "../../engine/rendering/3d/meshAssetType";
import {MESH_ASSET_TYPE_NAME} from "../../engine/scene/fieldSchema";
import {platformSceneAssetLoader} from "../../engine/scene/sceneAssets";
import type {SceneAssetLoader} from "../../engine/scene/sceneAssets";
import {ProjectFileSource} from "../project/projectFileSource";
import type {ProjectFilesChannel} from "../project/projectFileSource";
import {PROJECT_FILES_MESSAGE_TYPE} from "../project/projectFilesProtocol";
import type {ProjectFilesPageMessage, ProjectFilesWorldMessage} from "../project/projectFilesProtocol";
import {preloadProjectAssets} from "./projectAssetPreloading";

type MessageListener = (event: {readonly data: unknown}) => void;

const MESH_PATH = "models/triangle.obj";
const TRIANGLE_OBJ = "v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n";
const LISTED_MTIME_MS = 1;
const NOT_PRELOADED = "not preloaded";

class MemoryFilesChannel implements ProjectFilesChannel {
    public readonly reads: string[] = [];
    private readonly listeners: MessageListener[] = [];

    public constructor(private readonly files: ReadonlyMap<string, string>) {
    }

    public addEventListener(_type: "message", listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public postMessage(message: ProjectFilesWorldMessage): void {
        this.reads.push(message.path);
        const text = this.files.get(message.path);
        this.deliver(text === undefined
            ? {type: PROJECT_FILES_MESSAGE_TYPE, kind: "contents", requestId: message.requestId, ok: false, error: `no ${message.path}`}
            : {type: PROJECT_FILES_MESSAGE_TYPE, kind: "contents", requestId: message.requestId, ok: true, bytes: new TextEncoder().encode(text).buffer});
    }

    public sendListing(): void {
        const files = [...this.files].map(([path, text]) => ({path, size: new TextEncoder().encode(text).length, mtimeMs: LISTED_MTIME_MS}));
        this.deliver({type: PROJECT_FILES_MESSAGE_TYPE, kind: "listing", files});
    }

    private deliver(message: ProjectFilesPageMessage): void {
        queueMicrotask(() => {
            for (const listener of this.listeners) listener({data: message});
        });
    }
}

interface ListedProject {
    readonly channel: MemoryFilesChannel;
    readonly files: ProjectFileSource;
    readonly assets: SceneAssetLoader;
}

async function listedProject(files: ReadonlyMap<string, string>): Promise<ListedProject> {
    const channel = new MemoryFilesChannel(files);
    const source = new ProjectFileSource(channel);
    channel.sendListing();
    await source.whenListed();
    return {channel, files: source, assets: platformSceneAssetLoader({files: source, inflate: new MemoryPlatform().inflate})};
}

describe("project asset preloading", () => {
    test("a preloaded mesh is the one the scene asset loader hands out, so loading the scene parses it no more", async () => {
        const project = await listedProject(new Map([[MESH_PATH, TRIANGLE_OBJ]]));
        await preloadProjectAssets(project.files, project.assets, [MESH_PATH]);
        const cached = project.assets.loadCached<Mesh | string>(MESH_ASSET_TYPE_NAME, MESH_PATH, () => NOT_PRELOADED);
        expect(cached).toBeInstanceOf(Mesh);
        expect(MESH_ASSET_TYPE.load(MESH_PATH, project.assets)).toBe(cached);
        expect(project.channel.reads).toEqual([MESH_PATH]);
    });
});
