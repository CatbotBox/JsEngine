import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {Rgb} from "../../scene/fieldTypeAliases";

export class UiColorPicker extends Component {
    public field: Entity = NULL_ENTITY;
    public square: Entity = NULL_ENTITY;
    public strip: Entity = NULL_ENTITY;
    public hex: Entity = NULL_ENTITY;
    public hue = 0;
    public saturation = 0;
    public brightness = 0;
    public openedWith: Rgb = 0;
    public openedMixed = false;
    public shown: Rgb = 0;
}
