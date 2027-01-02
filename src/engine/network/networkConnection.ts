import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";

export const NO_NETWORK_CONNECTION_ID = 0;
export const NO_NETWORK_SESSION = 0;

export class NetworkConnection extends Component {
    public constructor(public id: Int = NO_NETWORK_CONNECTION_ID) {
        super();
    }
}
