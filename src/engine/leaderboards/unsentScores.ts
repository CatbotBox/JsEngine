import type {SaveData} from "../saveData/saveData";
import {savedDocument} from "../saveData/saveDocument";
import {SAVED_FLAG, SAVED_TEXT, savedAs, savedGuard, savedMap, savedRecord} from "../saveData/savedShapes";
import {isBetterScore} from "./leaderboardSettings";
import type {LeaderboardGroup, LeaderboardKey} from "./leaderboardSettings";
import {scoreSubmissionFrom} from "./onlineProtocol";
import type {ScoreDetails, ScoreSubmission} from "./onlineProtocol";
import {playerNameOf} from "./playerName";

export const NO_PLAYER_NAME = "";

const ANY_PLAYER_NAME = "Player";
const NOT_OFFERED = false;
const OFFERED = true;

export interface DeclaredBoard {
    readonly key: LeaderboardKey;
    readonly group: LeaderboardGroup;
}

export interface UnsentScore extends ScoreSubmission, DeclaredBoard {
}

interface SavedOnlineScores {
    readonly playerName: string;
    readonly offered: boolean;
    readonly unsent: ReadonlyMap<string, ScoreSubmission>;
}

const SAVED_WHOLE_NUMBER = savedGuard<number>("a whole number", (data): data is number => Number.isSafeInteger(data));
const SAVED_DETAILS = savedAs(savedMap(SAVED_WHOLE_NUMBER), (values): ScoreDetails => Object.fromEntries(values), details => new Map(Object.entries(details)));
const SAVED_SUBMISSION = savedRecord({name: SAVED_TEXT, score: SAVED_WHOLE_NUMBER, details: SAVED_DETAILS});

export const ONLINE_SCORES_DOCUMENT = savedDocument<SavedOnlineScores>(
    "onlineScores",
    savedAs(savedRecord({playerName: SAVED_TEXT, offered: SAVED_FLAG, unsent: savedMap(SAVED_SUBMISSION)}), (saved): SavedOnlineScores => saved, value => ({...value, unsent: new Map(value.unsent)})),
    () => ({playerName: NO_PLAYER_NAME, offered: NOT_OFFERED, unsent: new Map()}),
);

export function boardTextOf({group, board}: LeaderboardKey): string {
    return `${group}/${board}`;
}

export function fittingScore(group: LeaderboardGroup, name: string, score: number, details: ScoreDetails): ScoreSubmission | undefined {
    const unnamed = name === NO_PLAYER_NAME, submission = scoreSubmissionFrom({name: unnamed ? ANY_PLAYER_NAME : name, score, details}, group);
    return submission && {...submission, name: unnamed ? NO_PLAYER_NAME : submission.name, details: {...details}};
}

function declaredBoards(groups: readonly LeaderboardGroup[]): DeclaredBoard[] {
    return groups.flatMap(group => group.boards.map(board => ({key: {group: group.id, board}, group})));
}

export class UnsentScores {
    private readonly _unsent = new Map<string, UnsentScore>();
    private _playerName: string;
    private _siteOffered: boolean;

    public constructor(private readonly saveData: SaveData, groups: readonly LeaderboardGroup[]) {
        const saved = saveData.load(ONLINE_SCORES_DOCUMENT);
        this._playerName = playerNameOf(saved.playerName) ?? NO_PLAYER_NAME;
        this._siteOffered = saved.offered;
        for (const declared of declaredBoards(groups)) {
            const id = boardTextOf(declared.key), entry = saved.unsent.get(id);
            const submission = entry && fittingScore(declared.group, entry.name, entry.score, entry.details);
            if (submission !== undefined) this._unsent.set(id, {...declared, ...submission});
        }
    }

    public get playerName(): string {
        return this._playerName;
    }

    public get siteOffered(): boolean {
        return this._siteOffered;
    }

    public of(key: LeaderboardKey): UnsentScore | undefined {
        return this._unsent.get(boardTextOf(key));
    }

    public nextNamed(): UnsentScore | undefined {
        return [...this._unsent.values()].find(({name}) => name !== NO_PLAYER_NAME);
    }

    public keepBest(score: UnsentScore): UnsentScore {
        const kept = this.of(score.key);
        if (kept !== undefined && !isBetterScore(score.group.best, score.score, kept.score)) return kept;
        this._unsent.set(boardTextOf(score.key), score);
        this.save();
        return score;
    }

    public remove(score: UnsentScore): boolean {
        if (this.of(score.key) !== score) return false;
        this._unsent.delete(boardTextOf(score.key));
        this.save();
        return true;
    }

    public rename(playerName: string): void {
        this._playerName = playerName;
        for (const [id, score] of this._unsent) if (score.name === NO_PLAYER_NAME) this._unsent.set(id, {...score, name: playerName});
        this.save();
    }

    public rememberOffer(): void {
        this._siteOffered = OFFERED;
        this.save();
    }

    public forgetOffer(): void {
        if (this._siteOffered) this.write(NOT_OFFERED);
        this._siteOffered = NOT_OFFERED;
        this._unsent.clear();
    }

    private save(): void {
        if (this._siteOffered) this.write(OFFERED);
    }

    private write(offered: boolean): void {
        this.saveData.save(ONLINE_SCORES_DOCUMENT, {playerName: this._playerName, offered, unsent: this._unsent});
    }
}
