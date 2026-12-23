import {System, Unchanged} from "../core";
import type {Entity} from "../core";
import type {TextColor} from "../rendering/textColor";
import type {UiTextAlign, UiTextOverflow} from "../ui/layout/flexStyle";
import {UiListRow} from "../ui/list/uiListRow";
import type {UiTreeSource} from "../ui/list/uiTreeSources";
import type {UiTreeKey} from "../ui/list/uiTreeView";
import {UiText} from "../ui/node/uiText";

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
