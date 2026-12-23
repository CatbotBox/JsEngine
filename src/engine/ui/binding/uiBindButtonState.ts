import {Component} from "../../core";
import type {UiCapturedInput} from "./uiCapturedInput";

const NO_IDLE_TEXT = "";

export class UiBindButtonState extends Component {
    public listening = false;
    public idleText = NO_IDLE_TEXT;
    public captured: UiCapturedInput | undefined = undefined;
}
