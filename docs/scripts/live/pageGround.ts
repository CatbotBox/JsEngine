import {EntityQuery} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {HALF, Vec, Vec3} from "@jsengine/engine/math";
import {Camera, DEFAULT_TEXT_BACKGROUND_RGB, resolveTextColorRgb} from "@jsengine/engine/rendering";
import type {Color, TextColor} from "@jsengine/engine/rendering";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import type {NodeSize} from "../look/uiNodes";
import type {TextArea} from "../shell/shellLayout";
import type {SceneView} from "./sceneView";

export interface SolidPlace {
    readonly x: number;
    readonly y: number;
    readonly columns: number;
    readonly rows: number;
}

export interface GroundLook {
    readonly view: NodeSize;
    readonly picture: NodeSize;
    readonly topRows: number;
    readonly unitRows: number;
    readonly fieldUnits: number;
    readonly isOpen: boolean;
    readonly colour: TextColor | undefined;
    readonly quiet: TextArea | undefined;
}

interface RenderSettings {
    backgroundColor: Color;
    pixelsPerScreenUnitX: number;
    fitWidthUnits: number;
    fitHeightUnits: number;
}

interface FieldKind {
    isOpen: boolean;
}

interface WorldArea {
    widthUnits: number;
    heightUnits: number;
}

const FIELD = "Field";
const OBSTACLE = "Obstacle";
const QUIET_PLACE = "QuietPlace";
const RENDER_SETTINGS = "PixelRenderSettings";
const NO_FIT = 0;
const ENABLED = {includeEntity: true, includeDisabled: false} as const;

function writeArea(area: WorldArea, widthUnits: number, heightUnits: number): void {
    if (area.widthUnits !== widthUnits) area.widthUnits = widthUnits;
    if (area.heightUnits !== heightUnits) area.heightUnits = heightUnits;
}

export class PageGround {
    private readonly _child: World;
    private readonly _cameras: EntityQuery<[typeof Camera, typeof LocalPosition, typeof LocalToWorld]>;
    private readonly _obstacles: Entity[] = [];
    private readonly _cameraAt = Vec3.alloc();
    private _quietPlace: Entity | undefined;
    private _ownColour: Color | undefined;
    private _unitsPerColumn = 0;
    private _unitsPerRow = 0;

    public constructor(private readonly view: SceneView) {
        this._child = view.child;
        this._cameras = new EntityQuery(view.child, [Camera, LocalPosition, LocalToWorld]);
    }

    public lookAt({view, picture, topRows, unitRows, fieldUnits, isOpen, colour, quiet}: GroundLook): boolean {
        const {size} = this.view.hosted.frames, camera = this._cameras.firstEntity(), {registry} = this.view, settingsType = registry?.resourceByName(RENDER_SETTINGS)?.ctor;
        const settings = settingsType === undefined ? undefined : this._child.resources.tryGet(settingsType) as unknown as RenderSettings | undefined;
        if (settings === undefined || camera === undefined || size.height === 0) return false;
        const ownColour = this._ownColour ??= settings.backgroundColor;
        const pixelsPerRow = size.height / picture.rows, pixelsPerUnit = Math.max(1, Math.round(pixelsPerRow * unitRows));
        this._unitsPerRow = pixelsPerRow / pixelsPerUnit;
        this._unitsPerColumn = size.width / picture.columns / pixelsPerUnit;
        Object.assign(settings, {backgroundColor: colour === undefined ? ownColour : resolveTextColorRgb(colour, DEFAULT_TEXT_BACKGROUND_RGB), pixelsPerScreenUnitX: pixelsPerUnit, fitWidthUnits: NO_FIT, fitHeightUnits: NO_FIT});
        this.put(camera, picture.columns * HALF, topRows + view.rows * HALF);
        const [field] = this.view.entitiesWith(FIELD, ENABLED);
        if (field === undefined) return true;
        this.put(field, view.columns * HALF, topRows + view.rows * HALF);
        const area = this.partOf<WorldArea & FieldKind>(field, FIELD);
        writeArea(area, Math.max(fieldUnits, view.columns * this._unitsPerColumn), view.rows * this._unitsPerRow);
        if (area.isOpen !== isOpen) area.isOpen = isOpen;
        this.keepQuiet(quiet, view.rows, topRows);
        return true;
    }

    public unitsIn(columns: number): number {
        return columns * this._unitsPerColumn;
    }

    public setSolids(places: readonly SolidPlace[]): void {
        const {entityManager} = this._child, type = this.view.registry?.byName(OBSTACLE);
        if (type === undefined || this._unitsPerRow === 0) return;
        for (const surplus of this._obstacles.splice(places.length)) entityManager.destroyEntity(surplus);
        places.forEach(({x, y, columns, rows}, index) => {
            const obstacle = this._obstacles[index] ??= entityManager.createEntity("text", [new LocalPosition(), type.create() as Component]);
            this.cover(obstacle, OBSTACLE, {x, y, columns, rows});
        });
    }

    private keepQuiet(quiet: TextArea | undefined, rows: number, topRows: number): void {
        const {entityManager} = this._child, type = this.view.registry?.byName(QUIET_PLACE);
        if (quiet === undefined) {
            if (this._quietPlace !== undefined) entityManager.destroyEntity(this._quietPlace);
            this._quietPlace = undefined;
            return;
        }
        if (type === undefined) return;
        this._quietPlace ??= entityManager.createEntity("text column", [new LocalPosition(), type.create() as Component]);
        this.cover(this._quietPlace, QUIET_PLACE, {x: quiet.left, y: topRows, columns: quiet.columns, rows});
    }

    private cover(entity: Entity, name: string, {x, y, columns, rows}: SolidPlace): void {
        this.put(entity, x + columns * HALF, y + rows * HALF);
        writeArea(this.partOf(entity, name), columns * this._unitsPerColumn, rows * this._unitsPerRow);
    }

    private put(entity: Entity, columns: number, rows: number): void {
        const {entityManager} = this._child, position = entityManager.getComponent<LocalPosition>(entity, LocalPosition), place = entityManager.getComponent<LocalToWorld>(entity, LocalToWorld);
        const x = Math.fround(columns * this._unitsPerColumn), y = Math.fround(rows * this._unitsPerRow);
        if (position === undefined || position.x === x && position.y === y) return;
        position.x = x;
        position.y = y;
        if (place === undefined) return;
        Vec.setX(this._cameraAt, x);
        Vec.setY(this._cameraAt, y);
        Vec.setZ(this._cameraAt, position.z);
        place.position = this._cameraAt;
    }

    private partOf<Part extends WorldArea>(entity: Entity, name: string): Part {
        return this._child.entityManager.getComponent(entity, this.view.registry!.byName(name)!.ctor) as unknown as Part;
    }
}
