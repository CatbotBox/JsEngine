import {NetworkRoles, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiDrawListSystem, UiFocus, UiImage, UiLayout, UiLayoutSystem, UiOffset, UiRect, UiScale, UiTreeIndex} from "@jsengine/engine/ui";
import {PlateStyle} from "../../art/plateArt";
import {fineArtOf} from "../../art/tanksArt";
import type {TanksArt} from "../../art/tanksArt";
import {isPlateBeside, paintPlate} from "./plateParts";
import {UiPlates} from "./uiPlates";
import type {UiPlate} from "./uiPlates";

const HALF = 0.5;
const NO_WIDTH = 0;
const NO_PADDING = 0;
const SCREEN_EDGE = 0;
const UNSCALED = 1;

function moveTo(offset: UiOffset, x: number, y: number): boolean {
    if (offset.x === x && offset.y === y) return false;
    offset.x = x;
    offset.y = y;
    return true;
}

export class UiPlatePlacementSystem extends System {
    private _images = this.createEntityQuery([UiImage, UiRect]);
    private _layout!: UiLayoutSystem;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._images);
        this._layout = this.world.getOrCreateSystem(UiLayoutSystem);
    }

    onUpdate(): void {
        const art = fineArtOf(this.world), plates = this.world.resources.tryGet(UiPlates);
        if (art === undefined || plates === undefined) return;
        let changed = false;
        for (const plate of plates.all) if (this.fit(plate, art)) changed = true;
        if (this.fitFocus(plates, art)) changed = true;
        if (changed) this._layout.update();
    }

    private fit(plate: UiPlate, art: TanksArt): boolean {
        const entities = this.world.entityManager;
        if (!entities.exists(plate.host) || !entities.exists(plate.entity)) return false;
        const rect = entities.getComponent<UiRect>(plate.host, UiRect);
        if (rect === undefined || !plate.shown || rect.width <= NO_WIDTH || !entities.isEnabled(plate.host)) return paintPlate(this.world, plate.entity, undefined);
        const scale = entities.getComponent<UiScale>(plate.host, UiScale)?.scale ?? UNSCALED;
        const image = art.plate(plate.style, rect.width * scale, rect.height * scale, plate.accentRgb);
        const moved = isPlateBeside(this.world, plate.host) && this.placeBehind(plate.entity, rect, scale, image), painted = paintPlate(this.world, plate.entity, image);
        return moved || painted;
    }

    private placeBehind(plate: Entity, rect: Readonly<UiRect>, scale: number, image: SpriteImage): boolean {
        const entities = this.world.entityManager, offset = entities.getComponent<UiOffset>(plate, UiOffset), parent = entities.getComponent<Parent>(plate, Parent)?.entity;
        if (offset === undefined) return false;
        const around = parent === undefined ? undefined : entities.getComponent<UiRect>(parent, UiRect), inside = parent === undefined ? undefined : entities.getComponent<UiLayout>(parent, UiLayout);
        const left = (around?.x ?? SCREEN_EDGE) + (inside?.paddingLeft ?? NO_PADDING), top = (around?.y ?? SCREEN_EDGE) + (inside?.paddingTop ?? NO_PADDING);
        return moveTo(offset, (rect.x + rect.width * HALF) * scale - image.widthUnits * HALF - left, (rect.y + rect.height * HALF) * scale - image.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF - top);
    }

    private fitFocus(plates: UiPlates, art: TanksArt): boolean {
        const entities = this.world.entityManager, {entity, host} = plates.focus, focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (host === NULL_ENTITY || !entities.exists(entity) || !entities.exists(host) || !entities.exists(focused)) return false;
        const button = entities.getComponent<UiRect>(focused, UiRect), panel = entities.getComponent<UiRect>(host, UiRect), offset = entities.getComponent<UiOffset>(entity, UiOffset);
        if (button === undefined || panel === undefined || offset === undefined) return false;
        const tree = this.world.resources.get(UiTreeIndex), buttonNode = tree.indexOf(focused), panelNode = tree.indexOf(host);
        if (buttonNode === NOT_IN_TREE || panelNode === NOT_IN_TREE) return false;
        const scale = tree.scaleOf(buttonNode) / tree.scaleOf(panelNode);
        const moved = moveTo(offset, (button.x + button.width * HALF) * scale - panel.x - panel.width * HALF, (button.y + button.height * HALF) * scale - panel.y - panel.height * HALF);
        const painted = paintPlate(this.world, entity, art.plate(PlateStyle.Focus, button.width * scale, button.height * scale, plates.of(host)!.accentRgb));
        return moved || painted;
    }
}
