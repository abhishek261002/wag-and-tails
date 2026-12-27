import { useCached, warmCached } from '@wag/ui-mobile';
import { wagApi } from './api';

/** What the pages show of the partner. Only this much is kept on the phone, never the whole record. */
export interface MyProfile {
  name: string;
  city: string | null;
  modes: string[];
  rating: number;
  reviewCount: number;
  completedJobs: number;
  since: string | null;
  status: string;
  isOnline: boolean;
}

export const fetchProfile = async (): Promise<MyProfile> => {
  const p: any = await wagApi.partner.getProfile();
  return {
    name: p?.user?.profile ? `${p.user.profile.firstName} ${p.user.profile.lastName}`.trim() : 'Partner',
    city: p?.city ?? null,
    modes: p?.modes ?? [],
    rating: Number(p?.rating ?? 0),
    reviewCount: Number(p?.reviewCount ?? 0),
    completedJobs: Number(p?.completedJobs ?? 0),
    since: p?.approvedAt ?? p?.createdAt ?? null,
    status: p?.status ?? '',
    isOnline: !!p?.isOnline,
  };
};

export const useProfile = () => useCached<MyProfile>('profile', fetchProfile, { persist: true });
export const warmProfile = () => warmCached('profile', fetchProfile, true);
export const fetchAadhaarDone = () => wagApi.partner.aadhaarStatus().then((a) => ({ done: a.done }));
