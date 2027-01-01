import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {particlesOf} from "@jsengine/engine/particles";
import type {Int} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {NO_AUGMENT_CHOICE, Ship} from "../player/shipComponents";
import {SwarmAugment} from "./augmentComponents";
import {UNSEEN_COUNT} from "../componentConventions";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import {isConnectedClient} from "../session";
import {ScoreboardMirrorSystem} from "../flow/scoreboardMirrorSystem";
import {ShipCommandSystem} from "../player/shipCommandSystem";
import {augmentsOwned, isOffered, sameChoices, samePicks} from "./augmentPicks";

const NOT_PICKED = 0;
const AT_THE_SHIP = 0;
const BOARD_READ_ROWS = {read: {board: SwarmAugment}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class AugmentBoardMirrorSystem extends System {
    private _boards = this.createEntityQuery([SwarmAugment]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private readonly _picks: Int[] = [];
    private readonly _choices: Int[] = [];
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
        const particles = particlesOf(this.world), burst = this.world.resources.get(SwarmConfig).effects.augmentPicked;
        this._ships.stream({}, WITH_ENTITIES).consume(({entity}) => particles.burst(burst, AT_THE_SHIP, AT_THE_SHIP, AT_THE_SHIP, {follow: entity}));
    }
}
