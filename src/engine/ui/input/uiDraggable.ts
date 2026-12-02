import {Component} from "../../core";
import {UiInteractable} from "./uiInteractable";

export class UiDraggable extends Component {
    static readonly requires = [UiInteractable];

    public kind = "";
    public data = "";
}
