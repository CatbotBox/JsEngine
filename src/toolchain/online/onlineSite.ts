import {errorText} from "../../engine/debugging/errorText";
import {clientKeyOf} from "../../hosts/server";
import {
    declaredGroupOf,
    isBoardId,
    LeaderboardPlayers,
    MAX_SCORE_BODY_BYTES,
    ONLINE_FORMAT,
    ONLINE_VERSION,
    PLAYER_NAME_PARAMETER,
    playerNameOf,
    SCORES_FOLDER,
    scoreSubmissionFrom,
    teamSubmissionFrom,
} from "../../engine/leaderboards";
import type {LeaderboardGroup, LeaderboardKey, LeaderboardPage, OnlineOffer} from "../../engine/leaderboards";
import type {TeamScoreReport} from "../../engine/platform";
import {DeclaredBoards, isGameSlug} from "./declaredBoards";
import {answerOf, notFound, OnlineRefusal, POST_METHOD, READING_METHODS, refusalAnswerOf, requireMethod, tooManyRequests, unavailable} from "./onlineAnswers";
import {onlineSegmentsOf} from "./onlineSegments";
import type {OnlineSegments} from "./onlineSegments";
import {RequestLimits} from "./requestLimits";
import {jsonBodyOf, requireJsonHeaders, unusableScore} from "./scoreRequestBody";
import {ScoreStore} from "./scoreStore";

const SCORE_METHODS: readonly string[] = [...READING_METHODS, POST_METHOD];
const NO_GROUPS: readonly LeaderboardGroup[] = [];
const OFFER_SEGMENTS = 1;
const SCORES_SEGMENTS = 4;
const BODY_DEADLINE_MS = 5000;

export interface OnlineSiteOptions {
    readonly siteFolder: string;
    readonly dataFolder: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly now?: () => number;
    readonly bodyDeadlineMs?: number;
}

interface OnlineAddress {
    readonly game: string;
    readonly keyOrNoneForOffer: LeaderboardKey | undefined;
}

interface DeclaredBoard {
    readonly game: string;
    readonly key: LeaderboardKey;
    readonly group: LeaderboardGroup;
}

function addressOf(segments: OnlineSegments): OnlineAddress {
    const [game, folder, group, board] = segments;
    if (game === undefined || !isGameSlug(game)) throw notFound();
    if (segments.length === OFFER_SEGMENTS) return {game, keyOrNoneForOffer: undefined};
    if (segments.length !== SCORES_SEGMENTS || folder !== SCORES_FOLDER || group === undefined || board === undefined || !isBoardId(group) || !isBoardId(board)) throw notFound();
    return {game, keyOrNoneForOffer: {group, board}};
}

function requireNoWait(secondsToWait: number | undefined): void {
    if (secondsToWait !== undefined) throw tooManyRequests(secondsToWait);
}

function failureKindOf(error: unknown): string {
    const code = (error as {readonly code?: unknown} | undefined)?.code;
    return typeof code === "string" ? code : errorText(error);
}

export class OnlineSite {
    private readonly declared: DeclaredBoards;
    private readonly store: ScoreStore;
    private readonly limits: RequestLimits;
    private readonly bodyDeadlineMs: number;
    private readonly headers: Readonly<Record<string, string>>;
    private readonly reportedFailures = new Set<string>();

    public constructor({siteFolder, dataFolder, headers, now = () => performance.now(), bodyDeadlineMs = BODY_DEADLINE_MS}: OnlineSiteOptions) {
        this.declared = new DeclaredBoards(siteFolder);
        this.store = new ScoreStore(dataFolder);
        this.limits = new RequestLimits(now);
        this.bodyDeadlineMs = bodyDeadlineMs;
        this.headers = headers;
    }

    public async answer(request: Request, peerAddress: string | undefined): Promise<Response | undefined> {
        const url = new URL(request.url), segments = onlineSegmentsOf(url.pathname);
        if (segments === undefined) return undefined;
        try {
            return answerOf(request.method, await this.answerTo(request, url, addressOf(segments), clientKeyOf(peerAddress, request.headers)), this.headers);
        } catch (error) {
            if (error instanceof OnlineRefusal) return refusalAnswerOf(request.method, error, this.headers);
            throw error;
        }
    }

    public keepTeamScore(game: string, {group: groupId, board, score, details}: TeamScoreReport, playerNames: readonly (string | undefined)[]): void {
        const key = {group: groupId, board};
        try {
            const group = declaredGroupOf(this.declared.groupsOf(game) ?? NO_GROUPS, key), submission = group && teamSubmissionFrom({score, details}, group, playerNames);
            if (group !== undefined && submission !== undefined) this.store.keepTeam(game, key, group.best, submission);
        } catch (error) {
            this.reportOnce(error);
        }
    }

    public close(): void {
        this.store.close();
    }

    private async answerTo(request: Request, url: URL, {game, keyOrNoneForOffer: key}: OnlineAddress, client: string | undefined): Promise<OnlineOffer | LeaderboardPage> {
        requireMethod(request.method, key === undefined ? READING_METHODS : SCORE_METHODS);
        if (key !== undefined && request.method === POST_METHOD) return await this.keptScore(request, game, key, client);
        requireNoWait(this.limits.secondsToWaitOrCountRead(client));
        return key === undefined ? this.offer(game) : this.page(this.declaredBoard(game, key), url.searchParams.get(PLAYER_NAME_PARAMETER));
    }

    private offer(game: string): OnlineOffer {
        return {format: ONLINE_FORMAT, version: ONLINE_VERSION, leaderboards: this.groupsOf(game).some(({boards}) => boards.length > 0)};
    }

    private page({game, key, group}: DeclaredBoard, typedNameOrNull: string | null): LeaderboardPage {
        const name = typedNameOrNull === null ? undefined : playerNameOf(typedNameOrNull);
        return this.reached(() => this.store.page(game, key, group.best, name));
    }

    private async keptScore(request: Request, game: string, key: LeaderboardKey, client: string | undefined): Promise<LeaderboardPage> {
        requireJsonHeaders(request.headers, MAX_SCORE_BODY_BYTES);
        requireNoWait(this.limits.secondsToWaitOrCountPost(client));
        const {group} = this.postedBoard(game, key), submission = scoreSubmissionFrom(await jsonBodyOf(request, {maxBytes: MAX_SCORE_BODY_BYTES, deadlineMs: this.bodyDeadlineMs, unusable: unusableScore}), group);
        if (submission === undefined) throw unusableScore();
        if (this.reached(() => this.store.addsPlayer(game, key, group.best, submission))) requireNoWait(this.limits.secondsToWaitOrCountNewName(client));
        return this.reached(() => this.store.keep(game, key, group.best, submission));
    }

    private groupsOf(game: string): readonly LeaderboardGroup[] {
        const groups = this.reached(() => this.declared.groupsOf(game));
        if (groups === undefined) throw notFound();
        return groups;
    }

    private declaredBoard(game: string, key: LeaderboardKey): DeclaredBoard {
        const group = declaredGroupOf(this.groupsOf(game), key);
        if (group === undefined) throw notFound();
        return {game, key, group};
    }

    private postedBoard(game: string, key: LeaderboardKey): DeclaredBoard {
        const board = this.declaredBoard(game, key);
        if (board.group.players === LeaderboardPlayers.Team) throw notFound();
        return board;
    }

    private reached<Result>(use: () => Result): Result {
        try {
            return use();
        } catch (error) {
            this.reportOnce(error);
            throw unavailable();
        }
    }

    private reportOnce(error: unknown): void {
        const kind = failureKindOf(error);
        if (this.reportedFailures.has(kind)) return;
        this.reportedFailures.add(kind);
        console.error(`online scores can't be reached: ${errorText(error)}`);
    }
}
