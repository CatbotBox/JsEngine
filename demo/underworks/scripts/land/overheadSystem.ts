import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {LandLook} from "../../generated/resources";
import {Digger, SeenThrough} from "../diggers/diggerComponents";
import {Overhead} from "./landComponents";

const SHOWN = 1;
const DIGGER_ROWS = {read: {owner: GhostOwner, position: LocalPosition}};
const HIDDEN = 0;
const BODY_UNITS = 1.5;
const SOLES_UNITS = 1.75;
const TOUCHING_X_UNITS = 3.25;
const TOUCHING_Y_UNITS = 4;
const WITH_ENTITIES = {includeEntity: true} as const;
const SEEN_THROUGH_ROWS = {read: {parent: Parent}, write: {sprite: Sprite}};
const OVERHEAD_ROWS = {read: {overhead: Overhead}, write: {sprite: Sprite}};

export class OverheadSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GhostOwner, LocalPosition]);
    private readonly _overheads = this.createEntityQuery([Overhead, Sprite]);
    private readonly _seenThrough = this.createEntityQuery([SeenThrough, Sprite, Parent]);
    private readonly _diggerEntities: Entity[] = [];
    private readonly _covered = new Set<Entity>();
    private readonly _diggerXs: number[] = [];
    private readonly _diggerYs: number[] = [];
    private readonly _waiting: number[] = [];
    private _ownX = Number.NaN;
    private _ownY = Number.NaN;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(LandLook);
        this.requireAnyForUpdate(this._overheads);
    }

    public onUpdate(): void {
        const {fadeMs, seenUnits, seenThroughOpacity} = this.world.resources.get(LandLook), step = this.world.loopTiming.tickDeltaMs / fadeMs;
        this.findDiggers();
        this._overheads.stream(OVERHEAD_ROWS).consume(({overhead, sprite}) => {
            const wanted = this.isOver(overhead, seenUnits) ? overhead.fadedOpacity : SHOWN;
            if (sprite.opacity === wanted) return Unchanged;
            sprite.opacity = sprite.opacity < wanted ? Math.min(wanted, sprite.opacity + step) : Math.max(wanted, sprite.opacity - step);
            return undefined;
        });
        this.coverTouching();
        this.showCovered(seenThroughOpacity);
    }

    private coverTouching(): void {
        const entities = this._diggerEntities, xs = this._diggerXs, ys = this._diggerYs, covered = this._covered, waiting = this._waiting;
        waiting.length = 0;
        entities.forEach((entity, index) => {
            if (covered.has(entity)) waiting.push(index);
        });
        for (let from = waiting.pop(); from !== undefined; from = waiting.pop()) for (let index = 0; index < entities.length; index++) {
            if (Math.abs(xs[index] - xs[from]) >= TOUCHING_X_UNITS || Math.abs(ys[index] - ys[from]) >= TOUCHING_Y_UNITS || covered.has(entities[index])) continue;
            covered.add(entities[index]);
            waiting.push(index);
        }
    }

    private showCovered(opacity: number): void {
        this._seenThrough.stream(SEEN_THROUGH_ROWS).consume(({parent, sprite}) => {
            const isCovered = this._covered.has(parent.entity), image = isCovered ? this.entityManager.getComponent<Sprite>(parent.entity, Sprite)?.image : sprite.image, wanted = isCovered ? opacity : HIDDEN;
            if (sprite.opacity === wanted && sprite.image === image) return Unchanged;
            sprite.opacity = wanted;
            sprite.image = image;
            return undefined;
        });
    }

    private findDiggers(): void {
        const localOwner = localGhostOwnerOf(this.world), xs = this._diggerXs, ys = this._diggerYs;
        xs.length = ys.length = this._diggerEntities.length = 0;
        this._covered.clear();
        this._diggers.stream(DIGGER_ROWS, WITH_ENTITIES).consume(({entity, owner, position: {x, y}}) => {
            this._diggerEntities.push(entity);
            xs.push(x);
            ys.push(y);
            if (owner.connectionId !== localOwner) return;
            this._ownX = x;
            this._ownY = y;
        });
    }

    private isOver({centreX, centreY, footY, halfWidthUnits, halfHeightUnits, forAnyone}: Readonly<Overhead>, seenUnits: number): boolean {
        const fromOwnX = Math.abs(this._ownX - centreX), fromOwnY = Math.abs(this._ownY - centreY), ys = this._diggerYs;
        if (fromOwnX > halfWidthUnits + seenUnits || fromOwnY > halfHeightUnits + seenUnits) return false;
        let isOverAnyone = false;
        this._diggerXs.forEach((x, index) => {
            if (ys[index] + SOLES_UNITS >= footY) return;
            if (Math.abs(x - centreX) >= halfWidthUnits + BODY_UNITS || Math.abs(ys[index] - centreY) >= halfHeightUnits + BODY_UNITS) return;
            this._covered.add(this._diggerEntities[index]);
            isOverAnyone = true;
        });
        return this._ownY + SOLES_UNITS < footY && fromOwnX < halfWidthUnits && fromOwnY < halfHeightUnits || forAnyone && isOverAnyone;
    }
}
