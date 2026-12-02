import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export type UiColorPickerPartRole = "square" | "strip" | "hex";

export const UI_COLOR_PICKER_PART_ROLES: Readonly<Record<UiColorPickerPartRole, UiColorPickerPartRole>> = {square: "square", strip: "strip", hex: "hex"};

export class UiColorPickerPart extends Component {
    public picker: Entity = NULL_ENTITY;
    public role: UiColorPickerPartRole = UI_COLOR_PICKER_PART_ROLES.square;
}
