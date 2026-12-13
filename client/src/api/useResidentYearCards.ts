import { useEffect, useState } from 'react';
import api from './axios';
import { useAuthStore } from '../store/authStore';

interface ResidentCard {
  id: string;
  name: string;
  profilePicture: string | null;
  avgProcedureRating: number;
  avgPresentationRating: number;
  totalProcedures: number;
  pendingProcedures: number;
  totalPresentations: number;
  ratedLogs: number;
  pendingReviews: number;
  is_chief_resident: boolean;
  yearProgress: {
    year: number;
    overallProgress: number;
    totalRequired: number;
    totalAchieved: number;
  };
}

type Cohorts = Record<number, ResidentCard[]>;
type ResidentPhoto = Pick<ResidentCard, 'id' | 'profilePicture'>;

const cacheLifetime = 60_000;
let cache: { token: string; startedAt: number; request: Promise<Cohorts>; cards?: Cohorts } | undefined;

export function preloadResidentYearCards(token: string | null): Promise<Cohorts> | undefined {
  if (!token) {
    cache = undefined;
    return;
  }
  if (cache?.token === token && Date.now() - cache.startedAt < cacheLifetime) {
    return cache.request;
  }

  const request = api.get<ResidentCard[]>('/analytics/supervisor/residents', {
    params: { year: 'all' },
  }).then(({ data }) => {
    const cards: Cohorts = { 1: [], 2: [], 3: [], 4: [] };
    for (const resident of data) cards[resident.yearProgress.year].push(resident);
    if (cache?.request === request) cache.cards = cards;
    return cards;
  }).catch(error => {
    if (cache?.request === request) cache = undefined;
    throw error;
  });
  cache = { token, request, startedAt: Date.now() };
  return request;
}

export function useResidentYearCards() {
  const token = useAuthStore(state => state.token);
  const [selectedYear, selectYear] = useState<number | null>(null);
  const [result, setResult] = useState<{ token: string; cards: Cohorts }>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [photos, setPhotos] = useState<Record<number, Record<string, string | null>>>({});
  const cards = (result?.token === token ? result?.cards : undefined) ??
    (cache?.token === token ? cache?.cards : undefined);
  const cohort = selectedYear === null ? undefined : cards?.[selectedYear];
  const yearPhotos = selectedYear === null ? undefined : photos[selectedYear];

  useEffect(() => {
    if (!token) return;
    let active = true;
    preloadResidentYearCards(token)?.then(cards => {
      if (active) setResult({ token, cards });
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [token, attempt]);

  useEffect(() => {
    if (selectedYear === null || !cohort?.length || yearPhotos) return;
    const controller = new AbortController();
    api.get<ResidentPhoto[]>('/analytics/supervisor/residents/photos', {
      params: { year: selectedYear },
      signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const byId = Object.fromEntries(data.map(photo => [photo.id, photo.profilePicture]));
      setPhotos(previous => ({ ...previous, [selectedYear]: byId }));
    }).catch(() => {});
    return () => controller.abort();
  }, [selectedYear, cohort, yearPhotos]);

  return {
    selectedYear,
    residents: cohort?.map(resident => ({
      ...resident,
      profilePicture: yearPhotos?.[resident.id] ?? resident.profilePicture,
    })) ?? [],
    loading: !cards && !failed,
    error: !cards && failed,
    selectYear: (year: number) => {
      selectYear(year);
      if (failed) {
        setFailed(false);
        retry(previous => previous + 1);
      }
    },
  };
}
