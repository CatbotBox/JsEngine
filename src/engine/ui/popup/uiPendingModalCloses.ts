import {Resource} from "../../core";
import type {Entity} from "../../core";

export class UiPendingModalCloses extends Resource {
    public readonly modals: Entity[] = [];
}
