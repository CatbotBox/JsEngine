import {commandBufferOf, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Component, Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {Children, Parent} from "@jsengine/engine/translation";
import {DEFAULT_UI_SORT_ORDER, NOT_IN_TREE, UiBox, UiButton, UiButtonSystem, UiButtonTheme, UiFocus, UiImage, UiLayoutSystem, UiOffset, UiRect, UiSortOrder, UiTreeIndex, UiWholeScreen} from "@jsengine/engine/ui";
import {PlateStyle} from "../../art/plateArt";
import {fineArtOf} from "../../art/tanksArt";
import {isPlateBeside, paintPlate} from "./plateParts";
import {UiPlate, UiPlates} from "./uiPlates";

const PLATE_NAME = "plate";
const FOCUS_PLATE_NAME = "focusPlate";
const PANEL_BORDER = "double";
const NO_BORDER = "none";
const CENTRED = 0.5;
const BEHIND = 0.5;
const PLATE_INDEX = 0;
const FOCUS_INDEX = 1;
const PANEL_ROWS = {write: {box: UiBox}};
const PLATE_ROWS = {write: {plate: UiPlate}};
const WITH_DISABLED_ENTITIES = {includeEntity: true, includeDisabled: true} as const;

function centredOffset(): UiOffset {
    return Object.assign(new UiOffset(), {anchorX: CENTRED, anchorY: CENTRED});
}

export class UiSkinSystem extends System {
    private _boxes = this.createEntityQuery([UiBox, UiRect]);
    private _plates = this.createEntityQuery([UiPlate]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiButtonSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._boxes);
    }

    onUpdate(): void {
        if (fineArtOf(this.world) === undefined) return;
        const plates = this.world.resources.getOrCreate(UiPlates);
        this.takePlatesBack(plates);
        this._boxes.stream(PANEL_ROWS, {includeEntity: true}).consume(({entity, box}) => {
            if (box.border !== PANEL_BORDER) return Unchanged;
            if (plates.of(entity) === undefined) plates.ask(entity, TextColor.isDefault(box.background) ? PlateStyle.Badge : PlateStyle.Panel, TextColor.rgbOf(box.borderColor), true);
            box.border = NO_BORDER;
            box.background = TextColor.DEFAULT;
            return undefined;
        });
        for (const plate of plates.all) this.keepPlate(plates, plate);
        for (const plate of plates.all) this.keepAtBack(plate);
        this.keepFocusPlate(plates);
    }

    private takePlatesBack(plates: UiPlates): void {
        this._plates.stream(PLATE_ROWS, WITH_DISABLED_ENTITIES).consume(({entity, plate}) => {
            if (plate.entity === entity) return Unchanged;
            plate.entity = entity;
            plates.takeBack(plate);
            return undefined;
        });
    }

    private keepPlate(plates: UiPlates, plate: UiPlate): void {
        if (!this.world.entityManager.exists(plate.host)) {
            this.dropPlateEntity(plate.entity);
            plates.drop(plate.host);
        } else if (plate.entity === NULL_ENTITY) this.createPlateEntity(plate, PLATE_NAME, this.plateComponents(plate.host));
    }

    private createPlateEntity(plate: UiPlate, name: string, components: readonly Component[]): void {
        plate.entity = this.world.entityManager.createEntity(name, [plate, ...components]);
    }

    private dropPlateEntity(plate: Entity): void {
        if (!this.world.entityManager.exists(plate)) return;
        paintPlate(this.world, plate, undefined);
        commandBufferOf(this.world).destroyEntity(plate);
    }

    private keepAtBack(plate: UiPlate): void {
        if (!this.world.entityManager.exists(plate.entity) || isPlateBeside(this.world, plate.host)) return;
        const siblings = this.world.entityManager.getComponent<Children>(plate.host, Children);
        if (siblings !== undefined && siblings.children[PLATE_INDEX] !== plate.entity) siblings.moveChild(plate.entity, PLATE_INDEX);
    }

    private plateComponents(host: Entity): Component[] {
        const entities = this.world.entityManager, parent = entities.getComponent<Parent>(host, Parent)?.entity;
        if (!isPlateBeside(this.world, host)) return [new Parent(host, PLATE_INDEX), centredOffset(), new UiImage()];
        if (parent !== undefined) return [new Parent(parent, PLATE_INDEX), new UiOffset(), new UiImage()];
        const order = (entities.getComponent<UiSortOrder>(host, UiSortOrder)?.order ?? DEFAULT_UI_SORT_ORDER) - BEHIND;
        return [new UiOffset(), Object.assign(new UiSortOrder(), {order}), new UiImage(), new UiWholeScreen()];
    }

    private keepFocusPlate(plates: UiPlates): void {
        const theme = this.world.resources.tryGet(UiButtonTheme);
        if (theme !== undefined && !TextColor.isDefault(theme.focusedBackground)) theme.focusedBackground = TextColor.DEFAULT;
        const focusPlate = plates.focus, host = this.panelOf(plates, this.world.resources.getOrCreate(UiFocus).focused);
        if (focusPlate.host === host) return;
        this.dropPlateEntity(focusPlate.entity);
        plates.focus = Object.assign(new UiPlate(), {host, style: PlateStyle.Focus});
        if (host !== NULL_ENTITY) this.createPlateEntity(plates.focus, FOCUS_PLATE_NAME, [new Parent(host, FOCUS_INDEX), centredOffset(), new UiImage()]);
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
