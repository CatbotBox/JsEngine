import {Component} from "../core/component";

export class ExternallyMoved extends Component {
}

export class MovedOutsidePhysics extends Component {
}

export class MovedByGameCode extends Component {
    static override readonly requires = [MovedOutsidePhysics];
}
