import {ComponentLookup} from "../core/componentLookup";
import type {Entity} from "../core/entity";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {AABB_STRIDE} from "../datatypes/aabb";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y} from "../math/mat4Layout";
import {HALF} from "../math/units";
import {Velocity} from "../motion/velocity";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {BodyMotionType} from "../physics/bodyMotionType";
import type {OwnerSnapshot} from "../physics/ownerSnapshot";
import {PhysicsBody} from "../physics/physicsBody";
import {PhysicsWorld} from "../physics/physicsWorld";
import {SHAPE_AABB} from "../physics/shapeRecords";
import {BOX_STRIDE} from "../physics/shapes/box";
import {Trigger} from "../physics/trigger";
import {LocalToWorld} from "../translation/localToWorld";
import {ColliderGround} from "./colliderGround";
import {PathColliders} from "./pathColliders";
import {PathGrid} from "./pathGrid";

const READ_ONLY = true;

export class ColliderPathSystem extends System {
    private readonly _grids = this.createEntityQuery([PathColliders, PathGrid, LocalToWorld]);
    private readonly _velocities = new ComponentLookup(this, Velocity);
    private readonly _triggers = new ComponentLookup(this, Trigger);
    private readonly _bodies = new ComponentLookup(this, PhysicsBody);
    private readonly _groundOf = new WeakMap<PathGrid, ColliderGround>();
    private readonly _standing: number[] = [];
    private readonly _places: number[] = [];
    private _placesRead = 0;
    private _haveMoved = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._grids);
    }

    onUpdate(): void {
        const physics = this.world.resources.getOrCreate(PhysicsWorld), snapshot = physics.latestSnapshot;
        if (physics.isCurrent()) this.gatherStanding(snapshot);
        this._grids.stream({write: {grid: PathGrid}, read: {area: PathColliders, localToWorld: LocalToWorld}}).consumeSpans(({start, end, stores, cols}) => {
            for (let index = start; index < end; index++) {
                const grid = stores.grid!.get(index) as PathGrid, matrix = index << MAT4_FLOATS_SHIFT;
                grid.startStep();
                if (physics.isCurrent()) this.refresh(grid, stores.area!.get(index) as PathColliders, cols.localToWorld![matrix + MAT4_TRANSLATION_X], cols.localToWorld![matrix + MAT4_TRANSLATION_Y], snapshot);
            }
        });
    }

    private refresh(grid: PathGrid, {widthUnits, heightUnits}: PathColliders, x: number, y: number, {parts}: OwnerSnapshot): void {
        const left = x - widthUnits * HALF, top = y - heightUnits * HALF;
        let ground = this._groundOf.get(grid);
        if (ground === undefined || ground.left !== left || ground.top !== top || ground.width !== widthUnits || ground.height !== heightUnits || ground.cellUnits !== grid.cellUnits) {
            this._groundOf.set(grid, ground = new ColliderGround(left, top, widthUnits, heightUnits, grid.cellUnits));
            ground.draw(parts, this._standing);
            grid.layOn(ground);
        } else if (this._haveMoved) {
            ground.draw(parts, this._standing);
            ground.tellChangesTo(grid);
        }
    }

    private gatherStanding({slots, parts}: OwnerSnapshot): void {
        this._standing.length = this._placesRead = 0;
        this._haveMoved = false;
        for (let slot = 0; slot < slots.slotEnd; slot++) {
            if (!slots.isLive(slot) || !this.stands(slots.entityOf[slot] as Entity)) continue;
            const end = slots.firstPart[slot] + slots.partCount[slot];
            for (let k = slots.firstPart[slot]; k < end; k++) {
                const part = parts.byOwner[k];
                this._standing.push(part);
                this.comparePlace(parts.kind[part]);
                for (let n = 0; n < AABB_STRIDE; n++) this.comparePlace(parts.bounds[part * AABB_STRIDE + n]);
                if (parts.kind[part] !== SHAPE_AABB) for (let n = 0; n < BOX_STRIDE; n++) this.comparePlace(parts.boxes[part * BOX_STRIDE + n]);
            }
        }
        if (this._places.length !== this._placesRead) this._haveMoved = true;
        this._places.length = this._placesRead;
    }

    private comparePlace(value: number): void {
        if (this._places[this._placesRead] !== value) this._haveMoved = true;
        this._places[this._placesRead++] = value;
    }

    private stands(entity: Entity): boolean {
        if (this._velocities.tryGetComponent(entity, READ_ONLY) !== undefined || this._triggers.tryGetComponent(entity, READ_ONLY) !== undefined) return false;
        const body = this._bodies.tryGetComponent(entity, READ_ONLY);
        return body === undefined || body.motionType === BodyMotionType.Static;
    }
}

export const COLLIDER_PATH_SYSTEMS: readonly SystemCtor<System>[] = [ColliderPathSystem];
