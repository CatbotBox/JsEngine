import {Component} from "./component";

export const ENABLED = true;
export const DISABLED = false;
export const STEP_MS = 16;

export class Position extends Component {
    constructor(public x = 0, public y = 0) {
        super();
    }
}

export class Velocity extends Component {
    constructor(public dx = 0, public dy = 0) {
        super();
    }
}

export class Tag extends Component {
}
