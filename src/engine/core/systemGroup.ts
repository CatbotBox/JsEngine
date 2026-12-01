import {System, SystemCtor} from "./system";
import {RunningList} from "./runningList";

const FIRST_INDEX = 0;
const NOT_FOUND = -1;
const NO_PREDECESSORS = 0;
const NO_SYSTEM_RAN_YET = false;
const CYCLE_ARROW = " -> ";
const NOT_PLACED = false;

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
            this.throwIfOrderedFromOutside(systemInstance);
            this.resolveOrder();
        } catch (error) {
            registered.pop();
            throw error;
        }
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
        this.resolveOrder();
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

    private resolveOrder(): void {
        const members = this._registered;
        const count = members.length;
        const positions = new Map<System, number>();
        const predecessors: number[][] = [];
        const successors: number[][] = [];
        const priorities: number[] = [];
        for (let index = FIRST_INDEX; index < count; index++) {
            positions.set(members[index], index);
            predecessors.push([]);
            successors.push([]);
            priorities.push(members[index].priority());
        }
        const addEdge = (from: number, to: number): void => {
            successors[from].push(to);
            predecessors[to].push(from);
        };
        for (let index = FIRST_INDEX; index < count; index++) {
            const system = members[index];
            for (const ctor of system.updateAfter()) {
                const other = this.memberPositionOrNull(system, ctor, positions);
                if (other !== null) addEdge(other, index);
            }
            for (const ctor of system.updateBefore()) {
                const other = this.memberPositionOrNull(system, ctor, positions);
                if (other !== null) addEdge(index, other);
            }
        }
        const waiting = predecessors.map(list => list.length);
        const placed = new Array<boolean>(count).fill(NOT_PLACED);
        const resolved: System[] = [];
        while (resolved.length < count) {
            let next = NOT_FOUND;
            for (let index = FIRST_INDEX; index < count; index++) {
                if (placed[index] || waiting[index] !== NO_PREDECESSORS) continue;
                if (next === NOT_FOUND || priorities[index] < priorities[next]) next = index;
            }
            if (next === NOT_FOUND) throw new Error(`System order cycle in ${this.constructor.name}: ${this.describeCycle(placed, predecessors)}`);
            placed[next] = true;
            resolved.push(members[next]);
            for (const successor of successors[next]) waiting[successor]--;
        }
        const systems = this._systems;
        systems.length = 0;
        for (const system of resolved) systems.push(system);
    }

    private memberPositionOrNull(system: System, ctor: SystemCtor<System>, positions: ReadonlyMap<System, number>): number | null {
        const other = this.world.tryGetSystem(ctor);
        if (other === undefined) return null;
        const position = positions.get(other);
        if (position !== undefined) return position;
        const otherGroup = this.groupContainingOrNull(other);
        if (otherGroup !== null) throw crossGroupEdgeError(system, this, other, otherGroup);
        return null;
    }

    private throwIfOrderedFromOutside(systemInstance: System): void {
        for (const other of this.world.systems()) {
            if (this._registered.includes(other) || !this.namesSystem(other, systemInstance)) continue;
            const otherGroup = this.groupContainingOrNull(other);
            if (otherGroup !== null) throw crossGroupEdgeError(other, otherGroup, systemInstance, this);
        }
    }

    private namesSystem(system: System, target: System): boolean {
        const world = this.world;
        for (const ctor of system.updateAfter()) if (world.tryGetSystem(ctor) === target) return true;
        for (const ctor of system.updateBefore()) if (world.tryGetSystem(ctor) === target) return true;
        return false;
    }

    private groupContainingOrNull(system: System): SystemGroup | null {
        for (const candidate of this.world.systems()) {
            if (candidate instanceof SystemGroup && candidate._registered.includes(system)) return candidate;
        }
        return null;
    }

    private describeCycle(placed: readonly boolean[], predecessors: readonly number[][]): string {
        const path: number[] = [];
        let current = placed.indexOf(NOT_PLACED);
        while (!path.includes(current)) {
            path.push(current);
            current = predecessors[current].find(predecessor => !placed[predecessor])!;
        }
        const reversed = path.slice(path.indexOf(current)).reverse();
        const start = reversed.indexOf(Math.min(...reversed));
        const cycle = [...reversed.slice(start), ...reversed.slice(FIRST_INDEX, start)];
        cycle.push(cycle[FIRST_INDEX]);
        return cycle.map(index => this._registered[index].constructor.name).join(CYCLE_ARROW);
    }
}

function crossGroupEdgeError(system: System, group: SystemGroup, other: System, otherGroup: SystemGroup): Error {
    return new Error(`${system.constructor.name} in ${group.constructor.name} is ordered against ${other.constructor.name} in ${otherGroup.constructor.name}; update order edges must stay within one group`);
}
