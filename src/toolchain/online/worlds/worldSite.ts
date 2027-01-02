import {isAbsolute, join, relative, resolve, sep} from "path";
import {WORLD_FOLDER, WORLD_PLAY_FOLDER} from "../../../engine/lastingWorlds";
import {clientKeyOf} from "../../../hosts/server";
import {CliError} from "../../cliArguments";
import {matchServersFolderOf, WORLDS_FOLDER_NAME} from "../../repoPaths";
import {startWorldChild} from "../matches/matchChild";
import type {StartMatchChild} from "../matches/matchChild";
import {SYSTEM_CLOCK} from "../matches/matchClock";
import type {MatchClock} from "../matches/matchClock";
import {openLoopbackSocket} from "../matches/matchPlayers";
import type {OpenMatchSocket} from "../matches/matchPlayers";
import {foreignPage, socketRequired} from "../matches/matchRefusals";
import {MatchServers} from "../matches/matchServerFiles";
import type {UpgradeSocket} from "../matches/matchSite";
import {isFromOwnPage} from "../matches/pageOrigin";
import {answerOf, notFound, OnlineRefusal, OnlineStatus, READING_METHODS, refusalAnswerOf, requireMethod} from "../onlineAnswers";
import type {HeaderValues} from "../onlineAnswers";
import {onlineSegmentsOf} from "../onlineSegments";
import {LastingWorld} from "./lastingWorld";
import type {LastingWorldStatus} from "./lastingWorld";
import {LastingWorldGames} from "./lastingWorldGames";

const OFFER_SEGMENTS = 2;
const PLAY_SEGMENTS = 3;
const PLAY_METHODS: readonly string[] = ["GET"];
const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";
const OUTSIDE = "..";

export interface WorldSiteOptions {
    readonly siteFolder: string;
    readonly dataFolder: string;
    readonly headers: HeaderValues;
    readonly publicAddresses?: readonly string[];
    readonly clock?: MatchClock;
    readonly startChild?: StartMatchChild;
    readonly openSocket?: OpenMatchSocket;
}

interface WorldVisitor {
    readonly peerAddress: string | undefined;
    readonly upgrade: UpgradeSocket;
}

function isInside(folder: string, outer: string): boolean {
    const way = relative(resolve(outer), resolve(folder));
    return way !== OUTSIDE && !way.startsWith(OUTSIDE + sep) && !isAbsolute(way);
}

function segmentsOf(request: Request): readonly (string | undefined)[] {
    return onlineSegmentsOf(new URL(request.url).pathname) ?? [];
}

export function worldsFolderIn(dataFolder: string): string {
    return join(dataFolder, WORLDS_FOLDER_NAME);
}

export class WorldSite {
    private readonly games: LastingWorldGames;
    private readonly worldsByGame = new Map<string, LastingWorld>();

    public constructor(private readonly options: WorldSiteOptions) {
        this.games = new LastingWorldGames(options.siteFolder);
    }

    public hasLastingWorld(game: string): boolean {
        return this.games.settingsOf(game) !== undefined;
    }

    public start(): void {
        const {siteFolder, dataFolder, clock = SYSTEM_CLOCK, startChild = startWorldChild, openSocket = openLoopbackSocket} = this.options, servers = new MatchServers(siteFolder);
        const worlds = servers.games().flatMap(game => {
            const settings = this.games.settingsOf(game);
            return settings === undefined ? [] : [{game, ...settings}];
        });
        if (worlds.length === 0) return;
        const builtOver = [siteFolder, matchServersFolderOf(siteFolder)].find(folder => isInside(dataFolder, folder));
        if (builtOver !== undefined) throw new CliError(`the saved worlds would be in ${worldsFolderIn(dataFolder)}, and the next build or upload of ${builtOver} would delete them; choose another folder with --online-data`);
        for (const {game, maxPlayers} of worlds) {
            const world = new LastingWorld({game, maxPlayers, folder: join(worldsFolderIn(dataFolder), game), filesOf: () => servers.filesOf(game), startChild, openSocket, clock});
            this.worldsByGame.set(game, world);
            world.start();
        }
    }

    public get statuses(): readonly LastingWorldStatus[] {
        return [...this.worldsByGame.values()].map(({status}) => status);
    }

    public worldsFor(gameOrNoneForAll: string | undefined): readonly LastingWorld[] {
        if (gameOrNoneForAll === undefined) return [...this.worldsByGame.values()];
        const world = this.worldsByGame.get(gameOrNoneForAll);
        if (world === undefined) throw new Error(`there is no lasting world of "${gameOrNoneForAll}"; there are ${[...this.worldsByGame.keys()].join(", ") || "none"}`);
        return [world];
    }

    public takes(request: Request): boolean {
        return segmentsOf(request)[1] === WORLD_FOLDER;
    }

    public answer(request: Request, {peerAddress, upgrade}: WorldVisitor): Response | undefined {
        const {headers} = this.options;
        try {
            const segments = segmentsOf(request), [game, , play] = segments, world = game === undefined ? undefined : this.worldsByGame.get(game);
            if (world === undefined) throw notFound();
            if (segments.length === PLAY_SEGMENTS && play === WORLD_PLAY_FOLDER) return this.playedSocket(request, world, upgrade, clientKeyOf(peerAddress, request.headers));
            if (segments.length !== OFFER_SEGMENTS) throw notFound();
            requireMethod(request.method, READING_METHODS);
            return answerOf(request.method, world.offer, headers);
        } catch (error) {
            if (error instanceof OnlineRefusal) return refusalAnswerOf(request.method, error, headers);
            throw error;
        }
    }

    public async close(): Promise<void> {
        await Promise.all(this.worldsFor(undefined).map(world => world.close()));
    }

    public kill(): void {
        for (const world of this.worldsByGame.values()) world.kill();
    }

    private playedSocket(request: Request, world: LastingWorld, upgrade: UpgradeSocket, clientOrNone: string | undefined): Response | undefined {
        requireMethod(request.method, PLAY_METHODS);
        if (!isFromOwnPage(request.headers, this.options.publicAddresses)) throw foreignPage();
        if (request.headers.get(UPGRADE_HEADER)?.toLowerCase() !== WEBSOCKET_UPGRADE) throw socketRequired();
        const {isOpen, isFull} = world.offer;
        if (!isOpen || isFull) throw new OnlineRefusal(OnlineStatus.ServiceUnavailable, isFull ? "The world is full; try again later." : "The world is starting; try again in a moment.");
        return upgrade(browser => world.playerFrom(browser, clientOrNone));
    }
}
