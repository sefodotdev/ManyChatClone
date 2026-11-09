import { backend } from "./backend";
export type IdentityWorkspace = { id: string; slug: string; name: string };
export async function identityWorkspaces(
  _userId: string,
): Promise<IdentityWorkspace[]> {
  return (await backend("identity")).items;
}
