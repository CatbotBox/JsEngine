import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core/world";
import {Component} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {LocalPosition} from "../../translation/localPosition";
import {LocalToWorld} from "../../translation/localToWorld";
import {LocalToWorldSystem} from "../../translation/localToWorldSystem";
import {Color} from "../color";
import {WorldSpaceRenderBounds} from "../worldSpaceRenderBounds";
import {Sprite} from "./sprite";
import {SpriteImage} from "./spriteImage";
import {SpriteBoundsSystem} from "./spriteBoundsSystem";

const SETTLE_TICKS = 4;
const WHITE = Color.hex("#ffffff");

class Tag extends Component {
}

const CHANGES: readonly (readonly [string, SpriteImage, (em: EntityManager, sprite: Entity) => void, readonly number[]])[] = [
    ["a stationary sprite gets its anchored box, not a point", SpriteImage.solid(3, 3, WHITE), () => undefined, [8.5, 11.5, 18.5, 21.5]],
    ["the box spans the image's units, not its pixels", SpriteImage.fromPixels(6, 4, new Uint8Array(96), 2), () => undefined, [8.5, 11.5, 19, 21]],
    ["moving translates it by exactly the delta", SpriteImage.solid(3, 3, WHITE), (em, sprite) => {
        const position = em.getComponent<LocalPosition>(sprite, LocalPosition)!;
        position.x = 14;
        position.y = 18;
    }, [12.5, 15.5, 16.5, 19.5]],
    ["an archetype change leaves it where it was", SpriteImage.solid(3, 3, WHITE), (em, sprite) => em.addComponent(sprite, new Tag()), [8.5, 11.5, 18.5, 21.5]],
    ["swapping the image while stationary updates it", SpriteImage.solid(3, 3, WHITE), (em, sprite) => {
        em.getComponent<Sprite>(sprite, Sprite)!.image = SpriteImage.solid(5, 1, WHITE);
    }, [7.5, 12.5, 19.5, 20.5]],
];

describe("sprite render bounds", () => {
    for (const [name, image, change, expected] of CHANGES) {
        test(name, () => {
            const world = new World({platform: new MemoryPlatform()}), em = world.entityManager;
            world.getOrCreateSystem(LocalToWorldSystem);
            world.getOrCreateSystem(SpriteBoundsSystem);
            const sprite = em.createEntity("sprite", [new Sprite(image), new LocalToWorld(), new LocalPosition(10, 20, 0)]);
            for (let tick = 0; tick < SETTLE_TICKS; tick++) world.step();
            change(em, sprite);
            for (let tick = 0; tick < SETTLE_TICKS; tick++) world.step();
            const bounds = em.getComponent<WorldSpaceRenderBounds>(sprite, WorldSpaceRenderBounds)!;
            expect([bounds.xMin, bounds.xMax, bounds.yMin, bounds.yMax]).toEqual([...expected]);
            expect([bounds.zMin, bounds.zMax]).toEqual([0, 1]);
        });
    }
});
