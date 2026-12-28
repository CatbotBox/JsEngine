import type {Entity, World} from "@jsengine/engine/core";
import {leaderboardSettingsOf, playerNameText, shownLeaderboardOf} from "@jsengine/engine/leaderboards";
import {formatHudText, UiButton, writeUiText} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {SwarmConfig} from "../../../generated/config";
import {HighScoreMode} from "../../progress/highScores";
import {titleScoreText} from "../../progress/highScoreText";
import {soloLeaderboardOf} from "../../progress/onlineScores";
import {swarmProgressOf} from "../../progress/progress";
import {paintButtonLabel, showNode, showOptionalLines} from "../hud/hudLabels";
import {scoreColumns} from "../hud/hudScoreTables";
import {showTable} from "../hud/hudTable";
import type {TableColumn} from "../hud/hudTable";
import type {SwarmHighScoresMenu} from "./highScoresComponents";
import {OnlineScoreRows} from "./onlineScoreRows";

const LIST_SEPARATOR = "   ";
const NO_TEXT = "";
const HIDDEN = false;
const NO_LINES: readonly string[] = [];
const NO_COLUMNS: readonly TableColumn[] = [];

export const HighScoresSource = {
    Device: "device",
    Online: "online",
} as const;

export type HighScoresSource = typeof HighScoresSource[keyof typeof HighScoresSource];

export interface HighScoresChoice {
    readonly source: HighScoresSource;
    readonly mode: HighScoreMode;
    readonly difficulty: string;
    readonly focused: Entity;
}

export class HighScoresView {
    private readonly _onlineRows = new OnlineScoreRows();

    public show(world: World, nodes: Readonly<SwarmHighScoresMenu>, choice: HighScoresChoice): void {
        const {hud, menu} = world.resources.get(SwarmConfig), settings = leaderboardSettingsOf(world), online = choice.source === HighScoresSource.Online;
        const {soloName, coopName} = hud.highScores;
        writeUiText(world, nodes.deviceTab, settings.thisDevice);
        writeUiText(world, nodes.onlineTab, settings.online);
        this.markTab(world, nodes.deviceTab, !online, choice.focused);
        this.markTab(world, nodes.onlineTab, online, choice.focused);
        writeUiText(world, nodes.difficulty, formatHudText(hud.title.difficultyPickerFormat, {difficulty: choice.difficulty}));
        writeUiText(world, nodes.mode, formatHudText(menu.highScores.modePickerFormat, {mode: choice.mode === HighScoreMode.Coop ? coopName : soloName}));
        writeUiText(world, nodes.name, playerNameText(world));
        showNode(world, nodes.mode, !online);
        showNode(world, nodes.soloOnly, online);
        showNode(world, nodes.name, online);
        if (online) this.showOnline(world, nodes, choice.difficulty);
        else this.showDevice(world, nodes, choice);
    }

    private showDevice(world: World, nodes: Readonly<SwarmHighScoresMenu>, {mode, difficulty}: HighScoresChoice): void {
        const {colors, highScores} = world.resources.get(SwarmConfig).hud;
        const {columns} = titleScoreText(highScores, swarmProgressOf(world).highScores, mode, difficulty, highScores.tableSize), [ranks, ...rest] = columns, empty = rest.length === 0;
        showNode(world, nodes.onlineRows, HIDDEN);
        showTable(world, nodes.deviceTable, empty ? NO_COLUMNS : scoreColumns(colors, columns));
        this.showMessage(world, nodes, empty ? ranks : NO_LINES, NO_TEXT);
        this.showStatus(world, nodes, NO_TEXT);
    }

    private showOnline(world: World, nodes: Readonly<SwarmHighScoresMenu>, difficulty: string): void {
        const {rows, statusText, unsentScoreOrNone} = shownLeaderboardOf(world, soloLeaderboardOf(difficulty)), empty = rows.length === 0;
        const {unsentFormat} = world.resources.get(SwarmConfig).menu.highScores, {notSent} = leaderboardSettingsOf(world);
        const unsentText = unsentScoreOrNone === undefined ? NO_TEXT : formatHudText(unsentFormat, {notSent, score: unsentScoreOrNone});
        showNode(world, nodes.deviceTable, HIDDEN);
        showNode(world, nodes.onlineRows, !empty);
        this._onlineRows.show(world, nodes.onlineRows, rows);
        this.showMessage(world, nodes, empty ? [statusText] : NO_LINES, unsentText);
        this.showStatus(world, nodes, empty ? NO_TEXT : [statusText, unsentText].filter(text => text !== NO_TEXT).join(LIST_SEPARATOR));
    }

    private showMessage(world: World, nodes: Readonly<SwarmHighScoresMenu>, lines: readonly string[], unsentText: string): void {
        showNode(world, nodes.message, lines.length > 0);
        showOptionalLines(world, nodes.messageStatus, lines);
        showOptionalLines(world, nodes.messageUnsent, [unsentText]);
    }

    private showStatus(world: World, nodes: Readonly<SwarmHighScoresMenu>, text: string): void {
        writeUiText(world, nodes.status, text);
        showNode(world, nodes.status, text !== NO_TEXT);
        showNode(world, nodes.hint, text === NO_TEXT);
    }

    private markTab(world: World, tab: Entity, chosen: boolean, focused: Entity): void {
        const entities = world.entityManager, {accent, dim, text} = world.resources.get(SwarmConfig).hud.colors, edges = chosen ? UI_HAIRLINE_EDGES.all : UI_HAIRLINE_EDGES.none;
        const restingColor = chosen ? accent : dim;
        paintButtonLabel(world, tab, tab === focused ? text : restingColor);
        const paint = entities.getComponent<UiBoxPaint>(tab, UiBoxPaint);
        if (paint === undefined && entities.hasComponent(tab, UiButton)) entities.addComponent(tab, boxPaintOf({hairlineEdges: edges, hairlineColor: accent}));
        else if (paint !== undefined && paint.hairlineEdges !== edges) paint.hairlineEdges = edges;
    }
}
