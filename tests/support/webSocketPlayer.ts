import {App} from "../../src/engine/core";
import type {DebugWorld} from "../../src/engine/core";
import {Input, NO_MODIFIERS} from "../../src/engine/input";
import type {Key} from "../../src/engine/input";
import {NetworkClient, WebSocketClientTransport} from "../../src/engine/network";
import type {WebSocketConstructor} from "../../src/engine/network";
import type {Platform} from "../../src/engine/platform";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {startCellsDemo} from "./demoProjects";
import type {DemoProject} from "./demoProjects";

const TERMINAL_SIZE = {columns: 80, rows: 24};

export interface PlayerPage extends Pick<Platform, "site" | "reloadForUpdate"> {
    readonly install?: (world: DebugWorld) => unknown;
}

export class WebSocketPlayer {
    private steppedAtMs = performance.now();
    private held = new Set<Key>();

    private constructor(public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal) {
    }

    public static async start(project: DemoProject, socketConstructor: WebSocketConstructor = WebSocket, page: PlayerPage = {}): Promise<WebSocketPlayer> {
        const platform = nodePlatform(), terminal = new MemoryTerminal(TERMINAL_SIZE);
        const memory = new MemoryPlatform({fileSource: platform.files, inflate: platform.inflate, site: page.site});
        const world = new App({platform: Object.assign(memory, {reloadForUpdate: page.reloadForUpdate})}).createDebugWorld();
        const client = world.resources.insert(new NetworkClient(new WebSocketClientTransport(socketConstructor), platform.now));
        page.install?.(world);
        await startCellsDemo(world, new AnsiCellPresenter(terminal), project);
        return new WebSocketPlayer(world, client, terminal);
    }

    public join(url: string): void {
        this.steppedAtMs = performance.now();
        this.client.connect(url);
    }

    public step(): void {
        const nowMs = performance.now();
        this.world.step(nowMs - this.steppedAtMs);
        this.steppedAtMs = nowMs;
        this.terminal.clear();
    }

    public hold(keys: readonly Key[]): void {
        const input = this.world.resources.getOrCreate(Input), next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public leave(): void {
        this.client.disconnect();
        this.world.stop();
    }
}
