import {MenuButtonComponent} from "@jsengine/engine/ui/gameMenu";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmGameOverAction = {
    Retry: "retry",
    Title: "title",
    EnterName: "enterName",
} as const;

export type SwarmGameOverAction = typeof SwarmGameOverAction[keyof typeof SwarmGameOverAction];

export class SwarmGameOverButton extends MenuButtonComponent {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmGameOverAction = SwarmGameOverAction.Retry;
}
