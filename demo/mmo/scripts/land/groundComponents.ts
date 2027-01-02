import {Component} from "@jsengine/engine/core";

export const MMO_CATEGORY = "MMO Game";

export class LandGround extends Component {
    public static readonly category = MMO_CATEGORY;
}

export class ArrivalArea extends Component {
    public static readonly category = MMO_CATEGORY;

    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
}
