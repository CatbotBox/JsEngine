import {SpriteAnimator} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {itemKindsOf, NO_KIND_INDEX, ShownWornItems} from "@jsengine/engine/items";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {JobLook} from "../../generated/resources";
import {SeenThrough} from "../diggers/diggerComponents";
import {DiggerPoseSystem} from "../diggers/diggerPoseSystem";
import {OverheadSystem} from "../land/overheadSystem";
import {GearLook, GearPlace} from "./gearLookComponents";

const GEAR_ROWS = {read: {parent: Parent, gear: GearLook}, write: {animator: SpriteAnimator, sprite: Sprite, position: LocalPosition}};
const COVER_ROWS = {read: {cover: SeenThrough, parent: Parent, sprite: Sprite}};
const BEFORE_BODY: Readonly<Record<GearPlace, number>> = {[GearPlace.Shoes]: -0.1, [GearPlace.Clothes]: -0.12};
const BEFORE_COVER: Readonly<Record<GearPlace, number>> = {[GearPlace.Shoes]: -0.75, [GearPlace.Clothes]: -0.77};
const HIDDEN = 0;
const SHOWN = 1;

export class GearLookSystem extends System {
    private readonly _gear = this.createEntityQuery([GearLook, Parent, SpriteAnimator, Sprite, LocalPosition]);
    private readonly _covers = this.createEntityQuery([SeenThrough, Parent, Sprite]);
    private readonly _coverOpacity = new Map<Entity, number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [DiggerPoseSystem, OverheadSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._gear);
    }

    public onUpdate(): void {
        const {gear: looks} = this.world.resources.get(JobLook), {kinds} = itemKindsOf(this.world), entities = this.entityManager;
        this._coverOpacity.clear();
        this._covers.stream(COVER_ROWS).consume(({parent, sprite}) => {
            if (sprite.opacity > HIDDEN) this._coverOpacity.set(parent.entity, sprite.opacity);
        });
        this._gear.stream(GEAR_ROWS).consume(({parent: {entity}, gear, animator, sprite, position}) => {
            const shown = entities.getComponent<ShownWornItems>(entity, ShownWornItems), figure = entities.getComponent<SpriteAnimator>(entity, SpriteAnimator), index = gear.place === GearPlace.Clothes ? shown?.place1 : shown?.place2;
            const animation = looks.find(({item}) => item === kinds[index ?? NO_KIND_INDEX]?.id)?.animation, cover = this._coverOpacity.get(entity), opacity = animation === undefined ? HIDDEN : cover ?? SHOWN, depth = (cover === undefined ? BEFORE_BODY : BEFORE_COVER)[gear.place];
            if (sprite.opacity === opacity && Math.fround(depth) === position.z && (animation === undefined || animator.animation === animation && animator.clip === figure?.clip)) return Unchanged;
            sprite.opacity = opacity;
            position.z = depth;
            if (animation === undefined || figure === undefined) return undefined;
            if (animator.animation === animation && animator.clip === figure.clip) return undefined;
            animator.animation = animation;
            animator.play(figure.clip);
            return undefined;
        });
    }
}
