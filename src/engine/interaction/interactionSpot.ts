import {Component} from "../core/component";

export const ANY_TOOL = "";
export const NO_TOOL = "";
export const DEFAULT_REACH_UNITS = 3;

const UNNAMED = "";

export class InteractionSpot extends Component {
    public kind = UNNAMED;
    public action = UNNAMED;
    public tool = ANY_TOOL;
    public exceptTool = NO_TOOL;
    public reachUnits = DEFAULT_REACH_UNITS;
}
