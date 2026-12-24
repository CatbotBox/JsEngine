import type {System, SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiRichTextLink} from "./uiRichTextLink";
import {UiRichTextLinkSystem} from "./uiRichTextLinkSystem";
import {UiRichTextSystem} from "./uiRichTextSystem";

export class UiRichTextClickSystem extends UiControlSystem {
    private readonly _links = this.createEntityQuery([UiRichTextLink]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._links);
        this.world.resources.getOrCreate(UiEvents);
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents), clicks = events.of("click");
        for (let i = 0; i < clicks.length; i++) {
            const click = clicks[i];
            if (click.button !== PointerButton.Left || !acceptsUiInput(this.entityManager, click.target)) continue;
            const link = this.entityManager.getComponent<UiRichTextLink>(click.target, UiRichTextLink);
            if (link !== undefined) events.emit("choose", link.richText, click.target, click.x, click.y).id = link.link;
        }
    }
}

export const UI_RICH_TEXT_SYSTEMS: readonly SystemCtor<System>[] = [UiRichTextSystem, UiRichTextLinkSystem, UiRichTextClickSystem];
