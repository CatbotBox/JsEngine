import {constants, Database} from "bun:sqlite";
import {chmodSync, mkdirSync, statSync, writeFileSync} from "fs";
import {dirname, join} from "path";
import {isBetterScore, LeaderboardBest, playerKeyOf, SHOWN_LEADERBOARD_ROWS, teamKeyOf} from "../../engine/leaderboards";
import type {LeaderboardKey, LeaderboardPage, LeaderboardRow, ScoreDetails, ScoreSubmission} from "../../engine/leaderboards";
import {CliError} from "../cliArguments";
import {PRIVATE_FILE_MODE, PRIVATE_FOLDER_MODE} from "../userStateFolder";

export const MOST_KEPT_ROWS = 200;

const SCORES_FILE = "scores.sqlite";
const EMPTY_FORMAT = 0;
const STORE_FORMAT = 1;
const BUSY_WAIT_MS = 1000;
const DELETE_LOG_ON_CLOSE = 0;
const LOWEST_FIRST = 1;
const HIGHEST_FIRST = -1;
const BOARD_SEPARATOR = "/";
const APPEND = "a";
const NO_PLAYER = "";
const IS_OWN = 1;
const EMPTY_PAGE: LeaderboardPage = {count: 0, rows: []};

const IS_ROW_OF_PLAYER = "(player = $player or instr(player, $teamPart) > 0)";
const IS_IN_PLACE = "($game is null or (game = $game and board = $board))";
const CREATE_TABLES = `
    create table scores (
        game text not null, board text not null, player text not null,
        name text not null, score integer not null, details text not null, sequence integer not null,
        primary key (game, board, player)
    ) strict, without rowid;
    create table boards (game text not null, board text not null, direction integer not null, primary key (game, board)) strict, without rowid;
    create unique index scores_by_sequence on scores (sequence);
    create index scores_by_player on scores (player);
    pragma user_version = ${STORE_FORMAT};
`;
const SELECT_PAGE = `
    select * from (
        select name, score, details, count(*) over () as count, row_number() over (order by score * $direction, sequence) as place, ${IS_ROW_OF_PLAYER} as isOwn
        from scores where game = $game and board = $board
    ) where place <= $shown or isOwn order by place limit $shown + 1
`;
const SELECT_BOARDS = `
    select game, board, name, score, details, row_number() over (partition by game, board order by score * direction, sequence) as place
    from scores join boards using (game, board) where $game is null or game = $game order by game, board, place
`;
const SELECT_SCORE = "select score from scores where game = $game and board = $board and player = $player";
const SELECT_PLAYER = "select 1 from scores where player = $player limit 1";
const COUNT_AHEAD = "select count(*) as ahead from scores where game = $game and board = $board and score * $direction <= $score * $direction";
const KEEP_DIRECTION = `
    insert into boards (game, board, direction) values ($game, $board, $direction)
    on conflict (game, board) do update set direction = excluded.direction where direction <> excluded.direction
`;
const KEEP_SCORE = `
    insert or replace into scores (game, board, player, name, score, details, sequence)
    values ($game, $board, $player, $name, $score, $details, (select coalesce(max(sequence), 0) + 1 from scores))
`;
const RENAME_PLAYER = "update scores set name = $name where player = $player and name <> $name";
const TRIM_BOARD = `
    delete from scores where game = $game and board = $board and player in (
        select player from scores where game = $game and board = $board order by score * $direction, sequence limit -1 offset $kept
    )
`;
const REMOVE_PLAYER = `delete from scores where ${IS_ROW_OF_PLAYER} and ${IS_IN_PLACE}`;
const REMOVE_TEAM = `delete from scores where player = $player and ${IS_IN_PLACE}`;
const CLEAR_BOARD = "delete from scores where game = $game and board = $board";

export interface GameBoard extends LeaderboardKey {
    readonly game: string;
}

export interface StoredBoard {
    readonly path: string;
    readonly rows: readonly LeaderboardRow[];
}

type BoundValues = Record<string, string | number | null>;

interface RankedBoard {
    readonly game: string;
    readonly board: string;
    readonly direction: number;
}

interface StoredRow {
    readonly name: string;
    readonly score: number;
    readonly details: string;
    readonly place: number;
}

interface StoredPageRow extends StoredRow {
    readonly isOwn: number;
    readonly count: number;
}

interface StoredBoardRow extends StoredRow {
    readonly game: string;
    readonly board: string;
}

interface Connection {
    readonly database: Database;
    readonly fileId: number | undefined;
}

export function scoresFileIn(folder: string): string {
    return join(folder, SCORES_FILE);
}

export function boardPathOf({game, group, board}: GameBoard): string {
    return [game, group, board].join(BOARD_SEPARATOR);
}

function storedBoardOf({group, board}: LeaderboardKey): string {
    return group + BOARD_SEPARATOR + board;
}

function directionOf(best: LeaderboardBest): number {
    return best === LeaderboardBest.Lowest ? LOWEST_FIRST : HIGHEST_FIRST;
}

function rowOf({place, name, score, details}: StoredRow): LeaderboardRow {
    return {place, name, score, details: JSON.parse(details) as ScoreDetails};
}

function playerValuesOf(name: string): BoundValues {
    return {player: playerKeyOf(name), teamPart: teamKeyOf(name)};
}

function placeValuesOf(boardOrNone: GameBoard | undefined): BoundValues {
    return boardOrNone === undefined ? {game: null, board: null} : {game: boardOrNone.game, board: storedBoardOf(boardOrNone)};
}

function pageOf(rows: readonly StoredPageRow[]): LeaderboardPage {
    if (rows.length === 0) return EMPTY_PAGE;
    const own = rows.find(({isOwn}) => isOwn === IS_OWN);
    return {count: rows[0].count, rows: rows.filter(({place}) => place <= SHOWN_LEADERBOARD_ROWS).map(rowOf), ...(own === undefined ? {} : {own: rowOf(own)})};
}

function readPage(database: Database, board: RankedBoard, playerName: string): LeaderboardPage {
    return pageOf(database.query<StoredPageRow, BoundValues>(SELECT_PAGE).all({...board, ...playerValuesOf(playerName), shown: SHOWN_LEADERBOARD_ROWS}));
}

function keepBest(database: Database, {game, board, direction}: RankedBoard, best: LeaderboardBest, player: string, {name, score, details}: ScoreSubmission): void {
    const kept = database.query<{readonly score: number}, BoundValues>(SELECT_SCORE).get({game, board, player});
    database.query(KEEP_DIRECTION).run({game, board, direction});
    if (kept === null || isBetterScore(best, score, kept.score)) database.query(KEEP_SCORE).run({game, board, player, name, score, details: JSON.stringify(details)});
    database.query(TRIM_BOARD).run({game, board, direction, kept: MOST_KEPT_ROWS});
}

function fileIdOf(path: string): number | undefined {
    return statSync(path, {throwIfNoEntry: false})?.ino;
}

function createPrivateFile(path: string): void {
    mkdirSync(dirname(path), {recursive: true, mode: PRIVATE_FOLDER_MODE});
    writeFileSync(path, "", {flag: APPEND, mode: PRIVATE_FILE_MODE});
    chmodSync(path, PRIVATE_FILE_MODE);
}

function formatOf(database: Database): number {
    return database.query<{readonly user_version: number}, []>("pragma user_version").get()!.user_version;
}

function requireKnownFormat(database: Database, path: string): void {
    const format = formatOf(database);
    if (format > STORE_FORMAT) throw new CliError(`${path} was written by a newer version of JsEngine (its format is ${format}, this version reads ${STORE_FORMAT}); update JsEngine, or move the file away to start with no scores`);
}

function openedDatabase(path: string): Database {
    const database = new Database(path, {readwrite: true, create: false, strict: true});
    try {
        database.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, DELETE_LOG_ON_CLOSE);
        database.run(`pragma busy_timeout = ${BUSY_WAIT_MS}`);
        database.run("pragma synchronous = full");
        requireKnownFormat(database, path);
        return database;
    } catch (error) {
        database.close();
        throw error;
    }
}

function prepareEmptyDatabase(database: Database): void {
    database.run("pragma journal_mode = wal");
    database.transaction(() => {
        if (formatOf(database) === EMPTY_FORMAT) database.run(CREATE_TABLES);
    }).immediate();
}

export class ScoreStore {
    private readonly path: string;
    private connectionOrNone: Connection | undefined;

    public constructor(folder: string) {
        this.path = scoresFileIn(folder);
    }

    public page(game: string, key: LeaderboardKey, best: LeaderboardBest, nameOrNone: string | undefined): LeaderboardPage {
        const database = this.existingDatabase();
        return database === undefined ? EMPTY_PAGE : readPage(database, {game, board: storedBoardOf(key), direction: directionOf(best)}, nameOrNone ?? NO_PLAYER);
    }

    public keep(game: string, key: LeaderboardKey, best: LeaderboardBest, submission: ScoreSubmission): LeaderboardPage {
        const board = {game, board: storedBoardOf(key), direction: directionOf(best)}, {name} = submission, player = playerKeyOf(name);
        return this.changed(database => {
            keepBest(database, board, best, player, submission);
            database.query(RENAME_PLAYER).run({player, name});
            return readPage(database, board, name);
        });
    }

    public keepTeam(game: string, key: LeaderboardKey, best: LeaderboardBest, submission: ScoreSubmission): void {
        const board = {game, board: storedBoardOf(key), direction: directionOf(best)};
        this.changed(database => keepBest(database, board, best, teamKeyOf(submission.name), submission));
    }

    public addsPlayer(game: string, key: LeaderboardKey, best: LeaderboardBest, {name, score}: ScoreSubmission): boolean {
        const database = this.existingDatabase();
        if (database === undefined) return true;
        if (database.query(SELECT_PLAYER).get({player: playerKeyOf(name)}) !== null) return false;
        const board = {game, board: storedBoardOf(key), direction: directionOf(best)};
        return database.query<{readonly ahead: number}, BoundValues>(COUNT_AHEAD).get({...board, score})!.ahead < MOST_KEPT_ROWS;
    }

    public boards(gameOrNone: string | undefined): readonly StoredBoard[] {
        const rowsByPath = new Map<string, LeaderboardRow[]>();
        const stored = this.existingDatabase()?.query<StoredBoardRow, BoundValues>(SELECT_BOARDS).all({game: gameOrNone ?? null}) ?? [];
        for (const row of stored) {
            const path = row.game + BOARD_SEPARATOR + row.board, rows = rowsByPath.get(path) ?? [];
            rows.push(rowOf(row));
            rowsByPath.set(path, rows);
        }
        return [...rowsByPath].map(([path, rows]) => ({path, rows}));
    }

    public remove(playerName: string, boardOrNone: GameBoard | undefined): number {
        return this.existingDatabase()?.query(REMOVE_PLAYER).run({...placeValuesOf(boardOrNone), ...playerValuesOf(playerName)}).changes ?? 0;
    }

    public removeTeam(teamName: string, boardOrNone: GameBoard | undefined): number {
        return this.existingDatabase()?.query(REMOVE_TEAM).run({...placeValuesOf(boardOrNone), player: teamKeyOf(teamName)}).changes ?? 0;
    }

    public clear(board: GameBoard): number {
        return this.existingDatabase()?.query(CLEAR_BOARD).run({game: board.game, board: storedBoardOf(board)}).changes ?? 0;
    }

    public close(): void {
        this.connectionOrNone?.database.close();
        this.connectionOrNone = undefined;
    }

    private changed<Result>(change: (database: Database) => Result): Result {
        const database = this.existingDatabase() ?? this.createdDatabase();
        return database.transaction(() => change(database)).immediate();
    }

    private existingDatabase(): Database | undefined {
        const fileId = fileIdOf(this.path);
        if (this.connectionOrNone?.fileId !== fileId) this.close();
        if (fileId === undefined || this.connectionOrNone !== undefined) return this.connectionOrNone?.database;
        const database = openedDatabase(this.path);
        if (formatOf(database) === EMPTY_FORMAT) {
            database.close();
            return undefined;
        }
        return this.connected(database);
    }

    private createdDatabase(): Database {
        createPrivateFile(this.path);
        const database = openedDatabase(this.path);
        try {
            prepareEmptyDatabase(database);
        } catch (error) {
            database.close();
            throw error;
        }
        return this.connected(database);
    }

    private connected(database: Database): Database {
        this.connectionOrNone = {database, fileId: fileIdOf(this.path)};
        return database;
    }
}
