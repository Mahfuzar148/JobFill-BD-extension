import { requireProfileOwner } from '../../cloud/firebase-profile-access';

export const activeCandidateKey = 'jobfill_active_profile_id';

export async function activeCandidateId(): Promise<string | undefined> {
  if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
    await requireProfileOwner();
    const state = await chrome.storage.local.get(activeCandidateKey);
    const id = state?.[activeCandidateKey];
    return typeof id === 'string' && id ? id : undefined;
  }
  if (typeof localStorage === 'undefined') return;
  const raw = localStorage.getItem(activeCandidateKey);
  if (!raw) return;
  try {
    const id = JSON.parse(raw);
    return typeof id === 'string' ? id : undefined;
  } catch { return raw; }
}

export function candidateKey(id: string, profileId?: string) {
  return profileId ? 'candidate:' + JSON.stringify([profileId, id]) : id;
}
