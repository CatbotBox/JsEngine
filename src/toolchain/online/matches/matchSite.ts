import {errorText} from "../../../engine/debugging/errorText";
import {inviteRequestFrom, isMatchSeat, MATCH_PLAY_FOLDER, MATCH_SEAT_PARAMETER, matchCodeFrom, MATCHES_FOLDER, matchRequestFrom, MAX_MATCH_BODY_BYTES} from "../../../engine/coop";
import type {MatchesOffer, MatchSeat} from "../../../engine/coop";
import type {NetworkTransportAcceptor} from "../../../engine/network";
import {clientKeyOf} from "../../../hosts/server";
import {isGameSlug} from "../declaredBoards";
import {answerOf, notFound, OnlineRefusal, POST_METHOD, READING_METHODS, refusalAnswerOf, requireMethod} from "../onlineAnswers";
import type {HeaderValues} from "../onlineAnswers";
import {onlineSegmentsOf} from "../onlineSegments";
import type {OnlineSegments} from "../onlineSegments";
import {jsonBodyOf, requireJsonHeaders} from "../scoreRequestBody";
import {startMatchChild} from "./matchChild";
import type {StartMatchChild} from "./matchChild";
import {SYSTEM_CLOCK} from "./matchClock";
import type {MatchClock} from "./matchClock";
import {openLoopbackSocket} from "./matchPlayers";
import type {OpenMatchSocket} from "./matchPlayers";
import {endedMatch, foreignPage, outdatedPage, socketRequired, unusableMatchRequest} from "./matchRefusals";
import {MatchServers} from "./matchServerFiles";
import type {MatchServerFiles} from "./matchServerFiles";
import {isFromOwnPage} from "./pageOrigin";
import {SiteMatches} from "./siteMatches";
import type {KeepTeamScore} from "./siteMatches";

const BODY_DEADLINE_MS = 5000;
const SWEEP_INTERVAL_MS = 1000;
const MATCHES_METHODS: readonly string[] = [...READING_METHODS, POST_METHOD];
const INVITE_METHODS: readonly string[] = [POST_METHOD];
const PLAY_METHODS: readonly string[] = ["GET"];
const UPGRADE_HEADER = "upgrade";
const WEBSOCKET_UPGRADE = "websocket";
const MATCHES_SEGMENTS = 2;
const INVITE_SEGMENTS = 3;
const PLAY_SEGMENTS = 4;

export type UpgradeSocket = (accept: NetworkTransportAcceptor) => Response | undefined;

export interface MatchSiteOptions {
    readonly siteFolder: string;
    readonly headers: HeaderValues;
    readonly publicAddresses?: readonly string[];
    readonly keepTeamScore: KeepTeamScore;
    readonly clock?: MatchClock;
    readonly startChild?: StartMatchChild;
    readonly openSocket?: OpenMatchSocket;
    readonly bodyDeadlineMs?: number;
    readonly hasLastingWorld?: (game: string) => boolean;
}

interface MatchVisitor {
    readonly peerAddress: string | undefined;
    readonly upgrade: UpgradeSocket;
}

interface GameRequest {
    readonly request: Request;
    readonly game: string;
    readonly clientOrNone: string | undefined;
}

function segmentsOf(request: Request): OnlineSegments {
    return onlineSegmentsOf(new URL(request.url).pathname) ?? [];
}

function requireUpgrade({headers}: Request): void {
    if (headers.get(UPGRADE_HEADER)?.toLowerCase() !== WEBSOCKET_UPGRADE) throw socketRequired();
}

export class MatchSite {
    private readonly servers: MatchServers;
    private readonly matches: SiteMatches;
    private readonly clock: MatchClock;
    private readonly bodyDeadlineMs: number;
    private readonly headers: HeaderValues;
    private readonly publicAddresses: readonly string[];
    private readonly hasLastingWorld: (game: string) => boolean;
    private readonly reportedFailures = new Set<string>();
    private cancelSweep: () => void;

    public constructor({siteFolder, headers, publicAddresses = [], keepTeamScore, clock = SYSTEM_CLOCK, startChild = startMatchChild, openSocket = openLoopbackSocket, bodyDeadlineMs = BODY_DEADLINE_MS, hasLastingWorld = () => false}: MatchSiteOptions) {
        this.servers = new MatchServers(siteFolder);
        this.matches = new SiteMatches({currentVersionOf: game => this.readFilesOf(game)?.version, startChild, openSocket, clock, keepTeamScore});
        this.clock = clock;
        this.bodyDeadlineMs = bodyDeadlineMs;
        this.headers = headers;
        this.hasLastingWorld = hasLastingWorld;
        this.publicAddresses = publicAddresses;
        this.cancelSweep = this.sweepLater();
    }

    public games(): string[] {
        return this.servers.games().filter(game => !this.hasLastingWorld(game));
    }

    public takes(request: Request): boolean {
        return segmentsOf(request)[1] === MATCHES_FOLDER;
    }

    public async answer(request: Request, visitor: MatchVisitor): Promise<Response | undefined> {
        try {
            const answer = await this.answerTo(request, visitor);
            return answer === undefined || answer instanceof Response ? answer : answerOf(request.method, answer, this.headers);
        } catch (error) {
            if (error instanceof OnlineRefusal) return refusalAnswerOf(request.method, error, this.headers);
            throw error;
        }
    }

    public async close(): Promise<void> {
        this.cancelSweep();
        await this.matches.close();
    }

    public kill(): void {
        this.cancelSweep();
        this.matches.kill();
    }

    private requireOwnPage({headers}: Request): void {
        if (!isFromOwnPage(headers, this.publicAddresses)) throw foreignPage();
    }

    private sweepLater(): () => void {
        return this.clock.after(SWEEP_INTERVAL_MS, () => {
            this.matches.sweep();
            this.cancelSweep = this.sweepLater();
        });
    }

    private async answerTo(request: Request, {peerAddress, upgrade}: MatchVisitor): Promise<MatchesOffer | MatchSeat | Response | undefined> {
        const segments = segmentsOf(request), [game, , code, play] = segments;
        if (game === undefined || !isGameSlug(game)) throw notFound();
        const asked = {request, game, clientOrNone: clientKeyOf(peerAddress, request.headers)};
        if (segments.length === MATCHES_SEGMENTS) return request.method === POST_METHOD ? await this.foundSeat(asked) : this.offer(asked);
        if (segments.length === INVITE_SEGMENTS) return await this.invitedSeat(asked, code);
        if (segments.length === PLAY_SEGMENTS && play === MATCH_PLAY_FOLDER) return this.playedSocket(asked, code, upgrade);
        throw notFound();
    }

    private offer({request, game, clientOrNone}: GameRequest): MatchesOffer {
        requireMethod(request.method, MATCHES_METHODS);
        this.matches.countLookup(clientOrNone);
        return {version: this.filesOf(game).version};
    }

    private async foundSeat(asked: GameRequest): Promise<MatchSeat> {
        const wanted = matchRequestFrom(await this.bodyOf(asked)), {game, clientOrNone} = asked;
        if (wanted === undefined) throw unusableMatchRequest();
        const files = this.filesOf(game);
        if (wanted.version !== files.version) throw outdatedPage();
        return await this.matches.find({game, mode: wanted.mode, files, clientOrNone, playerNameOrNone: wanted.name});
    }

    private async invitedSeat(asked: GameRequest, writtenCode: string | undefined): Promise<MatchSeat> {
        requireMethod(asked.request.method, INVITE_METHODS);
        const invited = inviteRequestFrom(await this.bodyOf(asked)), code = matchCodeFrom(writtenCode), {game, clientOrNone} = asked;
        if (invited === undefined) throw unusableMatchRequest();
        if (invited.version !== this.filesOf(game).version) throw outdatedPage();
        if (code === undefined) throw endedMatch();
        return await this.matches.join({game, code, version: invited.version, clientOrNone, playerNameOrNone: invited.name});
    }

    private playedSocket({request, game}: GameRequest, writtenCode: string | undefined, upgrade: UpgradeSocket): Response | undefined {
        requireMethod(request.method, PLAY_METHODS);
        this.requireOwnPage(request);
        requireUpgrade(request);
        const code = matchCodeFrom(writtenCode), seat = new URL(request.url).searchParams.get(MATCH_SEAT_PARAMETER);
        if (code === undefined || !isMatchSeat(seat)) throw endedMatch();
        const taken = this.matches.take(game, code, seat), refusalOrNone = upgrade(taken.play);
        if (refusalOrNone !== undefined) taken.giveUp();
        return refusalOrNone;
    }

    private async bodyOf({request, clientOrNone}: GameRequest): Promise<unknown> {
        this.requireOwnPage(request);
        requireJsonHeaders(request.headers, MAX_MATCH_BODY_BYTES);
        this.matches.countLookup(clientOrNone);
        return await jsonBodyOf(request, {maxBytes: MAX_MATCH_BODY_BYTES, deadlineMs: this.bodyDeadlineMs, unusable: unusableMatchRequest});
    }

    private filesOf(game: string): MatchServerFiles {
        const files = this.readFilesOf(game);
        if (files === undefined) throw notFound();
        return files;
    }

    private readFilesOf(game: string): MatchServerFiles | undefined {
        try {
            return this.hasLastingWorld(game) ? undefined : this.servers.filesOf(game);
        } catch (error) {
            this.reportOnce(errorText(error));
            return undefined;
        }
    }

    private reportOnce(problem: string): void {
        if (this.reportedFailures.has(problem)) return;
        this.reportedFailures.add(problem);
        console.error(`the files of a match can't be read: ${problem}`);
    }
}
