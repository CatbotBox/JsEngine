import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import {NO_ROW_INDEX} from "../list/uiRowIndex";

export type UiTabsPartRole = "strip" | "title";

export const UI_TABS_PART_ROLES: Readonly<Record<UiTabsPartRole, UiTabsPartRole>> = {strip: "strip", title: "title"};

export class UiTabsPart extends Component {
    public tabs: Entity = NULL_ENTITY;
    public index = NO_ROW_INDEX;
    public role: UiTabsPartRole = UI_TABS_PART_ROLES.title;
}
