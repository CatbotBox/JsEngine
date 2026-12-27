import type {World} from "../../engine/core/world";
import {errorText} from "../../engine/debugging/errorText";
import {GAME_SERVER_PATH, GAME_SERVER_REQUEST_TYPE, GAME_SERVER_START_PATH, GAME_SERVER_STOP_PATH, startedGameServerOfText} from "../../engine/network/gameServerRoutes";
import type {GameServerStartRequest, GameServerStopRequest} from "../../engine/network/gameServerRoutes";
import {LocalGameServer} from "../../engine/network/localGameServer";
import type {LocalGameServerLauncher, RunningLocalGameServer} from "../../engine/network/localGameServerLauncher";
import {DESKTOP_APP_PROTOCOL} from "../../engine/saveData/desktopSaveDataRoutes";

export interface GameServerResponse {
    readonly ok: boolean;
    text(): Promise<string>;
}

export interface GameServerRequestInit {
    readonly method: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body: string;
}

export type GameServerFetch = (url: string, init?: GameServerRequestInit) => Promise<GameServerResponse>;

export interface GameServerGlobals {
    readonly location?: {readonly protocol: string};
    readonly fetch?: GameServerFetch;
}

export interface PageGameServerOptions {
    readonly defaultPort: number;
}

export const WEB_PAGE_CANNOT_HOST = "A web page can't host a game. Host from the desktop or terminal version.";
export const WINDOW_CANNOT_HOST = "This copy of the game can't host. Host from the terminal version.";

const POST = "POST";
const REQUEST_HEADERS = {"Content-Type": GAME_SERVER_REQUEST_TYPE};
const NO_ADDRESSES: readonly string[] = [];
const UNREADABLE_ANSWER = "the desktop app sent an answer this page cannot read";

class UnavailableLauncher implements LocalGameServerLauncher {
    public constructor(public readonly unavailableReason: string) {
    }

    public launch(): Promise<RunningLocalGameServer> {
        return Promise.reject(new Error(this.unavailableReason));
    }

    public lanAddresses(): readonly string[] {
        return NO_ADDRESSES;
    }
}

export class DesktopGameServerLauncher implements LocalGameServerLauncher {
    public readonly unavailableReason = undefined;
    private startedAddresses = NO_ADDRESSES;

    public constructor(private readonly fetch: GameServerFetch) {
    }

    public async launch(port: number): Promise<RunningLocalGameServer> {
        const request: GameServerStartRequest = {port};
        const response = await this.fetch(GAME_SERVER_START_PATH, {method: POST, headers: REQUEST_HEADERS, body: JSON.stringify(request)});
        const text = await response.text();
        if (!response.ok) throw new Error(text);
        const started = startedGameServerOfText(text);
        if (started === undefined) throw new Error(UNREADABLE_ANSWER);
        this.startedAddresses = started.lanAddresses;
        return {port: started.port, stop: () => this.stop({id: started.id})};
    }

    public lanAddresses(): readonly string[] {
        return this.startedAddresses;
    }

    private stop(request: GameServerStopRequest): void {
        this.fetch(GAME_SERVER_STOP_PATH, {method: POST, headers: REQUEST_HEADERS, body: JSON.stringify(request)})
            .catch((error: unknown) => console.warn(`The game server could not be stopped: ${errorText(error)}`));
    }
}

export async function pageGameServerLauncher({location, fetch}: GameServerGlobals): Promise<LocalGameServerLauncher> {
    if (location?.protocol !== DESKTOP_APP_PROTOCOL || fetch === undefined) return new UnavailableLauncher(WEB_PAGE_CANNOT_HOST);
    const answered = await fetch(GAME_SERVER_PATH).then(({ok}) => ok, () => false);
    return answered ? new DesktopGameServerLauncher(fetch) : new UnavailableLauncher(WINDOW_CANNOT_HOST);
}

function workerGlobals(): GameServerGlobals {
    const scope = globalThis as Partial<typeof globalThis>;
    const fetchFunction = scope.fetch;
    return {location: scope.location, fetch: fetchFunction === undefined ? undefined : (url, init) => fetchFunction(url, init)};
}

export async function installLocalGameServer(world: World, {defaultPort}: PageGameServerOptions): Promise<LocalGameServer> {
    return world.resources.insert(new LocalGameServer(await pageGameServerLauncher(workerGlobals()), defaultPort));
}
