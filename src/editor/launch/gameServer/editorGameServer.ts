import {CoopSession, leaveCoop} from "../../../engine/coop/coopSession";
import type {World} from "../../../engine/core/world";
import type {GameServerAddress} from "../../../engine/network/gameServerRoutes";
import {LocalGameServer} from "../../../engine/network/localGameServer";
import type {LocalGameServerLauncher, RunningLocalGameServer} from "../../../engine/network/localGameServerLauncher";
import {WEB_PAGE_CANNOT_HOST} from "../../../hosts/web/pageLocalGameServer";
import {hostedGameMessage, hostedGameMessageOf} from "../../model/hostedGameMessages";
import type {HostingRequest} from "../../model/hostedGameMessages";
import {PlayEndListeners} from "../../world/playEndListeners";

export interface EditorGameServerOptions {
    readonly defaultPort: number;
}

export interface HostingScope {
    postMessage(message: unknown): void;
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

interface Launching {
    readonly launch: number;
    started(server: RunningLocalGameServer): void;
    failed(error: Error): void;
}

const NO_ADDRESSES: readonly string[] = [];

export class EditorGameServerLauncher implements LocalGameServerLauncher {
    private canHost = false;
    private launches = 0;
    private launching: Launching | undefined;
    private startedAddresses = NO_ADDRESSES;

    public constructor(private readonly scope: HostingScope) {
        scope.addEventListener("message", ({data}) => this.receive(data));
        this.ask({kind: "askCanHost"});
    }

    public get unavailableReason(): string | undefined {
        return this.canHost ? undefined : WEB_PAGE_CANNOT_HOST;
    }

    public launch(port: number): Promise<RunningLocalGameServer> {
        return new Promise((started, failed) => {
            const launch = ++this.launches;
            this.launching = {launch, started, failed};
            this.ask({kind: "start", launch, port});
        });
    }

    public lanAddresses(): readonly string[] {
        return this.startedAddresses;
    }

    private receive(data: unknown): void {
        const answer = hostedGameMessageOf(data);
        if (answer?.kind === "canHost") this.canHost = true;
        else if (answer?.kind === "started" && answer.launch === this.launching?.launch) this.started(this.launching, answer.address);
        else if (answer?.kind === "failed" && answer.launch === this.launching?.launch) this.launching.failed(new Error(answer.reason));
    }

    private started({launch, started}: Launching, {port, lanAddresses}: GameServerAddress): void {
        this.startedAddresses = lanAddresses;
        started({port, stop: () => this.ask({kind: "stop", launch})});
    }

    private ask(request: HostingRequest): void {
        this.scope.postMessage(hostedGameMessage(request));
    }
}

export function installEditorGameServer(world: World, {defaultPort}: EditorGameServerOptions): LocalGameServer {
    const local = world.resources.insert(new LocalGameServer(new EditorGameServerLauncher(globalThis as unknown as HostingScope), defaultPort));
    world.resources.getOrCreate(PlayEndListeners).add(() => {
        leaveCoop(world);
        local.stop();
        world.resources.remove(CoopSession);
    });
    return local;
}
