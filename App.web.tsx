import React from 'react';
import { createLead, getActiveLeads, updateLeadById } from './shared/leadsService';

type Lead = {
  id: string;
  name: string;
  phone: string;
  status: 'New' | 'Needs Callback' | 'Contacted' | 'Closed';
};

const STATUS_OPTIONS: Lead['status'][] = ['New', 'Needs Callback', 'Contacted', 'Closed'];

export default function WebApp() {
  const [view, setView] = React.useState<'queue' | 'add'>('queue');
  const [leads, setLeads] = React.useState<Lead[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [message, setMessage] = React.useState('');
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const loadLeads = React.useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      const { data, error } = await getActiveLeads();
      if (error) {
        setMessage(error.message);
        return;
      }
      const rows = ((data ?? []) as Lead[]).sort((a, b) => {
        // Keep same active queue ordering as mobile.
        const aPos = (a as unknown as { queue_position?: number | null }).queue_position ?? Number.MAX_SAFE_INTEGER;
        const bPos = (b as unknown as { queue_position?: number | null }).queue_position ?? Number.MAX_SAFE_INTEGER;
        return aPos - bPos;
      });
      setLeads(rows);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Failed to load leads');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLeads();
  }, [loadLeads]);

  const onCreateLead = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!phone.trim()) {
      setMessage('Phone is required');
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const payload = {
        name: name.trim() || 'Unknown',
        phone: phone.trim(),
      };
      const { error } = await createLead(payload);
      if (error) {
        setMessage(error.message);
        return;
      }
      setName('');
      setPhone('');
      setView('queue');
      await loadLeads();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Failed to create lead');
    } finally {
      setSubmitting(false);
    }
  };

  const onStatusChange = async (leadId: string, status: Lead['status']) => {
    setMessage('');
    const { error } = await updateLeadById(leadId, { status });
    if (error) {
      setMessage(error.message);
      return;
    }
    await loadLeads();
  };

  const onComplete = async (leadId: string) => {
    setMessage('');
    const { error } = await updateLeadById(leadId, { status: 'Closed' });
    if (error) {
      setMessage(error.message);
      return;
    }
    await loadLeads();
  };

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', padding: 20, maxWidth: 980, margin: '0 auto' }}>
      <h1 style={{ marginBottom: 12 }}>LeadTree Desktop</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button onClick={() => setView('queue')}>Lead Queue</button>
        <button onClick={() => setView('add')}>Add Lead</button>
        <button onClick={() => void loadLeads()}>Refresh</button>
      </div>

      {message ? <div style={{ marginBottom: 12, color: '#b91c1c' }}>{message}</div> : null}

      {view === 'queue' ? (
        loading ? (
          <div>Loading leads...</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #ddd', padding: 8 }}>Name</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #ddd', padding: 8 }}>Phone</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #ddd', padding: 8 }}>Status</th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #ddd', padding: 8 }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead.id}>
                  <td style={{ borderBottom: '1px solid #eee', padding: 8 }}>{lead.name}</td>
                  <td style={{ borderBottom: '1px solid #eee', padding: 8 }}>{lead.phone}</td>
                  <td style={{ borderBottom: '1px solid #eee', padding: 8 }}>
                    <select
                      value={lead.status}
                      onChange={(e) => void onStatusChange(lead.id, e.target.value as Lead['status'])}
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td style={{ borderBottom: '1px solid #eee', padding: 8 }}>
                    <button onClick={() => void onComplete(lead.id)}>Complete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : (
        <form onSubmit={onCreateLead} style={{ display: 'grid', gap: 10, maxWidth: 420 }}>
          <label>
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Unknown"
              style={{ display: 'block', width: '100%', marginTop: 4 }}
            />
          </label>
          <label>
            Phone
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Required"
              style={{ display: 'block', width: '100%', marginTop: 4 }}
            />
          </label>
          <button type="submit" disabled={submitting}>
            {submitting ? 'Saving...' : 'Save Lead'}
          </button>
        </form>
      )}
    </div>
  );
}
