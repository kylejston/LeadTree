import React from 'react';
import { createLead, getAllLeads, updateLeadById } from './shared/leadsService';

type Lead = {
  id: string;
  name: string;
  phone: string;
  status: 'New' | 'Needs Callback' | 'Contacted' | 'Closed';
  created_at?: string | null;
  queue_position?: number | null;
};

const STATUS_OPTIONS: Lead['status'][] = ['New', 'Needs Callback', 'Contacted', 'Closed'];
const baseTableCellStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '12px 14px',
  fontSize: 14,
  color: '#111827',
  borderBottom: '1px solid #E5E7EB',
  verticalAlign: 'middle',
};
const tableHeaderCellStyle: React.CSSProperties = {
  ...baseTableCellStyle,
  fontSize: 12,
  fontWeight: 700,
  color: '#374151',
  textTransform: 'uppercase',
  letterSpacing: 0.3,
  borderBottom: '1px solid #D1D5DB',
  backgroundColor: '#F9FAFB',
};
const sectionCardStyle: React.CSSProperties = {
  border: '1px solid #E5E7EB',
  borderRadius: 10,
  backgroundColor: '#FFFFFF',
  overflow: 'hidden',
};
const compactButtonStyle: React.CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 6,
  border: '1px solid #D1D5DB',
  backgroundColor: '#F9FAFB',
  color: '#111827',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

const statusBadgeStyles: Record<Lead['status'], React.CSSProperties> = {
  New: {
    backgroundColor: '#E2E8F0',
    color: '#334155',
    border: '1px solid #CBD5E1',
  },
  'Needs Callback': {
    backgroundColor: '#F59E0B',
    color: '#FFFFFF',
    border: '1px solid #D97706',
  },
  Contacted: {
    backgroundColor: '#DCFCE7',
    color: '#166534',
    border: '1px solid #86EFAC',
  },
  Closed: {
    backgroundColor: '#E5E7EB',
    color: '#4B5563',
    border: '1px solid #D1D5DB',
  },
};

export default function WebApp() {
  const [view, setView] = React.useState<'queue' | 'add'>('queue');
  const [leads, setLeads] = React.useState<Lead[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [message, setMessage] = React.useState('');
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [isCompletedExpanded, setIsCompletedExpanded] = React.useState(false);
  const nameInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (view === 'add') {
      nameInputRef.current?.focus();
    }
  }, [view]);

  const formatRelativeTime = React.useCallback((value?: string | null) => {
    if (!value) {
      return 'Unknown';
    }
    const createdMs = new Date(value).getTime();
    if (!Number.isFinite(createdMs)) {
      return 'Unknown';
    }
    const diffMs = Date.now() - createdMs;
    const diffMins = Math.max(1, Math.floor(diffMs / 60000));
    if (diffMins < 60) {
      return `${diffMins}m ago`;
    }
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) {
      return `${diffHours}h ago`;
    }
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  }, []);

  const loadLeads = React.useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      const { data, error } = await getAllLeads();
      if (error) {
        setMessage(error.message);
        return;
      }
      setLeads((data ?? []) as Lead[]);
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
    const optimisticLead: Lead = {
      id: `local-${Date.now()}`,
      name: name.trim() || 'Unknown',
      phone: phone.trim(),
      status: 'New',
      created_at: new Date().toISOString(),
      queue_position: null,
    };
    setLeads((prev) => [...prev, optimisticLead]);
    try {
      const payload = {
        name: name.trim() || 'Unknown',
        phone: phone.trim(),
      };
      const { error } = await createLead(payload);
      if (error) {
        setLeads((prev) => prev.filter((lead) => lead.id !== optimisticLead.id));
        setMessage(error.message);
        return;
      }
      setName('');
      setPhone('');
      nameInputRef.current?.focus();
      setMessage('Saved. Ready for next lead.');
      await loadLeads();
    } catch (error) {
      setLeads((prev) => prev.filter((lead) => lead.id !== optimisticLead.id));
      setMessage(error instanceof Error ? error.message : 'Failed to create lead');
    } finally {
      setSubmitting(false);
    }
  };

  const onStatusChange = async (leadId: string, status: Lead['status']) => {
    setMessage('');
    const previous = leads;
    setLeads((current) =>
      current.map((lead) => (lead.id === leadId ? { ...lead, status } : lead))
    );
    const { error } = await updateLeadById(leadId, { status });
    if (error) {
      setLeads(previous);
      setMessage(error.message);
      return;
    }
    void loadLeads();
  };

  const onComplete = async (leadId: string) => {
    void onStatusChange(leadId, 'Closed');
  };

  const onReopen = async (leadId: string) => {
    setMessage('');
    const previous = leads;
    setLeads((current) =>
      current.map((lead) => (lead.id === leadId ? { ...lead, status: 'Contacted' } : lead))
    );
    const { error } = await updateLeadById(leadId, { status: 'Contacted' });
    if (error) {
      setLeads(previous);
      setMessage(error.message);
      return;
    }
    void loadLeads();
  };

  const activeLeads = React.useMemo(
    () =>
      leads
        .filter((lead) => lead.status !== 'Closed')
        .sort((a, b) => (a.queue_position ?? Number.MAX_SAFE_INTEGER) - (b.queue_position ?? Number.MAX_SAFE_INTEGER)),
    [leads]
  );
  const completedLeads = React.useMemo(
    () =>
      leads
        .filter((lead) => lead.status === 'Closed')
        .sort((a, b) => (new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())),
    [leads]
  );

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', padding: 24, maxWidth: 1080, margin: '0 auto', color: '#111827' }}>
      <h1 style={{ marginBottom: 14, fontSize: 28, fontWeight: 700 }}>LeadTree Desktop</h1>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button onClick={() => setView('queue')} style={compactButtonStyle}>
          Lead Queue
        </button>
        <button onClick={() => setView('add')} style={compactButtonStyle}>
          Add Lead
        </button>
        <button onClick={() => void loadLeads()} style={compactButtonStyle}>
          Refresh
        </button>
      </div>

      {message ? <div style={{ marginBottom: 12, color: '#B91C1C', fontSize: 13 }}>{message}</div> : null}

      {view === 'queue' ? (
        loading ? (
          <div>Loading leads...</div>
        ) : (
          <>
            <h2 style={{ marginTop: 4, marginBottom: 10, fontSize: 19, fontWeight: 700, color: '#111827' }}>Active Leads</h2>
            <div style={{ ...sectionCardStyle, marginBottom: 22 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...tableHeaderCellStyle, width: '24%' }}>Name</th>
                    <th style={{ ...tableHeaderCellStyle, width: '20%' }}>Phone</th>
                    <th style={{ ...tableHeaderCellStyle, width: '30%' }}>Status</th>
                    <th style={{ ...tableHeaderCellStyle, width: '13%' }}>Created</th>
                    <th style={{ ...tableHeaderCellStyle, width: '13%' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activeLeads.map((lead) => (
                    <tr key={lead.id}>
                      <td style={baseTableCellStyle}>{lead.name}</td>
                      <td style={baseTableCellStyle}>{lead.phone}</td>
                      <td style={baseTableCellStyle}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minWidth: 108,
                            marginRight: 8,
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                            ...statusBadgeStyles[lead.status],
                          }}
                        >
                          {lead.status}
                        </span>
                        <select
                          value={lead.status}
                          onChange={(e) => void onStatusChange(lead.id, e.target.value as Lead['status'])}
                          style={{
                            height: 30,
                            borderRadius: 6,
                            border: '1px solid #D1D5DB',
                            backgroundColor: '#FFFFFF',
                            color: '#111827',
                            padding: '0 8px',
                            fontSize: 12,
                          }}
                        >
                          {STATUS_OPTIONS.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td style={baseTableCellStyle}>{formatRelativeTime(lead.created_at)}</td>
                      <td style={baseTableCellStyle}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          <button onClick={() => void onStatusChange(lead.id, 'Contacted')} style={compactButtonStyle}>
                            Contacted
                          </button>
                          <button
                            onClick={() => void onStatusChange(lead.id, 'Needs Callback')}
                            style={{ ...compactButtonStyle, backgroundColor: '#FFF7ED', border: '1px solid #FDBA74', color: '#9A3412' }}
                          >
                            Needs Callback
                          </button>
                          <button onClick={() => void onComplete(lead.id)} style={compactButtonStyle}>
                            Closed
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ ...sectionCardStyle, marginTop: 4 }}>
              <button
                onClick={() => setIsCompletedExpanded((current) => !current)}
                aria-expanded={isCompletedExpanded}
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  border: 'none',
                  borderBottom: isCompletedExpanded ? '1px solid #E5E7EB' : 'none',
                  backgroundColor: '#F9FAFB',
                  padding: '12px 14px',
                  fontSize: 16,
                  fontWeight: 700,
                  color: '#374151',
                  cursor: 'pointer',
                }}
              >
                <span>Completed Leads (Closed)</span>
                <span style={{ fontSize: 12, color: '#6B7280' }}>{isCompletedExpanded ? 'Hide' : 'Show'}</span>
              </button>
              <div
                style={{
                  maxHeight: isCompletedExpanded ? 900 : 0,
                  opacity: isCompletedExpanded ? 1 : 0,
                  overflow: 'hidden',
                  transition: 'max-height 180ms ease, opacity 140ms ease',
                }}
              >
                {completedLeads.length === 0 ? (
                  <div style={{ color: '#6B7280', margin: '12px 14px', fontSize: 14 }}>No completed leads.</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={{ ...tableHeaderCellStyle, width: '24%' }}>Name</th>
                        <th style={{ ...tableHeaderCellStyle, width: '20%' }}>Phone</th>
                        <th style={{ ...tableHeaderCellStyle, width: '30%' }}>Status</th>
                        <th style={{ ...tableHeaderCellStyle, width: '13%' }}>Created</th>
                        <th style={{ ...tableHeaderCellStyle, width: '13%' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {completedLeads.map((lead) => (
                        <tr key={lead.id}>
                          <td style={baseTableCellStyle}>{lead.name}</td>
                          <td style={baseTableCellStyle}>{lead.phone}</td>
                          <td style={baseTableCellStyle}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minWidth: 108,
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: 700,
                                ...statusBadgeStyles[lead.status],
                              }}
                            >
                              {lead.status}
                            </span>
                          </td>
                          <td style={baseTableCellStyle}>{formatRelativeTime(lead.created_at)}</td>
                          <td style={baseTableCellStyle}>
                            <button onClick={() => void onReopen(lead.id)} style={compactButtonStyle}>
                              Reopen
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        )
      ) : (
        <form onSubmit={onCreateLead} style={{ display: 'grid', gap: 10, maxWidth: 420, ...sectionCardStyle, padding: 16 }}>
          <label>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Name</span>
            <input
              ref={nameInputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Unknown"
              style={{
                display: 'block',
                width: '100%',
                marginTop: 6,
                height: 36,
                borderRadius: 8,
                border: '1px solid #D1D5DB',
                padding: '0 10px',
                fontSize: 14,
              }}
            />
          </label>
          <label>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>Phone</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Required"
              style={{
                display: 'block',
                width: '100%',
                marginTop: 6,
                height: 36,
                borderRadius: 8,
                border: '1px solid #D1D5DB',
                padding: '0 10px',
                fontSize: 14,
              }}
            />
          </label>
          <button type="submit" disabled={submitting} style={{ ...compactButtonStyle, height: 34, width: 'fit-content' }}>
            {submitting ? 'Saving...' : 'Save Lead'}
          </button>
        </form>
      )}
    </div>
  );
}
