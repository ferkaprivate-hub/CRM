import { supabase } from './supabase';
import type { ActionLogInsert } from '@/types/database';

export async function logAction(entry: ActionLogInsert): Promise<void> {
  await supabase.from('action_logs').insert(entry);
}
