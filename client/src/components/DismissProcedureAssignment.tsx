import { useState } from 'react';
import { isAxiosError } from 'axios';
import api from '../api/axios';

export const procedureReviewQueueChanged = 'procedure-review-queue-changed';

export default function DismissProcedureAssignment({ logId, onDismissed }: {
  logId: string;
  onDismissed: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dismiss = async () => {
    if (busy || !window.confirm('Dismiss this assignment? The resident who submitted it will be notified.')) return;
    setBusy(true);
    setError('');

    try {
      await api.post(`/logs/${logId}/dismiss-assignment`);
      onDismissed(logId);
      window.dispatchEvent(new Event(procedureReviewQueueChanged));
    } catch (error) {
      setError(isAxiosError(error) ? error.response?.data?.error ?? 'Could not dismiss the assignment.' : 'Could not dismiss the assignment.');
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" disabled={busy} onClick={dismiss}
        className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50">
        {busy ? 'Dismissing…' : 'Dismiss assignment'}
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </>
  );
}
