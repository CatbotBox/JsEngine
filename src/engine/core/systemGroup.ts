import {System, SystemCtor} from "./system";
import {RunningList} from "./runningList";
import {resolveOrder, StatedOrder, throwIfOrderedFromOutside} from "./systemOrder";
import type {OrderScope} from "./systemOrder";

const FIRST_INDEX = 0;
const NOT_FOUND = -1;
const NO_SYSTEM_RAN_YET = false;

export abstract class SystemGroup extends System {
    public get systems(): System[] {
        return this._systems;
    }

    private readonly _systems: System[] = [];
    private readonly _registered: System[] = [];
    private readonly _order: System[] = [];
    private _orderChanged = false;
    private _removedWhileUpdating = false;
    private readonly _running: RunningList = new RunningList(this);
    private readonly orderScope: OrderScope = {
        group: this,
        members: this._registered,
        systemOrUndefined: ctor => this.world.tryGetSystem(ctor),
        groupContainingOrNull: system => this.groupContainingOrNull(system),
    };

    public statedOrder(): StatedOrder {
        return new StatedOrder(this.orderScope);
    }

    protected get runningList(): RunningList {
        return this._running;
    }

    protected get order(): readonly System[] {
        return this._order;
    }

    private readonly runsInWalk = (system: System): boolean => system.enabled && system.requirementsMet && this.walksChild(system);

    protected blocksPresentation(): boolean {
        return false;
    }

    public resimulatesTicks(): boolean {
        return false;
    }

    protected updatedByParent(): boolean {
        return true;
    }

    protected walksChild(system: System): boolean {
        return !(system instanceof SystemGroup) || system.updatedByParent();
    }

    public override update(): void {
        if (!this.blocksPresentation()) {
            super.update();
            return;
        }
        const barriers = this.world.presentationBarriers;
        barriers.enter();
        try {
            super.update();
        } finally {
            barriers.exit();
        }
    }

    public onUpdate(): void {
        if (!this._running.walking) this.applyOrderChanges();
        this._running.walk(this.world.presentationBarriers, NO_SYSTEM_RAN_YET);
        this.applyRemovalsLeftByUpdate();
    }

    protected updatingSystems(): boolean {
        return this._running.walking;
    }

    protected applyRemovalsLeftByUpdate(): void {
        if (!this._removedWhileUpdating || this.updatingSystems()) return;
        this._removedWhileUpdating = false;
        this.applyOrderChanges();
    }

    public override destroy(): void {
        for (const system of [...this._systems]) {
            system.destroy();
        }
        super.destroy();
    }

    public onEnable(): void {
        for (const system of this._systems) {
            if (system.enabled) system.onEnable();
        }
    }

    public onDisable(): void {
        for (const system of this._systems) {
            if (system.enabled) system.onDisable();
        }
    }

    public setRunning(system: System, running: boolean): void {
        const list = this.runningListOf(system);
        if (list === undefined) return;
        if (running) list.insert(system, this._order);
        else list.remove(system);
    }

    public joinNow(system: System): void {
        const order = this._order;
        const position = this._systems.indexOf(system);
        if (order.includes(system) || position === NOT_FOUND) return;
        let index = order.length;
        while (index > FIRST_INDEX && !this.resolvesBefore(order[index - 1], position)) index--;
        while (index < order.length && !this._systems.includes(order[index])) index++;
        order.splice(index, 0, system);
        this.joinedNow(system);
    }

    private resolvesBefore(system: System, position: number): boolean {
        const systemPosition = this._systems.indexOf(system);
        return systemPosition !== NOT_FOUND && systemPosition < position;
    }

    protected joinedNow(system: System): void {
        if (this.runsInWalk(system)) this._running.insert(system, this._order);
    }

    protected applyOrderChanges(): void {
        if (!this._orderChanged) return;
        this._orderChanged = false;
        const order = this._order;
        order.length = 0;
        for (const system of this._systems) order.push(system);
        this.rebuildRunning();
    }

    protected runningListOf(system: System): RunningList | undefined {
        return this.walksChild(system) ? this._running : undefined;
    }

    protected rebuildRunning(): void {
        this._running.rebuild(this._order, FIRST_INDEX, this._order.length, this.runsInWalk);
    }

    public addSystem(system: SystemCtor<System>): void {
        const systemInstance = this.world.createSystem(system);
        this.addSystemInstance(systemInstance);
    }

    public addSystemInstance(systemInstance: System): void {
        const registered = this._registered;
        registered.push(systemInstance);
        try {
            throwIfOrderedFromOutside(this.orderScope, systemInstance, this.world.systems());
            this.reorderSystems();
        } catch (error) {
            registered.pop();
            throw error;
        }
        this._orderChanged = true;
    }

    public restoreOrder(previousOrder: readonly SystemCtor<System>[]): void {
        const previousPositions = new Map(previousOrder.map((ctor, index): [SystemCtor<System>, number] => [ctor, index]));
        const afterPreviousMembers = previousOrder.length;
        const previousPositionOf = (system: System): number => previousPositions.get(system.constructor as SystemCtor<System>) ?? afterPreviousMembers;
        this._registered.sort((a, b) => previousPositionOf(a) - previousPositionOf(b));
        this.reorderSystems();
        this._orderChanged = true;
    }

    public removeSystem(system: SystemCtor<System>): void {
        const instance = this.world.tryGetSystem(system)
        if (!instance) throw new Error("Can't remove system instance because it doesnt exist in world");
        this.removeSystemInstance(instance);
    }

    public removeSystemInstance(systemInstance: System): void {
        const index = this._registered.indexOf(systemInstance);
        if (index == NOT_FOUND) throw new Error("Can't remove system instance because it does not exist in System Group");
        this._registered.splice(index, 1);
        this.reorderSystems();
        this._orderChanged = true;
        this.leaveUpdateOrder(systemInstance);
        systemInstance.destroy();
    }

    private leaveUpdateOrder(systemInstance: System): void {
        if (!this.updatingSystems()) {
            this.applyOrderChanges();
            return;
        }
        this.runningListOf(systemInstance)?.remove(systemInstance);
        this._removedWhileUpdating = true;
    }

    private reorderSystems(): void {
        const resolved = resolveOrder(this.orderScope);
        const systems = this._systems;
        systems.length = 0;
        for (const system of resolved) systems.push(system);
    }

    private groupContainingOrNull(system: System): SystemGroup | null {
        for (const candidate of this.world.systems()) {
            if (candidate instanceof SystemGroup && candidate._registered.includes(system)) return candidate;
        }
        return null;
    }
}
