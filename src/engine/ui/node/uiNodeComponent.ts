import {Component} from "../../core";
import type {ComponentCtor} from "../../core";
import {UiRect} from "./uiRect";
import {UiState} from "./uiState";

export abstract class UiNodeComponent extends Component {
    static readonly requires: readonly ComponentCtor<Component>[] = [UiRect, UiState];
}
