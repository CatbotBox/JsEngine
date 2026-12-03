import {Component} from "@jsengine/engine/core";
import {componentSchema} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {SWARM_CATEGORY} from "../componentConventions";
import {NO_AUGMENT_CHOICE} from "../player/shipComponents";

export class SwarmAugment extends Component {
    public static readonly schema = componentSchema(SwarmAugment, "SwarmAugment")
        .integer("augment").replicated()
        .integer("picks").replicated()
        .integer("offeredAs").replicated()
        .category(SWARM_CATEGORY)
        .build();

    public augment: Int = 0;
    public picks: Int = 0;
    public offeredAs: Int = NO_AUGMENT_CHOICE;
}
