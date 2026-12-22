import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core/world";
import {RootSystemGroup} from "../../core/rootSystemGroup";
import {Component} from "../../core";
import {LocalPosition} from "../../translation/localPosition";
import {LocalToWorld} from "../../translation/localToWorld";
import {TranslationSystemGroup} from "../../translation/translationSystemGroup";
import {LocalToWorldSystem} from "../../translation/localToWorldSystem";
import {WorldSpaceRenderBounds} from "../worldSpaceRenderBounds";
import {Sprite} from "./sprite";
import {SpriteImage} from "./spriteImage";
import {SpriteBoundsSystem} from "./spriteBoundsSystem";

class Tag extends Component {
}

function makeWorld() {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(TranslationSystemGroup);
    world.getOrCreateSystem(LocalToWorldSystem);
    world.getOrCreateSystem(SpriteBoundsSystem);
    const root = world.getOrCreateSystem(RootSystemGroup);
    return {world, root, em: world.entityManager};
}

function tick(root: { update(): void }, n = 8) {
    for (let i = 0; i < n; i++) root.update();
}

describe("sprite render bounds", () => {
    test("a stationary sprite gets its anchored world AABB, not a point", () => {
        const {root, em} = makeWorld();
        const e = em.createEntity("sprite");
        em.addComponent(e, new Sprite(SpriteImage.solid(3, 3, 0xFFFFFF)));
        em.addComponent(e, new LocalToWorld());
        em.addComponent(e, new LocalPosition(10, 20, 0));
        tick(root);

        const wb = em.getComponent<WorldSpaceRenderBounds>(e, WorldSpaceRenderBounds)!;
        expect(wb.xMin).toBe(10 - 1.5);
        expect(wb.xMax).toBe(10 + 1.5);
        expect(wb.yMin).toBe(20 - 1.5);
        expect(wb.yMax).toBe(20 + 1.5);
        expect(wb.zMin).toBe(0);
        expect(wb.zMax).toBe(1);
    });

    test("the bounds span the image's units, not its pixels", () => {
        const {root, em} = makeWorld();
        const e = em.createEntity("sprite");
        em.addComponent(e, new Sprite(SpriteImage.fromPixels(6, 4, new Uint8Array(96), 2)));
        em.addComponent(e, new LocalToWorld());
        em.addComponent(e, new LocalPosition(10, 20, 0));
        tick(root);

        const wb = em.getComponent<WorldSpaceRenderBounds>(e, WorldSpaceRenderBounds)!;
        expect([wb.xMin, wb.xMax, wb.yMin, wb.yMax]).toEqual([8.5, 11.5, 19, 21]);
    });

    test("moving translates the world AABB by exactly the delta", () => {
        const {root, em} = makeWorld();
        const e = em.createEntity("sprite");
        em.addComponent(e, new Sprite(SpriteImage.solid(3, 3, 0xFFFFFF)));
        em.addComponent(e, new LocalToWorld());
        em.addComponent(e, new LocalPosition(10, 20, 0));
        tick(root);

        const pos = em.getComponent<LocalPosition>(e, LocalPosition)!;
        pos.x = 14;
        pos.y = 18;
        tick(root);

        const wb = em.getComponent<WorldSpaceRenderBounds>(e, WorldSpaceRenderBounds)!;
        expect(wb.xMin).toBe(14 - 1.5);
        expect(wb.xMax).toBe(14 + 1.5);
        expect(wb.yMin).toBe(18 - 1.5);
        expect(wb.yMax).toBe(18 + 1.5);
    });

    test("an archetype change leaves the world AABB where it was", () => {
        const {root, em} = makeWorld();
        const e = em.createEntity("sprite");
        em.addComponent(e, new Sprite(SpriteImage.solid(3, 3, 0xFFFFFF)));
        em.addComponent(e, new LocalToWorld());
        em.addComponent(e, new LocalPosition(10, 20, 0));
        tick(root);

        em.addComponent(e, new Tag());
        tick(root);
        em.removeComponent(e, Tag);
        tick(root);

        const wb = em.getComponent<WorldSpaceRenderBounds>(e, WorldSpaceRenderBounds)!;
        expect(wb.xMin).toBe(10 - 1.5);
        expect(wb.xMax).toBe(10 + 1.5);
        expect(wb.yMin).toBe(20 - 1.5);
        expect(wb.yMax).toBe(20 + 1.5);
    });

    test("swapping the image while stationary updates the world AABB", () => {
        const {root, em} = makeWorld();
        const e = em.createEntity("sprite");
        em.addComponent(e, new Sprite(SpriteImage.solid(3, 3, 0xFFFFFF)));
        em.addComponent(e, new LocalToWorld());
        em.addComponent(e, new LocalPosition(10, 20, 0));
        tick(root);

        const sprite = em.getComponent<Sprite>(e, Sprite)!;
        sprite.image = SpriteImage.solid(5, 1, 0xFFFFFF);
        tick(root);

        const wb = em.getComponent<WorldSpaceRenderBounds>(e, WorldSpaceRenderBounds)!;
        expect(wb.xMin).toBe(10 - 2.5);
        expect(wb.xMax).toBe(10 + 2.5);
        expect(wb.yMin).toBe(20 - 0.5);
        expect(wb.yMax).toBe(20 + 0.5);
    });
});
