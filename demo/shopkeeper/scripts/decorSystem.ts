import {INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {ShopDecorPiece} from "./components";
import {chosenDecorOf} from "./shopDecor";
import {ShopSystem} from "./shopSystem";
import {ShopConfig} from "../generated/resources";

const PIECES = {write: {piece: ShopDecorPiece, sprite: Sprite}};
const SHOWN = 1;
const HIDDEN = 0;

export class ShopDecorSystem extends ShopSystem {
    private readonly _pieces = this.createEntityQuery([ShopDecorPiece, Sprite]);

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireAnyForUpdate(this._pieces);
    }

    onUpdate(): void {
        const slots = this.world.resources.get(ShopConfig).decorSlots;
        this._pieces.stream(PIECES, INCLUDING_DISABLED).consume(({piece, sprite}) => {
            const slot = slots.find(({name}) => name === piece.slot);
            if (slot === undefined) return Unchanged;
            const option = chosenDecorOf(this.world, slot);
            if (piece.shownOption === option.name) return Unchanged;
            piece.shownOption = option.name;
            sprite.opacity = option.shown ? SHOWN : HIDDEN;
            sprite.image = option.image;
            return undefined;
        });
    }
}
