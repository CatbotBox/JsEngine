import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y} from "../math/mat4Layout";
import {BodyMembershipSystem} from "../physics/bodyMembershipSystem";
import {BroadphaseSystem} from "../physics/broadphaseSystem";
import {ColliderGatherSystem} from "../physics/colliderGatherSystem";
import {ColliderOwners} from "../physics/colliderOwners";
import {PhysicsSystemGroup} from "../physics/physicsSystemGroup";
import {PhysicsWorld} from "../physics/physicsWorld";
import {installShapeExtension} from "../physics/shapeExtensions";
import type {ShapeExtension} from "../physics/shapeExtensions";
import {LocalToWorld} from "../translation/localToWorld";
import {tileCastDistance, writeTileCastContact} from "./tileCasts";
import {TileCollider} from "./tileCollider";
import {collideTilesInto, tilesOverlap} from "./tileContacts";
import {TileMap} from "./tileMap";
import {SHAPE_TILES, TileSolids} from "./tileSolids";

const WEIGHTLESS = 0;
const TILES_SHAPE_EXTENSION: ShapeExtension = {
    overlaps: tilesOverlap,
    castDistance: tileCastDistance,
    writeCastContact: writeTileCastContact,
    collideInto: collideTilesInto,
    weight: () => WEIGHTLESS,
    addInertia: () => undefined,
};

export class TileColliderGatherSystem extends System {
    private readonly _maps = this.createEntityQuery([TileCollider, TileMap, LocalToWorld]);
    private readonly _solidsOf = new WeakMap<TileMap, TileSolids>();

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BodyMembershipSystem, ColliderGatherSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [BroadphaseSystem];
    }

    protected override onCreate(): void {
        installShapeExtension(SHAPE_TILES, TILES_SHAPE_EXTENSION);
        this.requireAnyForUpdate(this._maps);
        this.world.getOrCreateSystem(PhysicsSystemGroup).addColliderType(TileCollider);
        this.world.getOrCreateSystem(BodyMembershipSystem).addColliderType(TileCollider);
        this.world.ensureSystemExists(BroadphaseSystem);
    }

    onUpdate(): void {
        const gather = this.world.resources.getOrCreate(PhysicsWorld).latestSnapshot, owners = this.world.resources.getOrCreate(ColliderOwners), {parts} = gather;
        this._maps.stream({read: {map: TileMap, localToWorld: LocalToWorld}}).consumeSpans(({start, end, stores, cols, entities}) => {
            for (let index = start; index < end; index++) {
                const map = stores.map!.get(index) as TileMap, matrix = index << MAT4_FLOATS_SHIFT;
                if (map.tileSet === undefined || map.extent.columns === 0) continue;
                let solids = this._solidsOf.get(map);
                if (solids === undefined) this._solidsOf.set(map, solids = new TileSolids());
                solids.read(map, cols.localToWorld![matrix + MAT4_TRANSLATION_X], cols.localToWorld![matrix + MAT4_TRANSLATION_Y]);
                const part = gather.addPart(owners.ownerOf(entities[index]));
                solids.placeWhole(parts, part);
                gather.includePart(part);
            }
        });
    }
}

export const TILE_COLLIDER_SYSTEMS: readonly SystemCtor<System>[] = [TileColliderGatherSystem];
