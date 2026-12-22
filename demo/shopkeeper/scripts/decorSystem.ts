import {INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";
import {ShopDecorPiece} from "./components";
import {chosenDecorOf} from "./shopDecor";
import {ShopSystem} from "./shopSystem";
import {ShopConfig} from "../generated/config";
import type {DecorOption} from "../generated/config";

const PIECES = {write: {piece: ShopDecorPiece, sprite: Sprite}};
const SHOWN = 1;
const HIDDEN = 0;

export class ShopDecorSystem extends ShopSystem {
    private readonly _pieces = this.createEntityQuery([ShopDecorPiece, Sprite]);
    private readonly _images = new Map<DecorOption, SpriteImage>();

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
            sprite.image = this.imageOf(option, sprite.image);
            return undefined;
        });
    }

    private imageOf(option: DecorOption, image: SpriteImage | undefined): SpriteImage | undefined {
        const known = this._images.get(option), pattern = image?.pattern;
        if (known !== undefined || pattern === undefined) return known ?? image;
        const recolored = SpriteImage.fromPatternSource({
            rows: pattern.rows, palette: pattern.palette.map(({char, rgb}) => ({char, rgb: option.palette.find(color => color.char === char)?.rgb ?? rgb})),
        });
        this._images.set(option, recolored);
        return recolored;
    }
}
