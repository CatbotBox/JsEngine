import {ComponentType} from "../core/componentType";
import {NULL_ENTITY} from "../core/entity";
import type {Entity} from "../core/entity";
import {getOwner} from "../core/ownership";
import type {World} from "../core/world";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../math/mat4Layout";
import {LocalToWorld} from "../translation/localToWorld";
import type {ServerGhost} from "./serverGhost";

export const RELEVANCY_EXIT_MARGIN = 0.1;
export const MIN_DISTANCE_WEIGHT = 0.05;
export const NO_RELEVANCY_RADIUS = 0;
export const FULL_DISTANCE_WEIGHT = 1;

const ORIGIN_UNITS = 0;

export class ViewpointPosition {
    public x = ORIGIN_UNITS;
    public y = ORIGIN_UNITS;
    public z = ORIGIN_UNITS;
    private _isResolved = false;

    public get isResolved(): boolean {
        return this._isResolved;
    }

    public clear(): void {
        this._isResolved = false;
    }

    public resolve(world: World, viewpointEntity: Entity): boolean {
        this._isResolved = false;
        if (viewpointEntity === NULL_ENTITY) return false;
        const archetype = getOwner(world, viewpointEntity);
        if (archetype === undefined) return false;
        const matrices = archetype.getColumn(ComponentType.of(LocalToWorld))?.f32Data;
        const row = archetype.getIndexOfEntity(viewpointEntity);
        if (matrices === undefined || row === undefined) return false;
        const offset = row << MAT4_FLOATS_SHIFT;
        this.placeAt(matrices[offset + MAT4_TRANSLATION_X], matrices[offset + MAT4_TRANSLATION_Y], matrices[offset + MAT4_TRANSLATION_Z]);
        return true;
    }

    public placeAt(x: number, y: number, z: number): void {
        this.x = x;
        this.y = y;
        this.z = z;
        this._isResolved = true;
    }
}

export function relevancyExitRadiusOf(radiusUnits: number): number {
    return radiusUnits * (1 + RELEVANCY_EXIT_MARGIN);
}

function squaredDistanceOf(ghost: ServerGhost, viewpoint: ViewpointPosition): number {
    const dx = ghost.x - viewpoint.x, dy = ghost.y - viewpoint.y, dz = ghost.z - viewpoint.z;
    return dx * dx + dy * dy + dz * dz;
}

export function isGhostRelevant(ghost: ServerGhost, viewpoint: ViewpointPosition, radiusUnits: number, isKnown: boolean, snapshot: number): boolean {
    if (radiusUnits <= NO_RELEVANCY_RADIUS || !viewpoint.isResolved || ghost.alwaysRelevant || !ghost.isPlacedIn(snapshot)) return true;
    const limit = isKnown ? relevancyExitRadiusOf(radiusUnits) : radiusUnits;
    return squaredDistanceOf(ghost, viewpoint) <= limit * limit;
}

export function distanceWeightOf(ghost: ServerGhost, viewpoint: ViewpointPosition, radiusUnits: number, snapshot: number): number {
    if (radiusUnits <= NO_RELEVANCY_RADIUS || !viewpoint.isResolved || !ghost.isPlacedIn(snapshot)) return FULL_DISTANCE_WEIGHT;
    return Math.max(MIN_DISTANCE_WEIGHT, FULL_DISTANCE_WEIGHT - Math.sqrt(squaredDistanceOf(ghost, viewpoint)) / radiusUnits);
}
