import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {AABB_MAX_X, AABB_MAX_Y, AABB_MAX_Z, AABB_MIN_X, AABB_MIN_Y, AABB_MIN_Z} from "@jsengine/engine/datatypes";
import {HALF, Vec, Vec3} from "@jsengine/engine/math";
import {Camera, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize, WorldSpaceRenderBounds, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {FieldOfView, RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalToWorld} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiRect, UiTreeIndex} from "@jsengine/engine/ui";

export interface ScreenUnits {
    readonly x: number;
    readonly y: number;
}

export class Outline {
    public left = 0;
    public top = 0;
    public right = 0;
    public bottom = 0;

    public set(left: number, top: number, right: number, bottom: number): boolean {
        this.left = Math.max(0, left);
        this.top = Math.max(0, top);
        this.right = Math.min(1, right);
        this.bottom = Math.min(1, bottom);
        return this.right > this.left && this.bottom > this.top;
    }
}

const MIDDLE = 0.5;
const NEAREST = 0.1;
const CORNERS = 8;
const FAR_X = 1;
const FAR_Y = 2;
const FAR_Z = 4;

function setCorner(corner: Vec3, x: number, y: number, z: number): void {
    Vec.setX(corner, x);
    Vec.setY(corner, y);
    Vec.setZ(corner, z);
}

function reach(least: number, most: number, isFar: boolean): number {
    return (most - least) * (isFar ? HALF : -HALF);
}

export class EntityOutlines {
    private readonly _cameras: EntityQuery<[typeof Camera, typeof ScreenSize, typeof LocalToWorld]>;
    private readonly _view = new WorldViewRect();
    private readonly _toCamera = LocalToWorld.identity();
    private readonly _corners = Array.from({length: CORNERS}, () => Vec3.alloc());
    private _hasCamera = false;
    private _across = 0;
    private _down: number | undefined;
    private _units: ScreenUnits = {x: 1, y: 1};

    public constructor(private readonly world: World) {
        this._cameras = new EntityQuery(world, [Camera, ScreenSize, LocalToWorld]);
    }

    public lookFrom(units: ScreenUnits): void {
        this._units = units;
        const camera = this._cameras.firstEntity();
        this._hasCamera = camera !== undefined;
        if (camera === undefined) return;
        const {entityManager} = this.world;
        const screen = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!, place = entityManager.getComponent<LocalToWorld>(camera, LocalToWorld)!;
        const fieldOfView = entityManager.getComponent<FieldOfView>(camera, FieldOfView), {position} = place;
        worldViewRectInto(this._view, Vec.x(position), Vec.y(position), screen.x, screen.y);
        if (fieldOfView === undefined) {
            this._down = undefined;
            return;
        }
        LocalToWorld.invertAffine(place.matrix, this._toCamera);
        this._down = HALF / Math.tan(fieldOfView.radians * HALF);
        this._across = this._down * screen.y * SCREEN_UNIT_HEIGHT_PER_WIDTH / screen.x;
    }

    public read(entity: Entity, outline: Outline): boolean {
        const {entityManager} = this.world;
        if (!entityManager.exists(entity) || !entityManager.isEnabled(entity)) return false;
        const rect = entityManager.getComponent<UiRect>(entity, UiRect);
        if (rect !== undefined) return this.readNode(entity, rect, outline);
        const bounds = entityManager.getComponent<WorldSpaceRenderBounds>(entity, WorldSpaceRenderBounds);
        if (bounds === undefined || !this._hasCamera) return false;
        if (this._down === undefined) return this.readFlat(bounds, outline);
        this.takeCorners(bounds, entityManager.getComponent<RenderMesh>(entity, RenderMesh), entityManager.getComponent<LocalToWorld>(entity, LocalToWorld));
        return this.readDeep(outline, this._down);
    }

    private readNode(entity: Entity, rect: Readonly<UiRect>, outline: Outline): boolean {
        const tree = this.world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        if (tree === undefined || node === NOT_IN_TREE) return false;
        const scale = tree.scaleOf(node), x = scale / this._units.x, y = scale / this._units.y;
        return outline.set(
            Math.max(rect.x, rect.clipLeft) * x, Math.max(rect.y, rect.clipTop) * y,
            Math.min(rect.x + rect.width, rect.clipRight) * x, Math.min(rect.y + rect.height, rect.clipBottom) * y,
        );
    }

    private readFlat({xMin, yMin, xMax, yMax}: Readonly<WorldSpaceRenderBounds>, outline: Outline): boolean {
        const view = this._view;
        return outline.set((xMin - view.xMin) / view.widthUnits, (yMin - view.yMin) / view.heightUnits, (xMax - view.xMin) / view.widthUnits, (yMax - view.yMin) / view.heightUnits);
    }

    private takeCorners({xMin, yMin, zMin, xMax, yMax, zMax}: Readonly<WorldSpaceRenderBounds>, drawn: Readonly<RenderMesh> | undefined, place: Readonly<LocalToWorld> | undefined): void {
        const own = drawn?.mesh?.bounds;
        this._corners.forEach((corner, index) => {
            const isFarX = (index & FAR_X) !== 0, isFarY = (index & FAR_Y) !== 0, isFarZ = (index & FAR_Z) !== 0;
            if (own === undefined || place === undefined) {
                setCorner(corner, isFarX ? xMax : xMin, isFarY ? yMax : yMin, isFarZ ? zMax : zMin);
                return;
            }
            setCorner(corner, reach(own[AABB_MIN_X], own[AABB_MAX_X], isFarX), reach(own[AABB_MIN_Y], own[AABB_MAX_Y], isFarY), reach(own[AABB_MIN_Z], own[AABB_MAX_Z], isFarZ));
            LocalToWorld.transformDirection(place.matrix, corner, corner);
            setCorner(corner, Vec.x(corner) + (xMin + xMax) * HALF, Vec.y(corner) + (yMin + yMax) * HALF, Vec.z(corner) + (zMin + zMax) * HALF);
        });
    }

    private readDeep(outline: Outline, down: number): boolean {
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, isInFront = false;
        for (const corner of this._corners) {
            LocalToWorld.transformPoint(this._toCamera, corner, corner);
            const depth = Math.max(NEAREST, Vec.z(corner));
            isInFront ||= Vec.z(corner) > NEAREST;
            const x = MIDDLE + Vec.x(corner) / depth * this._across, y = MIDDLE - Vec.y(corner) / depth * down;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        return isInFront && outline.set(left, top, right, bottom);
    }
}
