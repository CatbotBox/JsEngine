import {Component} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmGameOverAction = {
    Retry: "retry",
    Title: "title",
} as const;

export type SwarmGameOverAction = typeof SwarmGameOverAction[keyof typeof SwarmGameOverAction];

export class SwarmGameOverButton extends Component {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmGameOverAction = SwarmGameOverAction.Retry;
}
