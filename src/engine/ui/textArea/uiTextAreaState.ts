import {Component} from "../../core";

export const NO_GOAL_CARET = -1;

export class UiTextAreaState extends Component {
    public scrollUnits = 0;
    public scrollRows = 0;
    public goalUnits = 0;
    public goalCaret = NO_GOAL_CARET;
}
