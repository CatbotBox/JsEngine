import {SystemGroup} from "./systemGroup";
import {System} from "./system";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {RunningList} from "./runningList";

const FIRST_INDEX = 0;
const NO_SYSTEM_RAN_YET = false;

export class RootSystemGroup extends SystemGroup {
    private readonly _runningAfterSlot: RunningList = new RunningList(this);
    private readonly _presentationGroups: PresentationSystemGroup[] = [];
    private _simulating = false;
    private _presenting = false;
    private _leftForAfterUpdate: (() => void) | undefined;
    private readonly runsInSimulation = (system: System): boolean =>
        !(system instanceof PresentationSystemGroup) && system.enabled && system.requirementsMet && this.walksChild(system);

    override removeSystemInstance(systemInstance: System): void {
        if (systemInstance === this) return;
        super.removeSystemInstance(systemInstance);
    }

    public override onUpdate(): void {
        const barriers = this.world.presentationBarriers;
        this.beginSimulation();
        try {
            const ranBeforeSlot = this.runningList.walk(barriers, NO_SYSTEM_RAN_YET);
            this.presentGroups();
            this._runningAfterSlot.walk(barriers, ranBeforeSlot);
        } finally {
            this._simulating = false;
        }
        this.applyRemovalsLeftByUpdate();
    }

    public updateSimulation(): void {
        if (!this.enabled) return;
        const barriers = this.world.presentationBarriers;
        this.beginSimulation();
        try {
            const ranAfterSlot = this._runningAfterSlot.walk(barriers, NO_SYSTEM_RAN_YET);
            this.runningList.walk(barriers, ranAfterSlot);
        } finally {
            this._simulating = false;
        }
        this.applyRemovalsLeftByUpdate();
    }

    public updatePresentation(): void {
        if (!this.enabled) return;
        if (!this._simulating) this.applyOrderChanges();
        this.presentGroups();
        this.applyRemovalsLeftByUpdate();
    }

    public afterUpdate(action: () => void): void {
        if (this.updatingSystems()) this._leftForAfterUpdate = action;
        else action();
    }

    protected override applyRemovalsLeftByUpdate(): void {
        super.applyRemovalsLeftByUpdate();
        const action = this._leftForAfterUpdate;
        if (action === undefined || this.updatingSystems()) return;
        this._leftForAfterUpdate = undefined;
        action();
    }

    protected override updatingSystems(): boolean {
        return this._simulating || this._presenting;
    }

    protected override runningListOf(system: System): RunningList | undefined {
        if (system instanceof PresentationSystemGroup || !this.walksChild(system)) return undefined;
        return this.isBeforePresentationSlot(system) ? this.runningList : this._runningAfterSlot;
    }

    protected override rebuildRunning(): void {
        const order = this.order;
        const groups = this._presentationGroups;
        groups.length = 0;
        for (const system of order) {
            if (system instanceof PresentationSystemGroup) groups.push(system);
        }
        const firstGroup = groups[FIRST_INDEX];
        const slot = firstGroup === undefined ? order.length : order.indexOf(firstGroup);
        this.runningList.rebuild(order, FIRST_INDEX, slot, this.runsInSimulation);
        this._runningAfterSlot.rebuild(order, slot + 1, order.length, this.runsInSimulation);
    }

    protected override joinedNow(system: System): void {
        if (system instanceof PresentationSystemGroup) {
            this.rebuildRunning();
            return;
        }
        if (this.runsInSimulation(system)) this.runningListOf(system)!.insert(system, this.order);
    }

    private beginSimulation(): void {
        if (this._simulating) throw new Error(`${this.constructor.name} was updated again while it was updating its systems`);
        this.applyOrderChanges();
        this._simulating = true;
    }

    private presentGroups(): void {
        const groups = this._presentationGroups;
        const barriers = this.world.presentationBarriers;
        const wasPresenting = this._presenting;
        barriers.enter();
        this._presenting = true;
        try {
            for (let index = FIRST_INDEX; index < groups.length; index++) groups[index].update();
        } finally {
            this._presenting = wasPresenting;
            barriers.exit();
        }
    }

    private isBeforePresentationSlot(system: System): boolean {
        const slot = this._presentationGroups[FIRST_INDEX];
        const order = this.order;
        for (let index = FIRST_INDEX; index < order.length; index++) {
            const other = order[index];
            if (other === system) return true;
            if (other === slot) return false;
        }
        return false;
    }
}
