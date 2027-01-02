import {Ease, ease} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {itemKindsOf, NO_KIND_INDEX, ShownWornItems} from "@jsengine/engine/items";
import {turnedPicture} from "@jsengine/engine/particles";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, Parent} from "@jsengine/engine/translation";
import {JobLook, JobsConfig} from "../../../generated/resources";
import type {ToolPose, ToolPoses} from "../../../generated/resources";
import {DiggerFacing, GroundTool} from "../../diggers/diggerComponents";
import {WorkSpots} from "../workSpots";
import {GlintChase, NO_HEAP, Strike, Worker} from "../jobComponents";
import {jobOf} from "../jobList";
import {HeldTool, WorkLook} from "./lookComponents";
import {StrikeEffectsSystem} from "./strikeEffectsSystem";

const TOOL_ROWS = {read: {parent: Parent}, write: {sprite: Sprite, position: LocalPosition}};
const HIDDEN = 0;
const SHOWN = 1;
const WHOLE = 1;
const UPRIGHT_RAD = 0;
const FULL_TURN_RAD = 2 * Math.PI;
const RAD_PER_DEGREE = Math.PI / 180;

function poseFor(poses: ToolPoses, facing: DiggerFacing): ToolPose {
    switch (facing) {
        case DiggerFacing.Down:
            return poses.down;
        case DiggerFacing.Up:
            return poses.up;
        case DiggerFacing.Left:
            return poses.left;
        case DiggerFacing.Right:
            return poses.right;
    }
}

function raisedFrom(aimsRad: number, raisedDegrees: number): number {
    return aimsRad + (shortestTurn(aimsRad, UPRIGHT_RAD) < 0 ? -raisedDegrees : raisedDegrees) * RAD_PER_DEGREE;
}

function shortestTurn(fromRad: number, toRad: number): number {
    return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad)) % FULL_TURN_RAD;
}

export class HeldToolSystem extends System {
    private readonly _tools = this.createEntityQuery([HeldTool, Parent, Sprite, LocalPosition]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [StrikeEffectsSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._tools);
    }

    public onUpdate(): void {
        const entities = this.entityManager, kinds = itemKindsOf(this.world), heaps = this.world.resources.getOrCreate(WorkSpots), config = this.world.resources.get(JobsConfig), {tool} = this.world.resources.get(JobLook);
        this._tools.stream(TOOL_ROWS).consume(({parent: {entity}, sprite, position}) => {
            const worker = entities.getComponent<Worker>(entity, Worker), strike = entities.getComponent<Strike>(entity, Strike), look = entities.getComponent<WorkLook>(entity, WorkLook);
            const digger = entities.getComponent<GroundTool>(entity, GroundTool), at = entities.getComponent<LocalPosition>(entity, LocalPosition);
            if (worker === undefined || strike === undefined || look === undefined || digger === undefined || at === undefined) return Unchanged;
            const picture = kinds.kinds[entities.getComponent<ShownWornItems>(entity, ShownWornItems)?.place0 ?? NO_KIND_INDEX]?.picture ?? jobOf(config, worker.job)?.picture;
            sprite.opacity = picture === undefined ? HIDDEN : SHOWN;
            const {handX, handY, leansDegrees, depth} = poseFor(tool.poses, digger.facing), heap = heaps.numbered(entities.getComponent<GlintChase>(entity, GlintChase)?.heap ?? NO_HEAP);
            const aimsRad = Math.atan2(strike.x - at.x - handX, at.y + handY - strike.y), back = Math.min(WHOLE, Math.max(HIDDEN, look.sinceStrikeMs - tool.staysMs) / tool.returnsMs);
            const restsRad = heap === undefined ? leansDegrees * RAD_PER_DEGREE : raisedFrom(Math.atan2(heap.x - at.x - handX, at.y + handY - heap.y), tool.raisedDegrees);
            const turnedRad = aimsRad + shortestTurn(aimsRad, restsRad) * ease(Ease.SineInOut, back), reach = tool.gripUnits + tool.lungeUnits * (WHOLE - back);
            position.x = handX + Math.sin(turnedRad) * reach;
            position.y = handY - Math.cos(turnedRad) * reach;
            position.z = depth;
            if (picture !== undefined) sprite.image = turnedPicture(picture, turnedRad);
            return undefined;
        });
    }
}
