import type {EditorEntitySystem, EditorRequest, EditorResult, EditorSystemDetails, EditorSystemNode} from "../editorProtocol";
import {EditorRequestError} from "./editorClient";
import {FakeEditorWorld} from "./fakeEditorWorld";

const NO_NAMES: readonly string[] = [];

export class FakeSystemsEditorWorld extends FakeEditorWorld {
    public systems: readonly EditorSystemNode[] = [];
    public entitySystems: readonly EditorEntitySystem[] = [];
    public readonly systemDetails = new Map<string, EditorSystemDetails>();

    protected override answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "listSystems":
                return {systems: this.systems};
            case "getSystem":
                return this.systemDetails.get(request.name) ?? this.systemDetailsOf(request.name);
            case "getEntitySystems":
                return {systems: this.entitySystems};
            default:
                return super.answer(request);
        }
    }

    private systemDetailsOf(name: string): EditorSystemDetails {
        const node = this.systems.find(candidate => candidate.name === name);
        if (node === undefined) throw new EditorRequestError("getSystem", `No system ${name} in this world`);
        const {name: nodeName, isGroup, enabled, running, suspendedWhileEditing} = node;
        return {name: nodeName, isGroup, enabled, running, suspendedWhileEditing, groupPath: NO_NAMES, updateAfter: NO_NAMES, updateBefore: NO_NAMES, updateLast: false, accessRecorded: false, orderChecked: true, unordered: [], queries: []};
    }
}
