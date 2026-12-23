import {EntityQuery} from "../../../src/engine/core";
import type {Entity, World} from "../../../src/engine/core";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH, TextColor} from "../../../src/engine/rendering";
import {Children} from "../../../src/engine/translation";
import {UiBox, UiImage, UiRect, UiScale, UiText} from "../../../src/engine/ui";
import {PlateStyle} from "../../../demo/tanks/scripts/art/plateArt";
import {UiPlates} from "../../../demo/tanks/scripts/ui/skin/uiPlates";
import type {UiPlate} from "../../../demo/tanks/scripts/ui/skin/uiPlates";

const NO_TEXT = "";
const NO_BORDER = "none";
const NO_WIDTH = 0;
const BACK_INDEX = 0;
const UNSCALED = 1;
const ROUNDING_UNITS = 0.01;

export interface TextChange {
    readonly text: string;
    readonly widthUnits: number;
    readonly covered: boolean;
    readonly onPlate: boolean;
}

export class PlateWatch {
    public readonly faults: string[] = [];
    public readonly changes: TextChange[] = [];
    private readonly _panels = new Set<Entity>();
    private readonly _texts = new Map<Entity, string>();
    private readonly _boxes: EntityQuery;
    private _frame = 0;

    public constructor(private readonly world: World) {
        this._boxes = new EntityQuery(world, [UiBox, UiRect]);
    }

    public get panelsShown(): number {
        return this._panels.size;
    }

    public changeOf(...parts: readonly string[]): TextChange | undefined {
        return this.changes.find(change => parts.every(part => change.text.includes(part)));
    }

    public check(): void {
        this._frame++;
        for (const plate of this.world.resources.tryGet(UiPlates)?.all ?? []) this.checkPlate(plate);
        this._boxes.stream({read: {box: UiBox, rect: UiRect}}, {includeEntity: true}).consume(({entity, box, rect}) => {
            if (box.border !== NO_BORDER && rect.width > NO_WIDTH) this.faults.push(`frame ${this._frame}: plain ${box.border} box on ${entity}`);
        });
    }

    private checkPlate(plate: UiPlate): void {
        const entities = this.world.entityManager;
        if (!entities.exists(plate.host) || !entities.isEnabled(plate.host)) return;
        const label = entities.getComponent<UiText>(plate.host, UiText), rect = entities.getComponent<UiRect>(plate.host, UiRect);
        if (rect === undefined) return;
        if (label === undefined) return this.checkPanel(plate, rect);
        const image = this.imageOf(plate.entity), box = entities.getComponent<UiBox>(plate.host, UiBox);
        const onPlate = image !== undefined, boxed = box !== undefined && !TextColor.isDefault(box.background);
        const covered = label.text === NO_TEXT ? !onPlate : onPlate ? this.plateCovers(plate.entity, rect, this.scaleOf(plate.host)) : boxed;
        if (!covered) this.faults.push(`frame ${this._frame}: ${JSON.stringify(label.text)}`);
        if (this._texts.get(plate.host) === label.text) return;
        this._texts.set(plate.host, label.text);
        this.changes.push({text: label.text, widthUnits: rect.width * this.scaleOf(plate.host), covered, onPlate});
    }

    private checkPanel(plate: UiPlate, rect: Readonly<UiRect>): void {
        if (plate.style !== PlateStyle.Panel) return;
        this._panels.add(plate.host);
        const inFrontOfContent = (this.world.entityManager.getComponent<Children>(plate.host, Children)?.indexOf(plate.entity) ?? BACK_INDEX) > BACK_INDEX;
        if (inFrontOfContent || !this.plateCovers(plate.entity, rect, this.scaleOf(plate.host))) this.faults.push(`frame ${this._frame}: menu panel ${plate.host}`);
    }

    private imageOf(plate: Entity): UiImage["image"] | undefined {
        return this.world.entityManager.exists(plate) ? this.world.entityManager.getComponent<UiImage>(plate, UiImage)?.image : undefined;
    }

    private scaleOf(host: Entity): number {
        return this.world.entityManager.getComponent<UiScale>(host, UiScale)?.scale ?? UNSCALED;
    }

    private plateCovers(plate: Entity, text: Readonly<UiRect>, scale: number): boolean {
        const image = this.imageOf(plate), rect = image === undefined ? undefined : this.world.entityManager.getComponent<UiRect>(plate, UiRect);
        if (rect === undefined || image === undefined || text.width <= NO_WIDTH) return false;
        const right = rect.x + Math.min(rect.width, image.widthUnits), bottom = rect.y + Math.min(rect.height, image.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH);
        return rect.x <= text.x * scale + ROUNDING_UNITS && rect.y <= text.y * scale + ROUNDING_UNITS
            && right >= (text.x + text.width) * scale - ROUNDING_UNITS && bottom >= (text.y + text.height) * scale - ROUNDING_UNITS;
    }
}
