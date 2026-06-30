import { getSupabaseClient } from './supabaseClient';

const getAllLeads = async () => {
  const supabase = getSupabaseClient();
  return supabase.from('leads').select('*');
};

const getActiveLeads = async () => {
  const supabase = getSupabaseClient();
  return supabase
    .from('leads')
    .select('*')
    .neq('status', 'Closed')
    .order('queue_position', { ascending: true })
    .order('created_at', { ascending: true });
};

const getLeadsForReindex = async () => {
  const supabase = getSupabaseClient();
  return supabase
    .from('leads')
    .select('id, queue_position, created_at')
    .neq('status', 'Closed')
    .order('created_at', { ascending: true });
};

const updateLeadById = async (leadId: string, payload: Record<string, unknown>) => {
  const supabase = getSupabaseClient();
  return supabase.from('leads').update(payload).eq('id', leadId);
};

const updateLeadByIdReturningAll = async (leadId: string, payload: Record<string, unknown>) => {
  const supabase = getSupabaseClient();
  return supabase.from('leads').update(payload).eq('id', leadId).select('*');
};

const createLead = async (payload: Record<string, unknown>) => {
  const supabase = getSupabaseClient();
  return supabase.from('leads').insert([payload]);
};

export {
  createLead,
  getActiveLeads,
  getAllLeads,
  getLeadsForReindex,
  updateLeadById,
  updateLeadByIdReturningAll,
};
