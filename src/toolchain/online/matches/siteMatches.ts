import {errorText} from "../../../engine/debugging/errorText";
import type {MatchSeat} from "../../../engine/coop";
import type {NetworkTransportConnection, NetworkTransportHandlers} from "../../../engine/network";
import type {TeamScoreReport} from "../../../engine/platform";
import type {StartMatchChild} from "./matchChild";
import type {MatchClock} from "./matchClock";
import {MatchDirectory, SEAT_HOLD_MS} from "./matchDirectory";
import type {Match, MatchKind} from "./matchDirectory";
import {CRASH_PAUSE_MS, CRASHES_BEFORE_PAUSE, CrashPauses, MAX_MATCHES, MAX_PLACES_PER_CLIENT, MatchLimits} from "./matchLimits";
import {MatchPlayer} from "./matchPlayers";
import type {OpenMatchSocket} from "./matchPlayers";
import {MatchEnd, MatchProcess} from "./matchProcess";
import {endedMatch, failedMatch, fullMatch, noFreeMatch, outdatedPage, tooManyMatchRequests} from "./matchRefusals";
import type {RefusedMatch} from "./matchRefusals";
import type {MatchServerFiles} from "./matchServerFiles";

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

export const SITE_END_LIMIT_MS = 3000;

export type KeepTeamScore = (game: string, report: TeamScoreReport, playerNames: readonly (string | undefined)[]) => void;

export interface SiteMatchesOptions {
    readonly currentVersionOf: (game: string) => string | undefined;
    readonly startChild: StartMatchChild;
    readonly openSocket: OpenMatchSocket;
    readonly clock: MatchClock;
    readonly keepTeamScore: KeepTeamScore;
}

interface AskingPlayer {
    readonly clientOrNone: string | undefined;
    readonly playerNameOrNone: string | undefined;
}

export interface WantedMatch extends AskingPlayer {
    readonly game: string;
    readonly mode: string;
    readonly files: MatchServerFiles;
}

export interface InvitedPlayer extends AskingPlayer {
    readonly game: string;
    readonly code: string;
    readonly version: string;
}

export interface TakenSeat {
    play(browser: NetworkTransportConnection): NetworkTransportHandlers;
    giveUp(): void;
}

class RunningMatch {
    public readonly players = new Set<MatchPlayer>();
    public portOrNone: number | undefined;
    public refusalOrNone: Promise<RefusedMatch | undefined> = Promise.resolve(undefined);

    public constructor(public readonly match: Match, public readonly process: MatchProcess) {
    }

    public endPlayers(): void {
        for (const player of [...this.players]) player.end();
    }
}

export class SiteMatches {
    private readonly directory: MatchDirectory;
    private readonly limits: MatchLimits;
    private readonly pauses: CrashPauses;
    private readonly runningByMatch = new Map<Match, RunningMatch>();
    private isClosing = false;

    public constructor(private readonly options: SiteMatchesOptions) {
        const {now} = options.clock;
        this.directory = new MatchDirectory(now);
        this.limits = new MatchLimits(now);
        this.pauses = new CrashPauses(now);
    }

    public countLookup(clientOrNone: string | undefined): void {
        const secondsToWait = this.limits.secondsToWaitOrCountLookup(clientOrNone);
        if (secondsToWait !== undefined) throw tooManyMatchRequests(secondsToWait);
    }

    public async find(wanted: WantedMatch): Promise<MatchSeat> {
        const {game, mode, files: {version}, clientOrNone} = wanted;
        this.requireFreePlaceFor(clientOrNone);
        const found = this.directory.find({game, mode, version});
        return await this.seatIn(found === undefined ? this.start(wanted) : this.runningByMatch.get(found)!, wanted);
    }

    public async join(invited: InvitedPlayer): Promise<MatchSeat> {
        const {game, code, version, clientOrNone} = invited;
        const match = this.directory.matchWith(game, code);
        if (match === undefined || match.version !== version || !this.directory.takesSeats(match)) throw endedMatch();
        if (match.isFull) throw fullMatch();
        this.requireFreePlaceFor(clientOrNone);
        return await this.seatIn(this.runningByMatch.get(match)!, invited);
    }

    public take(game: string, code: string, seat: string): TakenSeat {
        const match = this.directory.matchWith(game, code);
        if (match === undefined || !this.directory.take(match, seat)) throw endedMatch();
        return {
            play: browser => this.playerIn(this.runningByMatch.get(match)!, seat, browser),
            giveUp: () => this.directory.leave(match, seat),
        };
    }

    public sweep(): void {
        for (const match of this.directory.sweep()) void this.stop(this.runningByMatch.get(match)!);
    }

    public async close(): Promise<void> {
        this.isClosing = true;
        const tooLate = Promise.withResolvers<void>(), cancelLimit = this.options.clock.after(SITE_END_LIMIT_MS, tooLate.resolve);
        await Promise.race([Promise.all([...this.runningByMatch.values()].map(running => this.stop(running))), tooLate.promise]);
        cancelLimit();
    }

    public kill(): void {
        this.isClosing = true;
        for (const {process} of this.runningByMatch.values()) process.kill();
    }

    private requireFreePlaceFor(clientOrNone: string | undefined): void {
        if (clientOrNone !== undefined && this.directory.placesOf(clientOrNone) >= MAX_PLACES_PER_CLIENT) throw tooManyMatchRequests(SEAT_HOLD_MS / MS_PER_SECOND);
    }

    private async seatIn(running: RunningMatch, {clientOrNone, playerNameOrNone}: AskingPlayer): Promise<MatchSeat> {
        const {match} = running, seat = this.directory.reserve(match, clientOrNone, playerNameOrNone), refusal = await running.refusalOrNone;
        if (refusal !== undefined) throw refusal;
        this.directory.startHold(match, seat);
        return {code: match.code, seat, mode: match.mode};
    }

    private start({game, mode, files, clientOrNone}: WantedMatch): RunningMatch {
        if (this.isClosing || this.pauses.isPaused(game)) throw failedMatch();
        if (this.runningByMatch.size >= MAX_MATCHES) throw noFreeMatch();
        const secondsToWait = this.limits.secondsToWaitOrCountStart(clientOrNone);
        if (secondsToWait !== undefined) throw tooManyMatchRequests(secondsToWait);
        const running = this.startedMatch({game, mode, version: files.version}, files);
        running.refusalOrNone = this.refusalOfStart(running);
        return running;
    }

    private startedMatch(kind: MatchKind, files: MatchServerFiles): RunningMatch {
        const {startChild, clock, keepTeamScore} = this.options, match = this.directory.open(kind);
        try {
            const process = new MatchProcess({
                files,
                startChild,
                clock,
                teamScored: report => keepTeamScore(kind.game, report, match.playerNames),
                failed: () => this.takeNoMore(running),
                ended: (end, problem) => this.processEnded(running, end, problem),
            });
            const running = new RunningMatch(match, process);
            this.runningByMatch.set(match, running);
            return running;
        } catch (error) {
            this.directory.remove(match);
            this.countCrash(kind.game, errorText(error));
            throw failedMatch();
        }
    }

    private async refusalOfStart(running: RunningMatch): Promise<RefusedMatch | undefined> {
        const {match, process} = running;
        running.portOrNone = await process.listening;
        if (running.portOrNone === undefined) return failedMatch();
        console.log(`a match of ${match.game} started (${this.countOf(match.game)} running)`);
        this.directory.started(match);
        if (this.options.currentVersionOf(match.game) === match.version) return undefined;
        void this.stop(running);
        return outdatedPage();
    }

    private playerIn(running: RunningMatch, seat: string, browser: NetworkTransportConnection): NetworkTransportHandlers {
        const {openSocket, clock} = this.options, player = new MatchPlayer({
            browser,
            match: openSocket(running.portOrNone!, running.match.places.get(seat)?.clientOrNone),
            clock,
            dropped: () => this.doubt(running),
            left: () => {
                running.players.delete(player);
                this.directory.leave(running.match, seat);
            },
        });
        running.players.add(player);
        return player;
    }

    private doubt({match, process}: RunningMatch): void {
        match.isInDoubt = true;
        process.onNextSignOfLife(() => match.isInDoubt = false);
    }

    private takeNoMore(running: RunningMatch): void {
        this.directory.remove(running.match);
        running.endPlayers();
    }

    private stop(running: RunningMatch): Promise<void> {
        this.takeNoMore(running);
        return running.process.stop();
    }

    private processEnded(running: RunningMatch, end: MatchEnd, problem: string): void {
        const {game} = running.match;
        this.takeNoMore(running);
        this.runningByMatch.delete(running.match);
        if (end === MatchEnd.Finished) console.log(`a match of ${game} ended (${this.countOf(game)} running)`);
        else this.processCrashed(running, problem);
    }

    private processCrashed({match: {game}, process}: RunningMatch, problem: string): void {
        this.countCrash(game, problem);
        void process.lastErrors.then(lastErrors => {
            if (lastErrors.length > 0) console.error(`the last errors of that match of ${game}:\n${lastErrors}`);
        });
    }

    private countOf(game: string): number {
        return [...this.runningByMatch.keys()].filter(match => match.game === game).length;
    }

    private countCrash(game: string, problem: string): void {
        this.pauses.countCrash(game);
        console.error(`a match of ${game} crashed: ${problem} (${this.countOf(game)} running)`);
        if (this.pauses.isPaused(game)) console.error(`${game} starts no matches for ${CRASH_PAUSE_MS / MS_PER_MINUTE} minutes after ${CRASHES_BEFORE_PAUSE} crashes`);
    }
}
