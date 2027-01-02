import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {MMO_CATEGORY} from "../land/groundComponents";

const FIRST = 0;
const NOTHING = 0;
const NOT_HELD = false;

export class Station extends Component {
    public static readonly category = MMO_CATEGORY;

    public kind = "";
}

export class CraftWork extends Component {
    public static readonly schema = componentSchema(CraftWork, "CraftWork")
        .integer("recipe").replicated()
        .integer("done").replicated()
        .boolean("wasChoosing").replicated()
        .category(MMO_CATEGORY)
        .build();

    public recipe: Int = FIRST;
    public done: Int = NOTHING;
    public wasChoosing = NOT_HELD;
}

export class WornEffects extends Component {
    public static readonly schema = componentSchema(WornEffects, "WornEffects").integer("pacePercent").replicated().category(MMO_CATEGORY).build();

    public pacePercent: Int = NOTHING;
}
