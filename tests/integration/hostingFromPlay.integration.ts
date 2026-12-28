import {readFileSync, writeFileSync} from "fs";
import {join} from "path";
import {App, createSystems, NetworkRoles} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {NETWORK_SYSTEMS, NetworkClient, NetworkClientState, WebSocketClientTransport} from "../../src/engine/network";
import type {ProjectServer} from "../../src/editor/desktop";
import {portClosedText, portOpenedText} from "../../src/editor/model/gameHosting";
import {ProjectWorldSession} from "../../src/editor/model/projectWorldSession";
import {NESTED_EDITOR_RIGHTS, ownerRightsOf} from "../../src/editor/project/ownerRights";
import type {OwnerRights} from "../../src/editor/project/ownerRights";
import {lanIpv4Addresses} from "../../src/hosts/server";
import {nodePlatform} from "../../src/hosts/terminal";
import {startProject} from "../support/networkServerProject/generated/game";
import {BundleWorkers, copyProjectSources, createBuildingProjectServer, noCanvas, serverFetch, withProjectFolder, writeProjectFiles} from "../support/editorProjectServer";
import {expect, finishTest, skippedWithoutProjectBuilds} from "../support/integrationReport";
import {waiterWithin, waitUntil} from "../support/waiting";

const SOURCE_PROJECT = join(__dirname, "..", "support", "networkServerProject");
const FIXTURE_PREFIX = "hostingFromPlay-";
const PROJECT_FILE = "jsengine.project.json";
const SCENE = "scenes/arena.scene.json";
const LOOPBACK_HOSTNAME = "127.0.0.1";
const BACKEND = "pixels";
const FRAME_INTERVAL_MS = 15;
const OPEN_TIMEOUT_MS = 180_000;
const ANSWER_TIMEOUT_MS = 15_000;
const STEP_PAUSE_MS = 5;
const PLAYING_MS = 1_000;
const HOST_SCRIPT_FILE = "scripts/hostAtStart.ts";
const SAVED_AGAIN = "export const SAVED_AGAIN = true;\n";
const HOST_PLAYS_TOO = "the host plays in its own game";
const HOST_SCRIPT = `import {Component, System} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState} from "@jsengine/engine/network";

export class HostAtStart extends Component {
    public asked = false;
    public joined = false;
    public told = false;
}

export class HostAtStartSystem extends System {
    private readonly _hosts = this.createEntityQuery([HostAtStart]);

    onUpdate(): void {
        this._hosts.stream({write: {host: HostAtStart}}).consume(({host}) => {
            const server = this.world.resources.tryGet(LocalGameServer), client = this.world.resources.tryGet(NetworkClient);
            if (!host.asked) server?.start();
            host.asked = true;
            if (server?.state === LocalGameServerState.Running && !host.joined) {
                client?.connect(\`ws://${LOOPBACK_HOSTNAME}:\${server.port}\`);
                host.joined = true;
            }
            if (client?.state === NetworkClientState.Connected && !host.told) {
                console.log("${HOST_PLAYS_TOO}");
                host.told = true;
            }
        });
    }
}
`;

interface SceneFile {
    readonly entities: readonly {readonly components: Record<string, unknown>}[];
}

function freePort(): number {
    const probe = Bun.serve({port: 0, fetch: () => new Response()}), {port} = probe;
    void probe.stop(true);
    return port!;
}

function projectThatHostsOn(port: number): (folder: string) => void {
    return folder => {
        copyProjectSources(SOURCE_PROJECT, folder);
        const project = JSON.parse(readFileSync(join(folder, PROJECT_FILE), "utf8")) as object, scene = JSON.parse(readFileSync(join(folder, SCENE), "utf8")) as SceneFile;
        scene.entities[0].components.HostAtStart = {};
        writeFileSync(join(folder, PROJECT_FILE), JSON.stringify({...project, targets: {server: {port}}}));
        writeFileSync(join(folder, SCENE), JSON.stringify(scene));
        writeProjectFiles(folder, {[HOST_SCRIPT_FILE]: HOST_SCRIPT});
    };
}

function takesConnections(port: number): Promise<boolean> {
    return fetch(`http://${LOOPBACK_HOSTNAME}:${port}/`).then(() => true, () => false);
}

function portCloses(port: number): Promise<boolean> {
    return waitUntil(async () => !await takesConnections(port), ANSWER_TIMEOUT_MS);
}

class Editor {
    public readonly lines: string[] = [];
    public readonly session: ProjectWorldSession;
    private readonly workers: BundleWorkers;
    private readonly frames: ReturnType<typeof setInterval>;

    public constructor(server: ProjectServer, folder: string, ownerRights: OwnerRights) {
        this.workers = new BundleWorkers(server);
        this.session = new ProjectWorldSession({
            projectPath: folder, backend: BACKEND, createCanvas: noCanvas, fetch: serverFetch(server), ownerRights,
            spawnWorker: url => this.workers.spawn(url),
            report: (_level, text) => void this.lines.push(text),
            onEvent: event => {
                if (event.kind === "console") this.lines.push(event.text);
            },
        });
        this.frames = setInterval(() => this.session.frames.frameShown(), FRAME_INTERVAL_MS);
    }

    public async opened(): Promise<this> {
        expect(await this.session.open() && await waitUntil(() => this.session.running, OPEN_TIMEOUT_MS), `the project opens (${this.lines.join("; ")})`);
        return this;
    }

    public async play(): Promise<void> {
        await this.session.request({op: "setMode", mode: "play"});
    }

    public async stop(): Promise<void> {
        await this.session.request({op: "setMode", mode: "edit"});
    }

    public says(text: string): Promise<boolean> {
        return waitUntil(() => this.lines.includes(text), ANSWER_TIMEOUT_MS);
    }

    public close(): void {
        clearInterval(this.frames);
        this.session.dispose();
    }
}

class Player {
    private readonly waits = waiterWithin(ANSWER_TIMEOUT_MS, {step: () => this.world.step(), pollIntervalMs: STEP_PAUSE_MS});

    private constructor(private readonly world: World, private readonly client: NetworkClient) {
    }

    public static async joining(port: number): Promise<Player> {
        const platform = nodePlatform(), world = new App({platform}).createWorld();
        createSystems(world, NETWORK_SYSTEMS, NetworkRoles.Client);
        await startProject(world, {directory: SOURCE_PROJECT, networkRoles: NetworkRoles.Client});
        const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), platform.now));
        client.connect(`ws://${LOOPBACK_HOSTNAME}:${port}`);
        return new Player(world, client);
    }

    public becomes(state: NetworkClientState): Promise<boolean> {
        return this.waits(() => this.client.state === state);
    }

    public get told(): string {
        return `${this.client.state} ${this.client.closeDetail}`;
    }
}

async function verifyEnding(editor: Editor, port: number, how: string, end: () => Promise<void> | void): Promise<void> {
    editor.lines.length = 0;
    await editor.play();
    expect(await editor.says(portOpenedText({port, lanAddresses: lanIpv4Addresses()})), `the game hosts from Play and the Console names the port (${editor.lines.join("; ")})`);
    expect(await editor.says(HOST_PLAYS_TOO), `the host's own game joins it from Play (${editor.lines.join("; ")})`);
    const player = await Player.joining(port);
    expect(await player.becomes(NetworkClientState.Connected), `a player joins it over the network (${player.told})`);
    await end();
    expect(await portCloses(port), `the port is free again when ${how}`);
    expect(await player.becomes(NetworkClientState.Disconnected), `and the player is let go (${player.told})`);
}

async function verifyConsoleSaysClosed(editor: Editor, port: number): Promise<void> {
    expect(await editor.says(portClosedText(port)), "and the Console says that the port closed");
}

async function verifyOnlyOwner(server: ProjectServer, folder: string, port: number): Promise<void> {
    const editor = await new Editor(server, folder, NESTED_EDITOR_RIGHTS).opened();
    await editor.play();
    await new Promise(done => setTimeout(done, PLAYING_MS));
    expect(!await takesConnections(port) && !editor.lines.some(line => line.includes(String(port))), "the same game in an editor inside another editor's Play opens no port");
    editor.close();
}

async function verify(server: ProjectServer, folder: string, port: number): Promise<void> {
    await verifyOnlyOwner(server, folder, port);
    const rights = ownerRightsOf(server.ownerKey.value), editor = await new Editor(server, folder, rights).opened();
    expect(!await takesConnections(port), "nothing listens before Play");
    await verifyEnding(editor, port, "Play stops", () => editor.stop());
    await verifyConsoleSaysClosed(editor, port);
    await verifyEnding(editor, port, "a saved script reloads the game", () => writeProjectFiles(folder, {[HOST_SCRIPT_FILE]: HOST_SCRIPT + SAVED_AGAIN}));
    await verifyConsoleSaysClosed(editor, port);
    await editor.stop();
    await verifyEnding(editor, port, "the editor's page goes away", () => editor.close());
    const last = await new Editor(server, folder, rights).opened();
    await verifyEnding(last, port, "the editor's server ends", () => server.close());
    await verifyConsoleSaysClosed(last, port);
    last.close();
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    const port = freePort();
    await withProjectFolder({prefix: FIXTURE_PREFIX, label: "hosting from Play", fill: projectThatHostsOn(port)}, async folder => {
        const server = createBuildingProjectServer({nestedProjectOrNone: folder});
        try {
            await verify(server, folder, port);
        } finally {
            server.close();
        }
    });
    finishTest("hosting from Play");
}

void main();
