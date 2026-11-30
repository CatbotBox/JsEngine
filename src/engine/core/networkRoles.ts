export const NetworkRoles = {Client: 1, Server: 2, ClientAndServer: 3} as const;

export type NetworkRoles = typeof NetworkRoles[keyof typeof NetworkRoles];

const NO_ROLES = 0;

export function rolesOverlap(a: NetworkRoles, b: NetworkRoles): boolean {
    return (a & b) !== NO_ROLES;
}
