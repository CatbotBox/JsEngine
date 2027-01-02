import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";
import {NO_KIND_INDEX} from "./itemKinds";

export class ShownItem extends Component {
    public kindIndex: Int = NO_KIND_INDEX;
    public count: Int = 0;
}

export class ShownWornItems extends Component {
    public place0: Int = NO_KIND_INDEX;
    public place1: Int = NO_KIND_INDEX;
    public place2: Int = NO_KIND_INDEX;
    public place3: Int = NO_KIND_INDEX;
    public place4: Int = NO_KIND_INDEX;
    public place5: Int = NO_KIND_INDEX;
    public place6: Int = NO_KIND_INDEX;
    public place7: Int = NO_KIND_INDEX;
}

export const SHOWN_PLACES = ["place0", "place1", "place2", "place3", "place4", "place5", "place6", "place7"] as const;
