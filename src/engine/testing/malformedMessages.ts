import {MalformedNetworkMessageError} from "../network/networkMessages";
import {expect} from "./harness";

export function malformedMessageOf(action: () => unknown): string {
    try {
        action();
    } catch (error) {
        expect(error).toBeInstanceOf(MalformedNetworkMessageError);
        return (error as Error).message;
    }
    return "(no error)";
}
