import {Component} from "@jsengine/engine/core";

export const UNDERWORKS_CATEGORY = "Underworks";

export class LandGround extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}

export class ArrivalArea extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
}
