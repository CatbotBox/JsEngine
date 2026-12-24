import {Component} from "@jsengine/engine/core";

export class Wandering extends Component {
    public unitsPerSecond = 4;
    public secondsToNextTurn = 0;
}

export class Afraid extends Component {
    public distanceUnits = 14;
    public unitsPerSecond = 30;
}
