import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import type {Int} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {NO_AUGMENT_CHOICE, Ship} from "../player/shipComponents";
import {SwarmAugment} from "./augmentComponents";
import {UNSEEN_COUNT} from "../componentConventions";
import {SwarmConfig, SwarmState} from "../../generated/config";
import {isConnectedClient} from "../session";
import {ScoreboardMirrorSystem} from "../flow/scoreboardMirrorSystem";
import {ShipCommandSystem} from "../player/shipCommandSystem";
import {augmentsOwned, isOffered, sameChoices, samePicks} from "./augmentPicks";
import {presentPickBursts} from "./pickBursts";
import type {ShipSpot} from "./pickBursts";

const NOT_PICKED = 0;
const SHIP_ROWS = {read: {ship: Ship, position: LocalPosition}};
const BOARD_READ_ROWS = {read: {board: SwarmAugment}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class AugmentBoardMirrorSystem extends System {
    private _boards = this.createEntityQuery([SwarmAugment]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private readonly _picks: Int[] = [];
    private readonly _choices: Int[] = [];
    private readonly _spots: ShipSpot[] = [];
    private _shownOwned = UNSEEN_COUNT;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ScoreboardMirrorSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [ShipCommandSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._boards);
    }

    onUpdate(): void {
        if (!isConnectedClient(this.world)) return;
        const state = this.world.resources.get(SwarmState);
        const picks = this._picks, choices = this._choices;
        picks.length = 0;
        choices.length = 0;
        this._boards.stream(BOARD_READ_ROWS).consume(({board}) => {
            while (picks.length <= board.augment) picks.push(NOT_PICKED);
            picks[board.augment] = board.picks;
            if (board.offeredAs === NO_AUGMENT_CHOICE) return;
            while (choices.length <= board.offeredAs) choices.push(NO_AUGMENT_CHOICE);
            choices[board.offeredAs] = board.augment;
        });
        if (!samePicks(state.augmentPicks, picks)) state.augmentPicks = [...picks];
        if (!sameChoices(state.augmentChoices, choices)) state.augmentChoices = choices.filter(isOffered);
        const owned = augmentsOwned(picks);
        if (this._shownOwned !== UNSEEN_COUNT && owned > this._shownOwned) this.presentPick();
        this._shownOwned = owned;
    }

    private presentPick(): void {
        this._spots.length = 0;
        this._ships.stream(SHIP_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            this._spots.push({entity, x: position.x, y: position.y});
        });
        presentPickBursts(this.world, this._spots);
    }
}
