import {NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {UiFoldoutState} from "./uiFoldoutState";
import {UiLayout} from "./uiLayout";
import {UiNodeComponent} from "./uiNodeComponent";

export class UiFoldout extends UiNodeComponent {
    static override readonly requires = [UiLayout, UiFoldoutState];

    public open = true;
    public label = "";
    public trailing: Entity = NULL_ENTITY;
}
