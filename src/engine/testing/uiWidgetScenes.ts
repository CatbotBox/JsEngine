import {System, Unchanged} from "../core";
import type {Entity, EntityManager} from "../core";
import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {TextColor} from "../rendering/textColor";
import type {UiTextAlign, UiTextOverflow} from "../ui/layout/flexStyle";
import {UiListRow} from "../ui/list/uiListRow";
import type {UiTreeSource} from "../ui/list/uiTreeSources";
import type {UiTreeKey} from "../ui/list/uiTreeView";
import {UiBox} from "../ui/node/uiBox";
import {UiImage} from "../ui/node/uiImage";
import {UiLayout} from "../ui/node/uiLayout";
import {UiOffset} from "../ui/node/uiOffset";
import {UiText} from "../ui/node/uiText";
import {UiTextField} from "../ui/textField/uiTextField";
import {attachChildren, fixedSize, fixedWidth, scaled} from "./uiTestRig";

const UNSCALED = 1;
const CLIPPED = true;
const UNCLIPPED = false;
const PANEL_COLUMNS = 10;
const PANEL_CONTENT_COLUMNS = PANEL_COLUMNS - 2;
const FIELD_COLUMNS = 6;
const WHITE_RGB = Color.hex("#ffffff");

export function colouredText(value: string, foreground: TextColor, alignX: UiTextAlign = "start", overflow: UiTextOverflow = "clip"): UiText {
    const component = new UiText();
    component.text = value;
    component.foreground = foreground;
    component.alignX = alignX;
    component.overflow = overflow;
    return component;
}

export class RowNumberFillSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);

    onUpdate() {
        this._rows.stream({read: {row: UiListRow}, write: {text: UiText}}, {filterLastUpdated: this.lastUpdateStamp}).consume(({row, text}) => {
            const label = `row ${row.index}`;
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}

export class NestedTreeSource implements UiTreeSource {
    private readonly _children = new Map<UiTreeKey, readonly UiTreeKey[]>([["root", ["child"]], ["child", ["leaf"]], ["other", ["hidden"]]]);

    public sourcesTreeOf(): boolean {
        return true;
    }

    public versionOf(): number {
        return 0;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return ["root", "other"];
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return this._children.get(key) ?? [];
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

export function startLayout(clip: boolean = UNCLIPPED): UiLayout {
    return Object.assign(new UiLayout(), {align: "start", clip});
}

export function filled(background: TextColor): UiBox {
    return Object.assign(new UiBox(), {background});
}

export function offsetBy(x: number, y: number): UiOffset {
    return Object.assign(new UiOffset(), {x, y});
}

export function createTextPanel(entityManager: EntityManager, box: Partial<UiBox> = {}, scale: number = UNSCALED): Entity {
    const root = entityManager.createEntity("root", [scaled(scale), startLayout()]);
    const look = Object.assign(new UiBox(), {background: TextColor.BLUE, border: "single", borderColor: TextColor.BRIGHT_WHITE}, box);
    const panel = entityManager.createEntity("panel", [startLayout(CLIPPED), fixedWidth(PANEL_COLUMNS), look]);
    attachChildren(entityManager, root, [panel]);
    attachChildren(entityManager, panel, [
        entityManager.createEntity("hello", [colouredText("Hello", TextColor.YELLOW)]),
        entityManager.createEntity("centred", [colouredText("ab", TextColor.GREEN, "center"), fixedWidth(PANEL_CONTENT_COLUMNS)]),
        entityManager.createEntity("ellipsis", [colouredText("abcdefghijkl", TextColor.CYAN, "start", "ellipsis"), fixedWidth(PANEL_CONTENT_COLUMNS)]),
        entityManager.createEntity("wide", [colouredText("0123456789ABCDEF", TextColor.RED)]),
    ]);
    return panel;
}

export function createClippedField(entityManager: EntityManager, field: Partial<UiTextField>, clipColumns: number = FIELD_COLUMNS, background: TextColor = TextColor.DEFAULT): Entity {
    const root = entityManager.createEntity("root", [startLayout()]);
    const panel = entityManager.createEntity("panel", [startLayout(CLIPPED), fixedWidth(clipColumns)]);
    const entity = entityManager.createEntity("field", [Object.assign(new UiTextField(), {selectOnFocus: false}, field), fixedWidth(FIELD_COLUMNS), filled(background)]);
    attachChildren(entityManager, root, [panel]);
    attachChildren(entityManager, panel, [entity]);
    return entity;
}

export function crossImage(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": WHITE_RGB});
}

export function pictureOf(image: SpriteImage, fields: Partial<UiImage> = {}): UiImage {
    return Object.assign(new UiImage(), {image}, fields);
}

export function createClippedCross(entityManager: EntityManager, offset: UiOffset, clipColumns: number, clipRows: number): void {
    const clipper = entityManager.createEntity("clipper", [startLayout(CLIPPED), fixedSize(clipColumns, clipRows), offset]);
    attachChildren(entityManager, clipper, [entityManager.createEntity("cross", [pictureOf(crossImage())])]);
}
