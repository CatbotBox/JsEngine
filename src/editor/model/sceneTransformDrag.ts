import type {EditorViewInfo} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import {LatestOnly} from "./latestOnly";
import {gizmoOrigin, selectionRotationOf} from "./sceneGizmos";
import type {SceneGizmoHandle, SceneGizmoState} from "./sceneGizmos";
import {transformChanges, transformLabelOf} from "./sceneTransformChanges";
import type {TransformDragState} from "./sceneTransformChanges";
import {prepareTransformTargets} from "./sceneTransformTargets";
import type {TransformTarget} from "./sceneTransformTargets";
import {isWorldAxis, twistRadians} from "./transformMath";
import {isInFront, overlayPointOf, projectPoint, viewAxisOf} from "./viewProjection";
import type {OverlayScale, ScreenPoint} from "./viewProjection";

export interface SceneTransformStart {
    readonly handle: SceneGizmoHandle;
    readonly start: ScreenPoint;
    readonly info: EditorViewInfo;
    readonly scale: OverlayScale;
    readonly snapping: boolean;
    readonly gizmo: SceneGizmoState;
    readonly handleLength: number;
}

const COALESCE_PREFIX = "gizmo:";
const UNIT_DEPTH = 1;

let nextDragId = 1;

export class SceneTransformDrag {
    private readonly key = `${COALESCE_PREFIX}${nextDragId++}`;
    private readonly sender = new LatestOnly();
    private targets: readonly TransformTarget[] | undefined;
    private released = false;

    private constructor(private readonly workspace: EditorWorkspace, private state: TransformDragState) {
    }

    public static start(workspace: EditorWorkspace, start: SceneTransformStart, failed: (drag: SceneTransformDrag, error: unknown) => void): SceneTransformDrag | undefined {
        const {info, scale, handle} = start;
        const worldOrigin = gizmoOrigin(info, start.gizmo);
        if (worldOrigin === undefined || workspace.refusedForGuest()) return undefined;
        const projected = projectPoint(info.worldToScreen, worldOrigin);
        const viewAxis = viewAxisOf(info);
        const drag = new SceneTransformDrag(workspace, {
            handle,
            start: start.start,
            current: start.start,
            origin: overlayPointOf(scale, projected),
            worldOrigin,
            startTwist: isWorldAxis(viewAxis) ? twistRadians(selectionRotationOf(info, start.gizmo), viewAxis) : undefined,
            depth: isInFront(projected) ? projected.w : UNIT_DEPTH,
            info,
            scale,
            snapping: start.snapping,
            handleLength: start.handleLength,
        });
        void prepareTransformTargets(workspace, handle, drag.key).then(targets => {
            drag.targets = targets;
            drag.apply();
            if (drag.released) drag.end();
        }, error => failed(drag, error));
        return drag;
    }

    public get handle(): SceneGizmoHandle {
        return this.state.handle;
    }

    public update(point: ScreenPoint, snapping: boolean): void {
        this.state = {...this.state, current: point, snapping};
        if (this.targets !== undefined) this.apply();
    }

    public finish(): void {
        this.released = true;
        if (this.targets !== undefined) this.end();
    }

    private end(): void {
        this.sender.whenDrained(() => this.workspace.endGesture(this.key));
    }

    private apply(): void {
        const targets = this.targets;
        if (targets === undefined || targets.length === 0) return;
        const changes = transformChanges(this.state, targets, this.workspace.snapSteps);
        if (changes.length === 0) return;
        this.sender.run(() => this.workspace.setFields(changes, transformLabelOf(this.state.handle), this.key));
    }
}
