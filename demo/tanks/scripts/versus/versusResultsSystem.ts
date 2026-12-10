import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import type {PrefabAsset, SceneEntityRecord} from "@jsengine/engine/scene";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {TanksConfig} from "../../generated/config";
import {FIRST_BOT_STYLE} from "../components";
import type {FreeForAllHudConfig} from "../../generated/config";
import {arenaAt, versusArenaIndexAt} from "../campaign";
import {isVersus} from "../session";
import {runRequestsOf} from "../flow/runTransitions";
import {leaveCoop, requestTeamRetry} from "../ui/coop/coopSession";
import {TanksMenuAction, TanksMenuHeading, TanksMenuHighlight, TanksMenuHint, TanksMenuNote} from "../ui/menu/menuComponents";
import {orderMenuChildren} from "../ui/menu/menuButtons";
import {MenuNavigator} from "../ui/menu/menuNavigator";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../ui/menu/spawnedMenus";
import {ControlHintValues} from "../hud/controlHints";
import {HudTextMemo, TextMemo} from "../hud/uiTexts";
import {VersusMatch, VersusPhase, VersusRankRow, VersusStanding} from "./versusComponents";
import {accuracyTextOf, longNameOf, participantTintOf, shortNameOf, StandingRecords} from "./versusRanking";
import type {Participant} from "./versusRanking";

const RESULTS_PREFAB_FIELD = "TanksConfig.freeForAll.resultsPrefab";
const MATCH_OVER_PREFAB_FIELD = "TanksConfig.freeForAll.matchOverPrefab";
const HEADER_RANK = 0;
const FIRST_RANK = 1;
const NEXT_ROUND = 1;
const ROUND_NUMBER_OFFSET = 1;
const NAME_COLUMNS = 10;
const WINS_COLUMNS = 4;
const KILLS_COLUMNS = 6;
const DEATHS_COLUMNS = 7;
const ACCURACY_COLUMNS = 5;
const KEY_PRIME = 31;
const KEY_MODULUS = 2147483647;
const NO_TEXT = "";
const PLAYER_PARTICIPANT = false;
const SHOWN = true;
const RANK_ROW_COMPONENT = "VersusRankRow";
const RANK_ROWS = {read: {row: VersusRankRow}, write: {label: UiText}};

function mixedKey(key: number, value: number): number {
    return (key * KEY_PRIME + value) % KEY_MODULUS;
}

function rankOfRecord(record: Readonly<SceneEntityRecord>): number | undefined {
    const rank = record.components[RANK_ROW_COMPONENT]?.rank;
    return typeof rank === "number" ? rank : undefined;
}

export class VersusResultsSystem extends System {
    private _matches = this.createEntityQuery([VersusMatch]);
    private _standings = this.createEntityQuery([VersusStanding]);
    private _rows = this.createEntityQuery([VersusRankRow, UiText]);
    private readonly _menu = new MenuNavigator();
    private readonly _records = new StandingRecords();
    private readonly _hints = new ControlHintValues();
    private readonly _hintText = new HudTextMemo();
    private readonly _rowTexts = new TextMemo();
    private readonly _noteText = new TextMemo();
    private _ranked: VersusStanding[] = [];
    private readonly _rowStrings: string[] = [];
    private _actions!: ProjectInputActions;
    private _config!: TanksConfig;
    private _shownPhase: VersusPhase | undefined;
    private _childOrderPending = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const match = isVersus(this.world) ? this._matches.tryGetSingleton({match: VersusMatch})?.match : undefined;
        const phase = match !== undefined && (match.phase === VersusPhase.Results || match.phase === VersusPhase.MatchOver) ? match.phase as VersusPhase : undefined;
        if (match === undefined || phase === undefined) {
            this.close();
            return;
        }
        this._config = this.world.resources.get(TanksConfig);
        this._records.gather(this._standings);
        if (phase !== this._shownPhase) this.open(phase);
        if (this._childOrderPending && orderMenuChildren(this.world, this._menu.spawnedEntities)) this._childOrderPending = false;
        this.refreshTexts(match, phase);
        if (phase === VersusPhase.MatchOver) this.followMenu();
    }

    private open(phase: VersusPhase): void {
        this.close();
        const freeForAll = this._config.freeForAll, matchOver = phase === VersusPhase.MatchOver, prefab = matchOver ? freeForAll.matchOverPrefab : freeForAll.resultsPrefab;
        const spawned = spawnMenuPrefab(this.world, prefab, matchOver ? MATCH_OVER_PREFAB_FIELD : RESULTS_PREFAB_FIELD);
        if (prefab !== undefined) this.showFilledRows(prefab, spawned.entities);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.Retry);
        this._rowTexts.forget();
        this._noteText.forget();
        this._shownPhase = phase;
        this._childOrderPending = true;
    }

    private showFilledRows(prefab: PrefabAsset, entities: readonly Entity[]): void {
        const buffer = commandBufferOf(this.world), filled = this._records.count;
        prefab.document.entities.forEach((record, index) => {
            const rank = rankOfRecord(record);
            if (rank !== undefined && rank !== HEADER_RANK && rank <= filled) buffer.setEnabledState(entities[index], SHOWN);
        });
    }

    private close(): void {
        if (this._shownPhase === undefined) return;
        destroyMenuEntities(this.world, this._menu.spawnedEntities);
        this._menu.unbind();
        this._shownPhase = undefined;
    }

    private followMenu(): void {
        const input = this.world.resources.get(Input);
        if (input.actionPressed(this._actions.menuBack)) {
            if (this._menu.focusedAction(this.world) === TanksMenuAction.QuitToTitle) this.activate(TanksMenuAction.QuitToTitle);
            else this._menu.focus(this.world, TanksMenuAction.QuitToTitle);
            return;
        }
        const action = this._menu.chosenAction(this.world, input, this._actions);
        if (action !== undefined) this.activate(action);
    }

    private activate(action: TanksMenuAction): void {
        if (action === TanksMenuAction.Retry) {
            requestTeamRetry(this.world);
            return;
        }
        if (action !== TanksMenuAction.QuitToTitle) return;
        leaveCoop(this.world);
        runRequestsOf(this.world).returnToTitle = true;
    }

    private refreshTexts(match: Readonly<VersusMatch>, phase: VersusPhase): void {
        const config = this._config, hud = config.freeForAll.hud, entities = this._menu.spawnedEntities;
        if (phase === VersusPhase.Results) {
            const winner = this.participantOf(match.roundWinner);
            showMenuText(this.world, entities, TanksMenuHeading, formatHudText(hud.roundWinFormat, {winner: longNameOf(hud, winner), round: match.round + ROUND_NUMBER_OFFSET}), participantTintOf(config, winner));
        } else {
            const winner = this.participantOf(match.matchWinner);
            showMenuText(this.world, entities, TanksMenuHeading, hud.matchOverHeading, hud.headingRgb);
            showMenuText(this.world, entities, TanksMenuHighlight, formatHudText(hud.matchWinFormat, {winner: longNameOf(hud, winner)}), participantTintOf(config, winner));
            showMenuText(this.world, entities, TanksMenuHint, this._hintText.formatted(config.hud.resultsHintFormat, this._hints.of(this.world)), config.hud.dimTextRgb);
        }
        showMenuText(this.world, entities, TanksMenuNote, this.noteText(match, phase), config.hud.dimTextRgb);
        this.showRanking(hud);
    }

    private participantOf(slot: number): Participant {
        return this._records.ofSlot(slot) ?? {slot, bot: PLAYER_PARTICIPANT, botStyle: FIRST_BOT_STYLE};
    }

    private noteText(match: Readonly<VersusMatch>, phase: VersusPhase): string {
        const freeForAll = this._config.freeForAll, results = phase === VersusPhase.Results;
        const key = results ? match.round : match.rematchReady, secondKey = results ? phase : match.rematchVoters + phase * KEY_PRIME;
        if (!this._noteText.isStale(key, secondKey)) return this._noteText.text;
        if (!results) return this._noteText.remember(key, formatHudText(freeForAll.hud.rematchFormat, {ready: match.rematchReady, voters: match.rematchVoters}), secondKey);
        const nextRound = match.round + NEXT_ROUND, arena = arenaAt(this._config, versusArenaIndexAt(this._config, nextRound));
        return this._noteText.remember(key, formatHudText(freeForAll.hud.nextRoundFormat, {round: nextRound + ROUND_NUMBER_OFFSET, rounds: freeForAll.rounds, arena: arena.name}), secondKey);
    }

    private showRanking(hud: FreeForAllHudConfig): void {
        const key = this.rankingKey();
        if (this._rowTexts.isStale(key, this._records.count)) {
            this._ranked = this._records.ranked();
            this._rowStrings.length = 0;
            for (let i = 0; i < this._ranked.length; i++) this._rowStrings.push(this.rowText(hud, i + FIRST_RANK, this._ranked[i]));
            this._rowTexts.remember(key, NO_TEXT, this._records.count);
        }
        this._rows.stream(RANK_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, row, label}) => this.showRow(hud, entity, row.rank, label));
    }

    private rankingKey(): number {
        let key = this._records.count;
        for (let i = 0; i < this._records.count; i++) {
            const standing = this._records.at(i);
            key = mixedKey(mixedKey(mixedKey(mixedKey(key, standing.slot), standing.wins), standing.kills), standing.deaths);
            key = mixedKey(mixedKey(mixedKey(key, standing.shots), standing.hits), standing.botStyle);
        }
        return key;
    }

    private showRow(hud: FreeForAllHudConfig, entity: Entity, rank: number, label: UiText): typeof Unchanged | undefined {
        const standing = rank === HEADER_RANK ? undefined : this._ranked[rank - FIRST_RANK];
        const shown = rank === HEADER_RANK || standing !== undefined;
        if (this.world.entityManager.isEnabled(entity) !== shown) commandBufferOf(this.world).setEnabledState(entity, shown);
        if (!shown) return Unchanged;
        const text = rank === HEADER_RANK ? hud.rankHeader : this._rowStrings[rank - FIRST_RANK] ?? NO_TEXT;
        const foreground = TextColor.packedRgb(standing === undefined ? this._config.hud.dimTextRgb : participantTintOf(this._config, standing));
        if (label.text === text && label.foreground === foreground) return Unchanged;
        label.text = text;
        label.foreground = foreground;
        return undefined;
    }

    private rowText(hud: FreeForAllHudConfig, rank: number, standing: Readonly<VersusStanding>): string {
        return formatHudText(hud.rankRowFormat, {
            rank,
            name: shortNameOf(hud, standing).padEnd(NAME_COLUMNS),
            wins: String(standing.wins).padStart(WINS_COLUMNS),
            kills: String(standing.kills).padStart(KILLS_COLUMNS),
            deaths: String(standing.deaths).padStart(DEATHS_COLUMNS),
            accuracy: accuracyTextOf(hud, standing.shots, standing.hits).padStart(ACCURACY_COLUMNS),
        });
    }
}
