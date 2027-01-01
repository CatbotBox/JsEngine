import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {fittedTeamName, MOST_SHOWN_ROWS} from "@jsengine/engine/leaderboards";
import type {ShownLeaderboardRow} from "@jsengine/engine/leaderboards";
import {TextColor} from "@jsengine/engine/rendering";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiBox, UiSize, uiTextMetricsOf, writeUiText} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/resources";
import {HighScoreMode} from "../../progress/highScores";
import {SWARM_CONFIG_FILE} from "../../session";
import {showNode} from "../hud/hudLabels";
import {SwarmOnlineScoreRow} from "./highScoresComponents";

const ROW_PREFAB_FIELD = "SwarmConfig.menu.highScores.onlineRowPrefab";
const NO_ROWS: readonly Entity[] = [];

export interface OnlineScoreList {
    readonly rows: readonly ShownLeaderboardRow[];
    readonly mode: HighScoreMode;
    readonly nameColumns: number;
}

export class OnlineScoreRows {
    private _list: Entity = NULL_ENTITY;
    private _rows: readonly Entity[] = NO_ROWS;

    public show(world: World, list: Entity, shown: OnlineScoreList): void {
        if (list !== this._list) this.addTo(world, list);
        this._rows.forEach((row, index) => this.fill(world, row, shown, shown.rows[index]));
    }

    private addTo(world: World, list: Entity): void {
        const prefab = requirePrefab(world.resources.get(SwarmConfig).menu.highScores.onlineRowPrefab, ROW_PREFAB_FIELD, SWARM_CONFIG_FILE);
        this._list = list;
        this._rows = Array.from({length: MOST_SHOWN_ROWS}, () => {
            const {root} = world.resources.get(PrefabSpawner).spawn(world.entityManager, prefab);
            world.entityManager.addComponent(root, new Parent(list));
            return root;
        });
    }

    private fill(world: World, row: Entity, {mode, nameColumns}: OnlineScoreList, shownOrNone: ShownLeaderboardRow | undefined): void {
        const nodes = world.entityManager.getComponent<SwarmOnlineScoreRow>(row, SwarmOnlineScoreRow);
        showNode(world, row, shownOrNone !== undefined);
        if (nodes === undefined || shownOrNone === undefined) return;
        const {place, name, score, details, isOwn, followsGap} = shownOrNone, {hud: {colors}, menu: {highScores}} = world.resources.get(SwarmConfig);
        const bar = world.entityManager.getComponent<UiBox>(nodes.bar, UiBox), fill = isOwn ? highScores.ownRowFill : TextColor.DEFAULT;
        if (bar !== undefined && bar.background !== fill) bar.background = fill;
        showNode(world, nodes.gap, followsGap);
        writeUiText(world, nodes.place, formatHudText(highScores.placeFormat, {place}), isOwn ? colors.accent : colors.dim);
        const nameSize = world.entityManager.getComponent<UiSize>(nodes.name, UiSize);
        if (nameSize !== undefined && nameSize.width !== nameColumns) nameSize.width = nameColumns;
        writeUiText(world, nodes.name, mode === HighScoreMode.Coop ? fittedTeamName(name, nameColumns, uiTextMetricsOf(world)) : name, isOwn ? colors.accent : colors.text);
        writeUiText(world, nodes.score, String(score), colors.gold);
        writeUiText(world, nodes.wave, formatHudText(highScores.waveFormat, {wave: details.wave}), isOwn ? colors.accent : colors.text);
    }
}
