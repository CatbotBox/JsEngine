import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {OnlinePlayer} from "../online/onlinePlayer";
import {playerNameOf} from "../online/playerName";
import type {SiteAnswer} from "../online/siteRequests";
import type {PlatformSite} from "../platform/platform";
import {saveDataOf} from "../saveData/saveData";
import type {SaveData} from "../saveData/saveData";
import {boardTextOf, declaredBoardOf, requireDeclaredDetails, requirePlayerBoard} from "./declaredBoard";
import type {DeclaredBoard} from "./declaredBoard";
import {leaderboardSettingsOf} from "./leaderboardSettings";
import type {LeaderboardKey, LeaderboardSettings} from "./leaderboardSettings";
import {leaderboardPageFrom, onlineOfferFrom} from "./onlineProtocol";
import type {LeaderboardPage, ScoreDetails} from "./onlineProtocol";
import {OnlineSite, SITE_REQUEST_TIMEOUT_MS} from "./onlineSite";
import {isRowOf} from "./teamName";
import {fittingScore, NO_PLAYER_NAME, UnsentScores} from "./unsentScores";
import type {UnsentScore} from "./unsentScores";

export enum LeaderboardListState {
    Loading,
    Ready,
    Unreachable,
}

export enum ScoreSendState {
    NeedsName,
    Sending,
    Sent,
    NotSent,
    Refused,
}

export interface LeaderboardList {
    readonly state: LeaderboardListState;
    readonly page?: LeaderboardPage;
}

export interface SentScore {
    readonly state: ScoreSendState;
    readonly score: number;
}

export interface LeaderboardsOptions {
    readonly site: PlatformSite | undefined;
    readonly settings: LeaderboardSettings;
    readonly saveData: SaveData;
    readonly player?: OnlinePlayer;
    readonly requestTimeoutMs?: number;
}

enum SiteOffer {
    Unknown,
    Offered,
    Remembered,
    NotOffered,
}

interface ListRequest {
    readonly playerName: string;
}

interface BoardList extends DeclaredBoard {
    state: LeaderboardListState;
    page: LeaderboardPage | undefined;
    request: ListRequest | undefined;
}

const FIRST_CLIENT_ERROR_STATUS = 400;
const FIRST_SERVER_ERROR_STATUS = 500;
const RETRIED_STATUSES: readonly number[] = [408, 429];

function refuses({status}: SiteAnswer): boolean {
    return status >= FIRST_CLIENT_ERROR_STATUS && status < FIRST_SERVER_ERROR_STATUS && !RETRIED_STATUSES.includes(status);
}

function offersLeaderboards({ok, data}: SiteAnswer): boolean {
    return ok && onlineOfferFrom(data)?.leaderboards === true;
}

function pageIn(answer: SiteAnswer | undefined, {group}: DeclaredBoard): LeaderboardPage | undefined {
    return answer?.ok === true ? leaderboardPageFrom(answer.data, group) : undefined;
}

export class Leaderboards extends Resource {
    private readonly _site: OnlineSite | undefined;
    private readonly _settings: LeaderboardSettings;
    private readonly _unsent: UnsentScores;
    private readonly _player: OnlinePlayer;
    private readonly _lists = new Map<string, BoardList>();
    private readonly _sentScores = new Map<string, SentScore>();
    private readonly _underWay = new Set<Promise<void>>();
    private _offer: SiteOffer;
    private _asking = false;
    private _sending = false;
    private _revision = 0;

    public constructor({site, settings, saveData, player = new OnlinePlayer(), requestTimeoutMs = SITE_REQUEST_TIMEOUT_MS}: LeaderboardsOptions) {
        super();
        this._site = OnlineSite.of(site, requestTimeoutMs);
        this._settings = settings;
        this._unsent = new UnsentScores(saveData, settings.groups);
        this._player = player;
        this.sharePlayerName();
        this._offer = this._site === undefined ? SiteOffer.NotOffered : SiteOffer.Unknown;
    }

    public get offered(): boolean {
        return this._offer === SiteOffer.Offered || this._offer === SiteOffer.Remembered;
    }

    public get revision(): number {
        return this._revision;
    }

    public get playerName(): string {
        return this._unsent.playerName;
    }

    public rename(text: string): boolean {
        const name = playerNameOf(text);
        if (name === undefined || this._offer === SiteOffer.NotOffered) return false;
        this._unsent.rename(name);
        this.sharePlayerName();
        this.replaceSendStates(ScoreSendState.NeedsName, ScoreSendState.Sending);
        this.changed();
        this.proceed();
        return true;
    }

    public connect(): void {
        this.proceed();
    }

    public submit(key: LeaderboardKey, score: number, details: ScoreDetails): void {
        const declared = this.declared(key), submission = fittingScore(declared.group, this.playerName, score, details);
        requirePlayerBoard(declared);
        requireDeclaredDetails(declared, details);
        if (this._offer === SiteOffer.NotOffered) return;
        if (submission === undefined) {
            if (this._sentScores.delete(boardTextOf(key))) this.changed();
            return;
        }
        const kept = this._unsent.keepBest({...declared, ...submission});
        this._sentScores.set(boardTextOf(key), {state: kept.name === NO_PLAYER_NAME ? ScoreSendState.NeedsName : ScoreSendState.Sending, score});
        this.changed();
        this.proceed();
    }

    public refresh(key: LeaderboardKey): void {
        const declared = this.declared(key);
        if (this._offer === SiteOffer.NotOffered) return;
        const list = this.listFor(declared);
        if (list.state !== LeaderboardListState.Loading) {
            list.state = LeaderboardListState.Loading;
            this.changed();
        }
        this.proceed();
    }

    public listOf(key: LeaderboardKey): LeaderboardList {
        const list = this._lists.get(boardTextOf(this.declared(key).key));
        if (list === undefined) return {state: this.unloadedState()};
        const {state, page} = list;
        return {state, page: page?.own === undefined || isRowOf(list.group, page.own.name, this.playerName) ? page : {...page, own: undefined}};
    }

    public sentScoreOf(key: LeaderboardKey): SentScore | undefined {
        return this._sentScores.get(boardTextOf(this.declared(key).key));
    }

    public unsentScoreOf(key: LeaderboardKey): UnsentScore | undefined {
        return this._unsent.of(this.declared(key).key);
    }

    public async settled(): Promise<void> {
        while (this._underWay.size > 0) await Promise.all(this._underWay);
    }

    private declared(key: LeaderboardKey): DeclaredBoard {
        return declaredBoardOf(this._settings, key);
    }

    private sharePlayerName(): void {
        this._player.nameOrNone = this.playerName === NO_PLAYER_NAME ? undefined : this.playerName;
    }

    private unloadedState(): LeaderboardListState {
        return this._offer === SiteOffer.Unknown || this._offer === SiteOffer.Offered ? LeaderboardListState.Loading : LeaderboardListState.Unreachable;
    }

    private listFor(declared: DeclaredBoard): BoardList {
        const id = boardTextOf(declared.key), existing = this._lists.get(id);
        if (existing !== undefined) return existing;
        const list: BoardList = {...declared, state: LeaderboardListState.Loading, page: undefined, request: undefined};
        this._lists.set(id, list);
        return list;
    }

    private changed(): void {
        this._revision++;
    }

    private track(work: Promise<void>): void {
        const tracked = work.finally(() => this._underWay.delete(tracked));
        this._underWay.add(tracked);
    }

    private proceed(): void {
        const site = this._site;
        if (site === undefined || this._offer === SiteOffer.NotOffered || this._asking) return;
        if (this._offer !== SiteOffer.Offered) {
            this.track(this.askForOffer(site));
            return;
        }
        for (const list of this._lists.values()) {
            const wanted = list.state === LeaderboardListState.Loading && list.request?.playerName !== this.playerName;
            if (wanted) this.track(this.loadList(site, list));
        }
        if (!this._sending) this.track(this.sendUnsent(site));
    }

    private async askForOffer(site: OnlineSite): Promise<void> {
        this._asking = true;
        const answer = await site.askOffer();
        this._asking = false;
        if (answer === undefined) this.goOnUnanswered();
        else if (offersLeaderboards(answer)) {
            this._offer = SiteOffer.Offered;
            this._unsent.rememberOffer();
        } else {
            this._offer = SiteOffer.NotOffered;
            this._unsent.forgetOffer();
            this._lists.clear();
            this._sentScores.clear();
        }
        this.changed();
        if (this._offer === SiteOffer.Offered) this.proceed();
    }

    private goOnUnanswered(): void {
        this._offer = this._unsent.siteOffered ? SiteOffer.Remembered : SiteOffer.Unknown;
        for (const list of this._lists.values()) list.state = LeaderboardListState.Unreachable;
        this.replaceSendStates(ScoreSendState.Sending, ScoreSendState.NotSent);
    }

    private async loadList(site: OnlineSite, list: BoardList): Promise<void> {
        const request: ListRequest = {playerName: this.playerName};
        list.request = request;
        const page = pageIn(await site.askPage(list.key, request.playerName), list);
        if (list.request !== request) return;
        list.request = undefined;
        list.page = page ?? list.page;
        list.state = page === undefined ? LeaderboardListState.Unreachable : LeaderboardListState.Ready;
        this.changed();
    }

    private async sendUnsent(site: OnlineSite): Promise<void> {
        this._sending = true;
        let answered = true;
        for (let next = this._unsent.nextNamed(); answered && next !== undefined; next = this._unsent.nextNamed()) answered = await this.send(site, next);
        this._sending = false;
    }

    private async send(site: OnlineSite, score: UnsentScore): Promise<boolean> {
        const answer = await site.sendScore(score.key, score), page = pageIn(answer, score);
        const refused = answer !== undefined && refuses(answer), answered = page !== undefined || refused;
        if (page !== undefined) this.showSentPage(score, page);
        if (!answered) this.replaceSendStates(ScoreSendState.Sending, ScoreSendState.NotSent);
        else if (this._unsent.remove(score)) this.finishSentScore(score.key, refused ? ScoreSendState.Refused : ScoreSendState.Sent);
        this.changed();
        if (page !== undefined) this.proceed();
        return answered;
    }

    private showSentPage(score: UnsentScore, page: LeaderboardPage): void {
        const list = this.listFor(score);
        list.request = undefined;
        list.page = page;
        list.state = isRowOf(score.group, score.name, this.playerName) ? LeaderboardListState.Ready : LeaderboardListState.Loading;
    }

    private finishSentScore(key: LeaderboardKey, state: ScoreSendState): void {
        const id = boardTextOf(key), sent = this._sentScores.get(id);
        if (sent !== undefined) this._sentScores.set(id, {...sent, state});
    }

    private replaceSendStates(from: ScoreSendState, to: ScoreSendState): void {
        for (const [id, sent] of this._sentScores) if (sent.state === from) this._sentScores.set(id, {...sent, state: to});
    }
}

export function leaderboardsOf(world: World): Leaderboards {
    const {resources, platform: {site}} = world;
    return resources.tryGet(Leaderboards)
        ?? resources.insert(new Leaderboards({site, settings: leaderboardSettingsOf(world), saveData: saveDataOf(world), player: resources.getOrCreate(OnlinePlayer)}));
}
