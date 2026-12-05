import { supabase } from './supabase'

export interface ProviderTask {
  id: string
  bookingId?: string
  eventId: string
  eventName: string
  title: string
  dueDate: string
  dueAt?: string
  contactFollowUp: boolean
  completedAt?: string
}

const client = () => {
  if (!supabase) throw new Error('Unable to connect to tasks.')
  return supabase
}

export const loadProviderTask = async (id: string): Promise<ProviderTask> => {
  const { data, error } = await client().from('provider_management_tasks')
    .select('id, booking_id, event_id, event_name, title, due_date, due_at, contact_follow_up, completed_at').eq('id', id).maybeSingle()
  if (error || !data) throw new Error('This task is no longer available.')
  return {
    id: data.id, bookingId: data.booking_id ?? undefined, eventId: data.event_id, eventName: data.event_name,
    title: data.title, dueDate: data.due_date, dueAt: data.due_at ?? undefined,
    contactFollowUp: data.contact_follow_up ?? false, completedAt: data.completed_at ?? undefined,
  }
}

export const loadProviderTasks = async (completed: boolean, page: number, pageSize = 5) => {
  let query = client().from('provider_management_tasks')
    .select('id, booking_id, event_id, event_name, title, due_date, due_at, contact_follow_up, completed_at', { count: 'exact' })
  query = completed ? query.not('completed_at', 'is', null) : query.is('completed_at', null)
  const { data, error, count } = await query.order('due_date', { ascending: true }).order('id', { ascending: true })
    .range(page * pageSize, page * pageSize + pageSize - 1)
  if (error) throw new Error('Unable to load tasks. Please try again.')
  const tasks: ProviderTask[] = (data ?? []).map((row) => ({
    id: row.id, bookingId: row.booking_id ?? undefined, eventId: row.event_id, eventName: row.event_name,
    title: row.title, dueDate: row.due_date, dueAt: row.due_at ?? undefined,
    contactFollowUp: row.contact_follow_up ?? false, completedAt: row.completed_at ?? undefined,
  }))
  return { tasks, count: count ?? 0 }
}

export const createProviderTask = async (eventId: string, title: string, dueDate: string, dueTime = '09:00', contactFollowUp = false) => {
  const { error } = await client().rpc('create_my_provider_task_v2', {
    target_event_id: eventId,
    task_title: title,
    task_due_at: `${dueDate}T${dueTime}:00+08:00`,
    is_contact_follow_up: contactFollowUp,
  })
  if (error) throw new Error('Unable to save the task. Check the booking and try again.')
}

export const updateProviderTask = async (id: string, completed: boolean) => {
  const { error } = await client().rpc('set_my_provider_task_completed', { target_task_id: id, completed })
  if (error) throw new Error('Unable to update the task. Please try again.')
}
