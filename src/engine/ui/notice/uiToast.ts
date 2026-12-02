import {Component, NULL_ENTITY, Resource} from "../../core";
import type {Entity, World} from "../../core";
import type {TextColor} from "../../rendering/textColor";
import {UiNodeComponent} from "../node/uiNodeComponent";

export interface UiToastLook {
    readonly durationMs?: number;
    readonly foreground?: TextColor;
    readonly borderColor?: TextColor;
}

export interface PendingUiToast {
    readonly text: string;
    readonly look: UiToastLook;
}

export interface LiveUiToast {
    readonly entity: Entity;
    readonly text: string;
}

export class UiToasts extends Resource {
    public readonly pending: PendingUiToast[] = [];
    public readonly live: LiveUiToast[] = [];
    public stack: Entity = NULL_ENTITY;
}

export class UiToast extends UiNodeComponent {
    public durationMs = 0;
    public elapsedMs = 0;

    public static show(world: World, text: string, look: UiToastLook = {}): void {
        world.resources.getOrCreate(UiToasts).pending.push({text, look});
    }
}

export class UiToastStack extends Component {
}
