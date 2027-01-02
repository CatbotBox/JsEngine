import {errorText} from "../../engine/debugging/errorText";
import {limitedLines} from "../output/textLimits";
import {isBoardId, playerNameOf, TEAM_NAME_SEPARATOR, teamNameFrom} from "../../engine/leaderboards";
import type {LeaderboardRow} from "../../engine/leaderboards";
import {CliError, EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import type {ParsedArguments} from "../cliArguments";
import {isGameSlug} from "../online/declaredBoards";
import {boardPathOf, scoresFileIn, ScoreStore} from "../online/scoreStore";
import type {GameBoard, StoredBoard} from "../online/scoreStore";
import type {CommandResult} from "./command";
import {ONLINE_DATA_OPTION, onlineDataFolderOf} from "./onlineData";

const COMMAND = "scores";
const LIST_OPERATION = "list";
const REMOVE_OPERATION = "remove";
const CLEAR_OPERATION = "clear";
const OPERATIONS: readonly string[] = [LIST_OPERATION, REMOVE_OPERATION, CLEAR_OPERATION];
const OPTION_PREFIX = "--";
const DATA_ARGUMENT = OPTION_PREFIX + ONLINE_DATA_OPTION;
const PATH_SEPARATOR = "/";
const BOARD_PARTS = 3;
const BOARD_FORM = "<game>/<group>/<board>";
const BOARD_EXAMPLE = "marble/levels/level-1";
const TEAM_EXAMPLE = "\"Mia, Tom\"";
const ROW_INDENT = "  ";
const COLUMN_GAP = "  ";
const DETAIL_GAP = " ";
const ONE = 1;

const OPTIONS = {[ONLINE_DATA_OPTION]: {kind: "value"}, full: {kind: "flag"}} as const;
const MAX_LINES_LISTED = 100;

interface ExpectedArguments {
    readonly fewest: number;
    readonly most: number;
    readonly form: string;
}

const LIST_ARGUMENTS: ExpectedArguments = {fewest: 0, most: 1, form: "[<game>]"};
const REMOVE_ARGUMENTS: ExpectedArguments = {fewest: 1, most: 2, form: `<name> [${BOARD_FORM}], with quotes around a name that has spaces and around the names of a team`};
const CLEAR_ARGUMENTS: ExpectedArguments = {fewest: 1, most: 1, form: BOARD_FORM};

interface Removal {
    readonly owner: string;
    readonly removeFrom: (store: ScoreStore, boardOrNone: GameBoard | undefined) => number;
}

type StoreUse = (store: ScoreStore, scoresFile: string) => void;

function counted(count: number, noun: string): string {
    return `${count} ${noun}${count === ONE ? "" : "s"}`;
}

function boardOf(text: string): GameBoard {
    const parts = text.split(PATH_SEPARATOR), [game, group, board] = parts;
    if (parts.length === BOARD_PARTS && isGameSlug(game) && isBoardId(group) && isBoardId(board)) return {game, group, board};
    throw usageError(`a board is ${BOARD_FORM}, e.g. ${BOARD_EXAMPLE}; got "${text}" (jsengine ${COMMAND} ${LIST_OPERATION} prints them)`);
}

function gameOf(text: string): string {
    if (isGameSlug(text)) return text;
    throw usageError(`a game is the name of its folder on the site, in small letters, digits and "-"; got "${text}"`);
}

function playerOf(text: string): string {
    const name = playerNameOf(text);
    if (name === undefined) throw usageError(`"${text}" is not a name a player can have`);
    return name;
}

function teamOf(text: string): string {
    const team = teamNameFrom(text);
    if (team === undefined) throw usageError(`"${text}" is not a team; a team is the names of its players with commas between them, e.g. ${TEAM_EXAMPLE}`);
    return team;
}

function removalOf(text: string): Removal {
    if (text.includes(TEAM_NAME_SEPARATOR)) {
        const team = teamOf(text);
        return {owner: `the team ${team}`, removeFrom: (store, board) => store.removeTeam(team, board)};
    }
    const name = playerOf(text);
    return {owner: name, removeFrom: (store, board) => store.remove(name, board)};
}

function requireArguments(operation: string, given: readonly string[], {fewest, most, form}: ExpectedArguments): void {
    if (given.length >= fewest && given.length <= most) return;
    throw usageError(`jsengine ${COMMAND} ${operation} takes ${form}; got ${counted(given.length, "argument")}`);
}

function useStore({options}: ParsedArguments, use: StoreUse): CommandResult {
    const folder = onlineDataFolderOf(options), scoresFile = scoresFileIn(folder), store = new ScoreStore(folder);
    try {
        use(store, scoresFile);
        return EXIT_SUCCESS;
    } catch (error) {
        throw error instanceof CliError ? error : new CliError(`the scores in ${scoresFile} can't be used: ${errorText(error)}`);
    } finally {
        store.close();
    }
}

function rowColumns({place, name, score, details}: LeaderboardRow): readonly string[] {
    return [`${place}.`, name, String(score), Object.entries(details).map(([id, amount]) => `${id}=${amount}`).join(DETAIL_GAP)];
}

function boardLines({path, rows}: StoredBoard): readonly string[] {
    const lines = rows.map(rowColumns), widths = lines[0].map((_, column) => Math.max(...lines.map(line => line[column].length)));
    return [`${path}: ${counted(rows.length, "score")}`, ...lines.map(line => (ROW_INDENT + line.map((text, column) => text.padEnd(widths[column])).join(COLUMN_GAP)).trimEnd())];
}

function listScores(parsed: ParsedArguments): CommandResult {
    requireArguments(LIST_OPERATION, parsed.positionals, LIST_ARGUMENTS);
    const [text] = parsed.positionals, game = text === undefined ? undefined : gameOf(text);
    return useStore(parsed, (store, scoresFile) => {
        const boards = store.boards(game);
        const lines = boards.flatMap(boardLines);
        const shown = parsed.options.flag("full") ? lines : limitedLines(lines, MAX_LINES_LISTED, "give one game; --full shows everything");
        console.log(boards.length === 0 ? `no scores${game === undefined ? "" : ` for ${game}`} in ${scoresFile}` : shown.join("\n"));
    });
}

function removeScores(parsed: ParsedArguments): CommandResult {
    requireArguments(REMOVE_OPERATION, parsed.positionals, REMOVE_ARGUMENTS);
    const [text, boardText] = parsed.positionals, {owner, removeFrom} = removalOf(text), board = boardText === undefined ? undefined : boardOf(boardText);
    return useStore(parsed, store => console.log(`removed ${counted(removeFrom(store, board), "score")} of ${owner}${board === undefined ? "" : ` from ${boardPathOf(board)}`}`));
}

function clearScores(parsed: ParsedArguments): CommandResult {
    requireArguments(CLEAR_OPERATION, parsed.positionals, CLEAR_ARGUMENTS);
    const board = boardOf(parsed.positionals[0]);
    return useStore(parsed, store => console.log(`removed ${counted(store.clear(board), "score")} from ${boardPathOf(board)}`));
}

function parsedRemoval(args: readonly string[]): ParsedArguments {
    const [first, ...rest] = args, startsWithName = first !== undefined && first.startsWith(OPTION_PREFIX) && !first.startsWith(DATA_ARGUMENT);
    if (!startsWithName) return parseArguments(COMMAND, args, OPTIONS);
    const {positionals, options} = parseArguments(COMMAND, rest, OPTIONS);
    return {positionals: [first, ...positionals], options};
}

export async function scoresCommand(args: readonly string[]): Promise<CommandResult> {
    const [operation, ...rest] = args;
    if (operation === LIST_OPERATION) return listScores(parseArguments(COMMAND, rest, OPTIONS));
    if (operation === REMOVE_OPERATION) return removeScores(parsedRemoval(rest));
    if (operation === CLEAR_OPERATION) return clearScores(parseArguments(COMMAND, rest, OPTIONS));
    throw usageError(`jsengine ${COMMAND} needs one of ${OPERATIONS.join(", ")} first${operation === undefined ? "" : `; got "${operation}"`}`);
}
