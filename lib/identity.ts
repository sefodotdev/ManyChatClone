import { backend } from "./backend";
export type IdentityWorkspace = {
  id: string;
  slug: string;
  name: string;
  channel?: {
    id: string;
    name: string;
    platform: "facebook" | "instagram";
    pictureUrl?: string;
  };
};
export async function identityWorkspaces(): Promise<IdentityWorkspace[]> {
  return (await backend("identity")).items;
}
