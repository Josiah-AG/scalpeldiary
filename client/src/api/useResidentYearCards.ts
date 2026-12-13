import { useEffect, useState } from 'react';
import api from './axios';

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
  is_chief_resident: boolean;
  yearProgress?: {
    year: number;
    overallProgress: number;
    totalRequired: number;
    totalAchieved: number;
  };
}

export function useResidentYearCards() {
  const [selection, select] = useState<{ year: number } | null>(null);
  const [cards, setCards] = useState<Partial<Record<number, ResidentCard[]>>>({});
  const [failed, setFailed] = useState<typeof selection>(null);
  const selectedYear = selection?.year ?? null;
  const residents = selectedYear === null ? undefined : cards[selectedYear];

  useEffect(() => {
    if (!selection || residents) return;

    const controller = new AbortController();
    const { year } = selection;
    api.get<ResidentCard[]>('/analytics/supervisor/residents', {
      params: { year },
      signal: controller.signal,
    }).then(({ data }) => {
      if (!controller.signal.aborted) setCards(previous => ({ ...previous, [year]: data }));
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(selection);
    });
    return () => controller.abort();
  }, [selection, residents]);

  const error = failed !== null && failed === selection;
  return {
    selectedYear,
    residents: residents ?? [],
    loading: selectedYear !== null && !residents && !error,
    error,
    selectYear: (year: number) => select({ year }),
  };
}
