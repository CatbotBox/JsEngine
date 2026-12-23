import {commandBufferOf, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Component, Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, SCREEN_UNIT_HEIGHT_PER_WIDTH, TextColor} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Children, Parent} from "@jsengine/engine/translation";
import {DEFAULT_UI_SORT_ORDER, NOT_IN_TREE, UiBox, UiButton, UiButtonTheme, UiFocus, UiImage, UiLayout, UiLayoutSystem, UiOffset, UiRect, UiScale, UiSortOrder, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import {PlateStyle} from "../../art/plateArt";
import {fineArtOf} from "../../art/tanksArt";
import type {TanksArt} from "../../art/tanksArt";
import {UiPlates} from "./uiPlates";
import type {UiPlate} from "./uiPlates";

const PLATE_NAME = "plate";
const FOCUS_PLATE_NAME = "focusPlate";
const PANEL_BORDER = "double";
const NO_BORDER = "none";
const CENTRED = 0.5;
const HALF = 0.5;
const BEHIND = 0.5;
const PLATE_INDEX = 0;
const FOCUS_INDEX = 1;
const NO_WIDTH = 0;
const NO_PADDING = 0;
const UNSCALED = 1;
const PANEL_ROWS = {write: {box: UiBox}, read: {rect: UiRect}};

function centredOffset(): UiOffset {
    return Object.assign(new UiOffset(), {anchorX: CENTRED, anchorY: CENTRED});
}

export class UiSkinSystem extends System {
    private _boxes = this.createEntityQuery([UiBox, UiRect]);
    private _focusPlate: Entity = NULL_ENTITY;
    private _focusHost: Entity = NULL_ENTITY;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._boxes);
    }

    onUpdate(): void {
        const art = fineArtOf(this.world);
        if (art === undefined) return;
        const plates = this.world.resources.getOrCreate(UiPlates);
        this._boxes.stream(PANEL_ROWS, {includeEntity: true}).consume(({entity, box, rect}) => {
            if (box.border !== PANEL_BORDER || rect.width <= NO_WIDTH) return Unchanged;
            const known = plates.of(entity) ?? plates.ask(entity, TextColor.isDefault(box.background) ? PlateStyle.Badge : PlateStyle.Panel, TextColor.rgbOf(box.borderColor), true);
            if (!known.ready) return Unchanged;
            box.border = NO_BORDER;
            box.background = TextColor.DEFAULT;
            return undefined;
        });
        for (const plate of plates.all) this.showPlate(plates, plate, art);
        this.showFocus(plates, art);
    }

    private showPlate(plates: UiPlates, plate: UiPlate, art: TanksArt): void {
        const entities = this.world.entityManager, buffer = commandBufferOf(this.world);
        if (!entities.exists(plate.host)) {
            if (entities.exists(plate.entity)) {
                this.paint(plate.entity, undefined);
                buffer.destroyEntity(plate.entity);
            }
            plates.drop(plate.host);
            return;
        }
        if (plate.entity === NULL_ENTITY) {
            plate.entity = buffer.createEntity(PLATE_NAME, this.plateComponents(plate.host));
            return;
        }
        const rect = entities.getComponent<UiRect>(plate.host, UiRect);
        if (!entities.exists(plate.entity)) return;
        if (rect === undefined || !plate.shown || rect.width <= NO_WIDTH || !entities.isEnabled(plate.host)) return this.paint(plate.entity, undefined);
        const scale = entities.getComponent<UiScale>(plate.host, UiScale)?.scale ?? UNSCALED;
        const image = art.plate(plate.style, rect.width * scale, rect.height * scale, plate.accentRgb);
        if (this.isOutside(plate.host)) this.place(plate, rect, scale, image);
        else this.keepAtBack(plate);
        this.paint(plate.entity, image);
        plate.ready = true;
    }

    private isOutside(host: Entity): boolean {
        const entities = this.world.entityManager;
        return entities.hasComponent(host, UiText) || !entities.hasComponent(host, Parent);
    }

    private keepAtBack(plate: UiPlate): void {
        const siblings = this.world.entityManager.getComponent<Children>(plate.host, Children);
        if (siblings !== undefined && siblings.children[PLATE_INDEX] !== plate.entity) siblings.moveChild(plate.entity, PLATE_INDEX);
    }

    private place(plate: UiPlate, rect: Readonly<UiRect>, scale: number, image: SpriteImage): void {
        const entities = this.world.entityManager, offset = entities.getComponent<UiOffset>(plate.entity, UiOffset);
        const parent = entities.getComponent<Parent>(plate.entity, Parent)?.entity, around = parent === undefined ? undefined : entities.getComponent<UiRect>(parent, UiRect);
        const inside = parent === undefined ? undefined : entities.getComponent<UiLayout>(parent, UiLayout);
        if (offset === undefined) return;
        const x = (rect.x + rect.width * HALF) * scale - image.widthUnits * HALF - (around?.x ?? 0) - (inside?.paddingLeft ?? NO_PADDING);
        const y = (rect.y + rect.height * HALF) * scale - image.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF - (around?.y ?? 0) - (inside?.paddingTop ?? NO_PADDING);
        if (offset.x !== x) offset.x = x;
        if (offset.y !== y) offset.y = y;
    }

    private plateComponents(host: Entity): Component[] {
        const entities = this.world.entityManager, parent = entities.getComponent<Parent>(host, Parent)?.entity;
        if (!this.isOutside(host)) return [new Parent(host, PLATE_INDEX), centredOffset(), new UiImage()];
        if (parent !== undefined) return [new Parent(parent, PLATE_INDEX), new UiOffset(), new UiImage()];
        const order = (entities.getComponent<UiSortOrder>(host, UiSortOrder)?.order ?? DEFAULT_UI_SORT_ORDER) - BEHIND;
        return [new UiOffset(), Object.assign(new UiSortOrder(), {order}), new UiImage()];
    }

    private paint(plate: Entity, image: SpriteImage | undefined): void {
        const shown = this.world.entityManager.exists(plate) ? this.world.entityManager.getComponent<UiImage>(plate, UiImage) : undefined;
        if (shown !== undefined && shown.image !== image) shown.image = image;
    }

    private showFocus(plates: UiPlates, art: TanksArt): void {
        const entities = this.world.entityManager, buffer = commandBufferOf(this.world), theme = this.world.resources.tryGet(UiButtonTheme);
        if (theme !== undefined && !TextColor.isDefault(theme.focusedBackground)) theme.focusedBackground = TextColor.DEFAULT;
        const focused = this.world.resources.getOrCreate(UiFocus).focused, host = this.panelOf(plates, focused);
        if (this._focusHost !== host) {
            if (entities.exists(this._focusPlate)) {
                this.paint(this._focusPlate, undefined);
                buffer.destroyEntity(this._focusPlate);
            }
            this._focusHost = host;
            this._focusPlate = host === NULL_ENTITY ? NULL_ENTITY : buffer.createEntity(FOCUS_PLATE_NAME, [new Parent(host, FOCUS_INDEX), centredOffset(), new UiImage()]);
            return;
        }
        if (host === NULL_ENTITY || !entities.exists(this._focusPlate)) return;
        const button = entities.getComponent<UiRect>(focused, UiRect), panel = entities.getComponent<UiRect>(host, UiRect), offset = entities.getComponent<UiOffset>(this._focusPlate, UiOffset);
        if (button === undefined || panel === undefined || offset === undefined) return;
        const x = button.x + button.width * HALF - panel.x - panel.width * HALF, y = button.y + button.height * HALF - panel.y - panel.height * HALF;
        if (offset.x !== x) offset.x = x;
        if (offset.y !== y) offset.y = y;
        this.paint(this._focusPlate, art.plate(PlateStyle.Focus, button.width, button.height, plates.of(host)!.accentRgb));
    }

    private panelOf(plates: UiPlates, focused: Entity): Entity {
        const tree = this.world.resources.tryGet(UiTreeIndex), entities = this.world.entityManager;
        if (tree === undefined || focused === NULL_ENTITY || !entities.exists(focused) || !entities.hasComponent(focused, UiButton)) return NULL_ENTITY;
        for (let node = tree.indexOf(focused); node !== NOT_IN_TREE; node = tree.parentIndex[node]) {
            if (plates.of(tree.entities[node])?.style === PlateStyle.Panel) return tree.entities[node];
        }
        return NULL_ENTITY;
    }
}
