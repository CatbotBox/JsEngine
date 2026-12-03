import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiFoldoutState} from "./uiFoldoutState";
import {UiLayout} from "../node/uiLayout";
import {UiNodeComponent} from "../node/uiNodeComponent";

export class UiFoldout extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiFoldoutState];

    public open = true;
    public label = "";
    public trailing: Entity = NULL_ENTITY;
    public titleForeground: TextColor = TextColor.DEFAULT;
}
