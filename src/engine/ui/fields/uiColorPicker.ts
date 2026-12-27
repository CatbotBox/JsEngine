import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {Color} from "../../rendering/color";

export class UiColorPicker extends Component {
    public field: Entity = NULL_ENTITY;
    public square: Entity = NULL_ENTITY;
    public strip: Entity = NULL_ENTITY;
    public hex: Entity = NULL_ENTITY;
    public hue = 0;
    public saturation = 0;
    public brightness = 0;
    public openedWith: Color = Color.BLACK;
    public openedMixed = false;
    public shown: Color = Color.BLACK;
}
