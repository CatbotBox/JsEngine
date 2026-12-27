import {EntityQuery, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {WorldSource} from "../../core/worldSource";
import {UI_IMAGE_PIXELS_PER_UNIT_X, UI_IMAGE_PIXELS_PER_UNIT_Y} from "../layout/imageUnits";
import type {UiColorFieldTheme} from "./uiColorFieldTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {builtInUiColorFieldTheme, colorFieldThemeOf} from "./uiColorFieldTheme";
import {UiColorPicker} from "./uiColorPicker";
import {UiHueStripImage, UiSaturationBrightnessImage} from "./uiColorPickerImages";
import type {UiColorPickerLayout} from "./uiColorPickerImages";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import type {UiDrawList} from "../node/uiDrawList";
import {UiScaleSnapping} from "../node/uiScaleSnapping";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import {Color} from "../../rendering/color";
import type {UiTreeIndex} from "../node/uiTreeIndex";

const INCLUDE_DISABLED = true;
const NO_PART = 0;
const SQUARE_PART = 1;
const STRIP_PART = 2;
const NO_SNAPPING_VERSION = -1;
const UNTINTED = Color.hex("#ffffff");
const OPAQUE = 1;
const PICKER_COMPONENTS = {picker: UiColorPicker};

class PickerLayout implements UiColorPickerLayout {
    public widthUnits = 0;
    public heightUnits = 0;
    public samplesPerUnitX = UI_IMAGE_PIXELS_PER_UNIT_X;
    public samplesPerUnitY = UI_IMAGE_PIXELS_PER_UNIT_Y;
}

export class UiColorPickerDrawer implements UiContentDrawer {
    private readonly _pickers: EntityQuery<[typeof UiColorPicker]>;
    private readonly _themeWatch = new UiThemeWatch(builtInUiColorFieldTheme());
    private readonly _squares = new Map<Entity, UiSaturationBrightnessImage>();
    private readonly _strips = new Map<Entity, UiHueStripImage>();
    private readonly _seen = new Set<Entity>();
    private readonly _layout = new PickerLayout();
    private readonly _parts: number[] = [];
    private readonly _entities: Entity[] = [];
    private readonly _hues: number[] = [];
    private readonly _saturations: number[] = [];
    private readonly _brightnesses: number[] = [];
    private readonly _samplesX: number[] = [];
    private readonly _samplesY: number[] = [];
    private _theme: Readonly<UiColorFieldTheme> = builtInUiColorFieldTheme();
    private _snappingVersion = NO_SNAPPING_VERSION;

    public constructor(private readonly _source: WorldSource) {
        this._pickers = new EntityQuery(_source, [UiColorPicker]);
    }

    public changedSince(stamp: number): boolean {
        const world = this._source.world;
        if (this._themeWatch.differs(colorFieldThemeOf(world))) return true;
        if ((world.resources.tryGet(UiScaleSnapping)?.version ?? NO_SNAPPING_VERSION) !== this._snappingVersion) return true;
        return this._pickers.stream({read: PICKER_COMPONENTS}, {filterLastUpdated: stamp, includeDisabled: INCLUDE_DISABLED}).hasAny();
    }

    public gather(index: UiTreeIndex): void {
        const world = this._source.world;
        const theme = colorFieldThemeOf(world);
        this._themeWatch.record(theme);
        this._theme = theme;
        const snapping = world.resources.tryGet(UiScaleSnapping);
        this._snappingVersion = snapping?.version ?? NO_SNAPPING_VERSION;
        const count = index.count;
        this._parts.length = count;
        this._parts.fill(NO_PART);
        this._entities.length = count;
        this._entities.fill(NULL_ENTITY);
        for (const column of [this._hues, this._saturations, this._brightnesses, this._samplesX, this._samplesY]) column.length = count;
        this._seen.clear();
        this._pickers.stream({read: PICKER_COMPONENTS}).consume(({picker}) => {
            this.gatherPart(index, snapping, picker.square, SQUARE_PART, picker);
            this.gatherPart(index, snapping, picker.strip, STRIP_PART, picker);
        });
        this.forgetUnseen(this._squares);
        this.forgetUnseen(this._strips);
    }

    public hasContent(node: number): boolean {
        const part = this._parts[node];
        return part === SQUARE_PART || part === STRIP_PART;
    }

    public emit(list: UiDrawList, node: number, _stateBits: number, content: UiContentBox): void {
        const layout = this._layout;
        layout.widthUnits = content.width;
        layout.heightUnits = content.height;
        layout.samplesPerUnitX = this._samplesX[node];
        layout.samplesPerUnitY = this._samplesY[node];
        const entity = this._entities[node];
        const image = this._parts[node] === SQUARE_PART
            ? this.squareOf(entity).imageFor(layout, this._hues[node], this._saturations[node], this._brightnesses[node], this._theme)
            : this.stripOf(entity).imageFor(layout, this._hues[node], this._theme);
        list.image(content.left, content.top, image, UNTINTED, OPAQUE, content.width, content.height);
    }

    private gatherPart(index: UiTreeIndex, snapping: UiScaleSnapping | undefined, entity: Entity, part: number, picker: Readonly<UiColorPicker>): void {
        const node = index.indexOf(entity);
        if (node === NOT_IN_TREE) return;
        const scale = index.scaleOf(node);
        this._seen.add(entity);
        this._parts[node] = part;
        this._entities[node] = entity;
        this._hues[node] = picker.hue;
        this._saturations[node] = picker.saturation;
        this._brightnesses[node] = picker.brightness;
        this._samplesX[node] = Math.max(UI_IMAGE_PIXELS_PER_UNIT_X, snapping?.deviceUnitsPerUiUnitX(scale) ?? UI_IMAGE_PIXELS_PER_UNIT_X);
        this._samplesY[node] = Math.max(UI_IMAGE_PIXELS_PER_UNIT_Y, snapping?.deviceUnitsPerUiUnitY(scale) ?? UI_IMAGE_PIXELS_PER_UNIT_Y);
    }

    private squareOf(entity: Entity): UiSaturationBrightnessImage {
        let image = this._squares.get(entity);
        if (image === undefined) this._squares.set(entity, image = new UiSaturationBrightnessImage());
        return image;
    }

    private stripOf(entity: Entity): UiHueStripImage {
        let image = this._strips.get(entity);
        if (image === undefined) this._strips.set(entity, image = new UiHueStripImage());
        return image;
    }

    private forgetUnseen(images: Map<Entity, unknown>): void {
        for (const entity of images.keys()) {
            if (!this._seen.has(entity)) images.delete(entity);
        }
    }
}
