type ProfileAccount = {
  firstName?: string | null;
  lastName?: string | null;
  imageUrl?: string | null;
  verification?: { status: string | null } | null;
};

type ProfileUser = {
  fullName?: string | null;
  username?: string | null;
  primaryEmailAddress?: { emailAddress: string } | null;
  hasImage: boolean;
  imageUrl: string;
  externalAccounts: ProfileAccount[];
};

export function accountProfile(user?: ProfileUser | null) {
  const accounts =
    user?.externalAccounts.filter(
      (account) => account.verification?.status === "verified",
    ) ?? [];
  const externalName = accounts
    .map((account) =>
      [account.firstName, account.lastName].filter(Boolean).join(" ").trim(),
    )
    .find(Boolean);
  return {
    name:
      user?.fullName ||
      externalName ||
      user?.username ||
      user?.primaryEmailAddress?.emailAddress ||
      "My profile",
    // Clerk's imageUrl also contains its generated avatar. Prefer an actual
    // uploaded/OAuth photo, then a verified linked account, then that avatar.
    pictures: [
      ...new Set(
        [
          user?.hasImage ? user.imageUrl : undefined,
          ...accounts.map((account) => account.imageUrl),
          user?.imageUrl,
        ].filter((url): url is string => Boolean(url)),
      ),
    ],
  };
}
