import {BeforeTranslationSystemGroup, Component, Resource, System} from "@jsengine/engine/core";
import {HALF, seededRandomOf} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {PlayerMovement, PlayerMovementSystem} from "./playerMovement";

const REACH_UNITS = 4;
const FIELD_WIDTH_UNITS = 60;
const FIELD_HEIGHT_UNITS = 36;
const RANDOM_SEED = 1;

export class Coin extends Component {
    public value = 1;
}

export class Score extends Resource {
    public points = 0;
}

export class CoinCollectingSystem extends System {
    private readonly _players = this.createEntityQuery([PlayerMovement, LocalPosition]);
    private readonly _coins = this.createEntityQuery([Coin, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [PlayerMovementSystem];
    }

    onUpdate(): void {
        const player = this._players.tryGetSingleton({position: LocalPosition})?.position;
        if (player === undefined) return;
        const score = this.world.resources.getOrCreate(Score);
        const random = seededRandomOf(this.world, RANDOM_SEED);
        this._coins.stream({read: {coin: Coin}, write: {position: LocalPosition}}).forEach(({coin, position}) => {
            if (Math.hypot(position.x - player.x, position.y - player.y) > REACH_UNITS) return;
            score.points += coin.value;
            position.x = (random.next() - HALF) * FIELD_WIDTH_UNITS;
            position.y = (random.next() - HALF) * FIELD_HEIGHT_UNITS;
        });
    }
}
