import type { User } from 'firebase/auth';
import { ADMIN_BOOTSTRAP_EMAIL } from '../lib/firebase';
import {
  exportAuthVaultApi,
  restoreAuthVaultApi,
  type AuthUserBackup,
  type AuthVaultSnapshot,
  type RightsProfileBackup,
} from '../services/authApi';
import {
  getAuthVaultFromFirestore,
  syncAuthVaultToFirestore,
} from '../services/firestore';

export interface AuthVaultSyncSummary {
  restoredSuperuser: boolean;
  restoredUsers: number;
  restoredProfiles: number;
  backedUpSuperuser: boolean;
  backedUpUsers: number;
  backedUpProfiles: number;
  totalCloudAccounts: number;
  hasSuperuserInCloud: boolean;
}

function samePermissions(a?: string[], b?: string[]): boolean {
  const listA = Array.isArray(a) ? [...a].sort() : [];
  const listB = Array.isArray(b) ? [...b].sort() : [];
  if (listA.length !== listB.length) return false;
  return listA.every((item, idx) => item === listB[idx]);
}

function userDiffers(a: AuthUserBackup, b: AuthUserBackup): boolean {
  return (
    a.username !== b.username ||
    a.email !== b.email ||
    a.fullName !== b.fullName ||
    a.role !== b.role ||
    a.passwordHash !== b.passwordHash ||
    a.salt !== b.salt ||
    a.active !== b.active ||
    (a.rightsProfileName || '') !== (b.rightsProfileName || '') ||
    !samePermissions(a.permissions, b.permissions)
  );
}

function profileDiffers(a: RightsProfileBackup, b: RightsProfileBackup): boolean {
  return (
    a.name !== b.name ||
    a.description !== b.description ||
    !samePermissions(a.permissions, b.permissions)
  );
}

export function isVerifiedOwnerUser(user: User | null | undefined): user is User {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()
  );
}

/**
 * Two-way owner-only sync between the server auth vault (.data/offside.db)
 * and Cloud Firestore (/adminAuthVault).
 *
 * - Restores missing superuser, staff/customer accounts (scrypt hashes + salts),
 *   and custom rights profiles into the server after a redeploy.
 * - Backs up any new or updated accounts/passwords/rights from the server to Firestore.
 */
export async function runOwnerAuthVaultSync(
  firebaseUser: User
): Promise<AuthVaultSyncSummary> {
  if (!isVerifiedOwnerUser(firebaseUser)) {
    throw new Error(`Sign in with the verified owner Google account (${ADMIN_BOOTSTRAP_EMAIL}).`);
  }

  const idToken = await firebaseUser.getIdToken();
  const [serverSnap, cloudSnap] = await Promise.all([
    exportAuthVaultApi(idToken),
    getAuthVaultFromFirestore(),
  ]);

  let restoredSuperuser = false;
  let restoredUsers = 0;
  let restoredProfiles = 0;

  // 1. Restore missing records from Firestore into the server vault
  const needSuper = Boolean(cloudSnap.superuser && !serverSnap.superuser);
  const serverUserIds = new Set(serverSnap.users.map((u) => u.id));
  const serverUserEmails = new Set(serverSnap.users.map((u) => u.email.toLowerCase()));
  const serverUsernames = new Set(serverSnap.users.map((u) => u.username.toLowerCase()));
  const missingUsers = cloudSnap.users.filter(
    (u) =>
      !serverUserIds.has(u.id) &&
      !serverUserEmails.has(u.email.toLowerCase()) &&
      !serverUsernames.has(u.username.toLowerCase())
  );

  const serverProfileIds = new Set(serverSnap.rightsProfiles.map((p) => p.id));
  const serverProfileNames = new Set(serverSnap.rightsProfiles.map((p) => p.name.toLowerCase()));
  const missingProfiles = cloudSnap.rightsProfiles.filter(
    (p) => !serverProfileIds.has(p.id) && !serverProfileNames.has(p.name.toLowerCase())
  );

  if (needSuper || missingUsers.length > 0 || missingProfiles.length > 0) {
    const restoreRes = await restoreAuthVaultApi(idToken, {
      superuser: needSuper ? cloudSnap.superuser : null,
      users: missingUsers,
      rightsProfiles: missingProfiles,
    });
    restoredSuperuser = restoreRes.restoredSuperuser;
    restoredUsers = restoreRes.restoredUsers;
    restoredProfiles = restoreRes.restoredProfiles;
  }

  // 2. Back up any new or updated server records into Cloud Firestore
  const cloudSuper = cloudSnap.superuser;
  const serverSuper = serverSnap.superuser;
  const shouldBackupSuper = Boolean(
    serverSuper &&
      (!cloudSuper ||
        cloudSuper.id !== serverSuper.id ||
        cloudSuper.username !== serverSuper.username ||
        cloudSuper.email !== serverSuper.email ||
        cloudSuper.fullName !== serverSuper.fullName ||
        cloudSuper.passwordHash !== serverSuper.passwordHash ||
        cloudSuper.salt !== serverSuper.salt ||
        cloudSuper.active !== serverSuper.active)
  );

  const cloudUsersById = new Map(cloudSnap.users.map((u) => [u.id, u]));
  const usersToBackup = serverSnap.users.filter((u) => {
    const existing = cloudUsersById.get(u.id);
    return !existing || userDiffers(u, existing);
  });

  const cloudProfilesById = new Map(cloudSnap.rightsProfiles.map((p) => [p.id, p]));
  const profilesToBackup = serverSnap.rightsProfiles.filter((p) => {
    const existing = cloudProfilesById.get(p.id);
    return !existing || profileDiffers(p, existing);
  });

  const toWrite: AuthVaultSnapshot = {
    superuser: shouldBackupSuper ? serverSuper : null,
    users: usersToBackup,
    rightsProfiles: profilesToBackup,
  };

  if (toWrite.superuser || toWrite.users.length > 0 || toWrite.rightsProfiles.length > 0) {
    await syncAuthVaultToFirestore(toWrite);
  }

  const finalUserIds = new Set([
    ...cloudSnap.users.map((u) => u.id),
    ...serverSnap.users.map((u) => u.id),
  ]);
  const hasSuperuserInCloud = Boolean(cloudSnap.superuser || serverSnap.superuser);

  return {
    restoredSuperuser,
    restoredUsers,
    restoredProfiles,
    backedUpSuperuser: shouldBackupSuper,
    backedUpUsers: usersToBackup.length,
    backedUpProfiles: profilesToBackup.length,
    totalCloudAccounts: finalUserIds.size + (hasSuperuserInCloud ? 1 : 0),
    hasSuperuserInCloud,
  };
}
