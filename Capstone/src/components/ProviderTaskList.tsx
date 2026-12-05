import React from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Text } from './AppText'
import { isValidProviderTaskDate } from '../lib/provider-task-date'
import { neutralSelection } from '../theme/neumorphism'
import { spacing, workspace } from '../theme/tokens'
import { createProviderTask, loadProviderTask, loadProviderTasks, updateProviderTask, type ProviderTask } from '../lib/provider-tasks'

type EventOption = { id: string; name: string; date: string }
const pageSize = 5

export const ProviderTaskList: React.FC<{ events: EventOption[]; focusTaskId?: string; onClearFocus?: () => void; onOpenEvent: (eventId: string) => void }> = ({ events, focusTaskId, onClearFocus, onOpenEvent }) => {
  const [completed, setCompleted] = React.useState(false)
  const [page, setPage] = React.useState(0)
  const [tasks, setTasks] = React.useState<ProviderTask[]>([])
  const [count, setCount] = React.useState(0)
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [showForm, setShowForm] = React.useState(false)
  const [eventId, setEventId] = React.useState('')
  const [title, setTitle] = React.useState('')
  const [dueDate, setDueDate] = React.useState('')
  const [dueTime, setDueTime] = React.useState('09:00')
  const [contactFollowUp, setContactFollowUp] = React.useState(false)
  const [eventPage, setEventPage] = React.useState(0)
  const requestRef = React.useRef(0)
  React.useEffect(() => {
    setEventPage((current) => Math.min(current, Math.max(0, Math.ceil(events.length / 4) - 1)))
  }, [events.length])

  const load = React.useCallback(async () => {
    const requestId = ++requestRef.current
    setLoading(true)
    setError('')
    try {
      const result = focusTaskId
        ? { tasks: [await loadProviderTask(focusTaskId)], count: 1 }
        : await loadProviderTasks(completed, page, pageSize)
      if (requestRef.current !== requestId) return
      if (!focusTaskId && page > 0 && page * pageSize >= result.count) { setPage(Math.max(0, Math.ceil(result.count / pageSize) - 1)); return }
      setTasks(result.tasks)
      setCount(result.count)
    } catch (failure) {
      if (requestRef.current === requestId) setError(failure instanceof Error ? failure.message : 'Unable to load tasks.')
    } finally { if (requestRef.current === requestId) setLoading(false) }
  }, [completed, focusTaskId, page])

  React.useEffect(() => { void load(); return () => { requestRef.current += 1 } }, [load])

  const submit = async () => {
    if (busy) return
    if (!events.some((event) => event.id === eventId)) { setError('Choose a booking for this task.'); return }
    if (!title.trim() || title.trim().length > 240) { setError('Enter a task of up to 240 characters.'); return }
    if (!isValidProviderTaskDate(dueDate)) { setError('Enter a valid due date as YYYY-MM-DD.'); return }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)) { setError('Enter a valid due time as HH:MM.'); return }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await createProviderTask(eventId, title.trim(), dueDate, dueTime, contactFollowUp)
      setTitle('')
      setDueDate('')
      setDueTime('09:00')
      setContactFollowUp(false)
      setEventId('')
      setShowForm(false)
      setNotice('Task added.')
      if (completed || page !== 0) { setCompleted(false); setPage(0) } else await load()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save the task.') }
    finally { setBusy(false) }
  }

  const toggle = async (task: ProviderTask) => {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await updateProviderTask(task.id, !task.completedAt)
      setNotice(task.completedAt ? 'Task reopened.' : 'Task completed.')
      await load()
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to update the task.') }
    finally { setBusy(false) }
  }

  return <View style={styles.section}>
    <View style={styles.header}>
      <View style={styles.heading}><Text style={styles.title}>To-do list</Text><Text style={styles.caption}>Follow-ups for your bookings</Text></View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showForm, disabled: busy }} disabled={busy} onPress={() => { if (focusTaskId) onClearFocus?.(); setShowForm((value) => !value); setError(''); setNotice('') }} style={styles.addButton}><Text style={styles.addText}>{showForm ? 'Cancel' : '+ Add task'}</Text></Pressable>
    </View>
    {showForm ? <View style={styles.form}>
      <Text style={styles.label}>BOOKING</Text>
      {events.length ? <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.eventChoices}>
          {events.slice(eventPage * 4, eventPage * 4 + 4).map((event) => <Pressable key={event.id} accessibilityRole="radio" accessibilityState={{ checked: eventId === event.id }} onPress={() => setEventId(event.id)} style={[styles.eventChoice, eventId === event.id && styles.eventChoiceSelected]}><Text numberOfLines={1} style={[styles.eventChoiceText, eventId === event.id && styles.eventChoiceTextSelected]}>{event.name} · {event.date}</Text></Pressable>)}
        </ScrollView>
        {events.length > 4 ? <View style={styles.pagination}><Pressable accessibilityRole="button" disabled={eventPage === 0} onPress={() => setEventPage((value) => value - 1)}><Text style={[styles.pageText, eventPage === 0 && styles.disabled]}>Previous bookings</Text></Pressable><Text style={styles.caption}>{eventPage + 1} / {Math.ceil(events.length / 4)}</Text><Pressable accessibilityRole="button" disabled={(eventPage + 1) * 4 >= events.length} onPress={() => setEventPage((value) => value + 1)}><Text style={[styles.pageText, (eventPage + 1) * 4 >= events.length && styles.disabled]}>Next bookings</Text></Pressable></View> : null}
        {eventId ? <Text style={styles.caption}>Selected: {events.find((event) => event.id === eventId)?.name ?? 'Booking unavailable'}</Text> : null}
      </> : <Text style={styles.caption}>You need a booking before creating a task.</Text>}
      <Text style={styles.label}>TASK</Text><TextInput accessibilityLabel="Task description" value={title} onChangeText={setTitle} maxLength={240} placeholder="Contact supplier about this event" placeholderTextColor="#737C82" style={styles.input} />
      <Text style={styles.label}>DUE DATE</Text><TextInput accessibilityLabel="Task due date in year month day format" value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" placeholderTextColor="#737C82" maxLength={10} style={styles.input} />
      <Text style={styles.label}>DUE TIME (MANILA)</Text><TextInput accessibilityLabel="Task due time in hour minute format" value={dueTime} onChangeText={setDueTime} placeholder="HH:MM" placeholderTextColor="#737C82" maxLength={5} style={styles.input} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: contactFollowUp }} onPress={() => setContactFollowUp((value) => !value)} style={styles.followUpChoice}><MaterialIcons name={contactFollowUp ? 'check-box' : 'check-box-outline-blank'} size={22} color="#6B1E2E" /><Text style={styles.followUpText}>This is a contact follow-up</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || !events.length, busy }} disabled={busy || !events.length} onPress={() => void submit()} style={[styles.saveButton, (busy || !events.length) && styles.disabled]}><Text style={styles.saveText}>{busy ? 'Saving…' : 'Save task'}</Text></Pressable>
    </View> : null}
    {focusTaskId ? <Pressable accessibilityRole="button" onPress={onClearFocus}><Text style={styles.pageText}>Show all tasks</Text></Pressable> : <View style={styles.tabs}>{[false, true].map((value) => <Pressable key={String(value)} accessibilityRole="tab" accessibilityState={{ selected: completed === value, disabled: busy }} disabled={busy} onPress={() => { setCompleted(value); setPage(0); setNotice('') }} style={[styles.tab, completed === value && styles.tabSelected]}><Text style={[styles.tabText, completed === value && styles.tabTextSelected]}>{value ? 'Completed' : 'Open'}</Text></Pressable>)}</View>}
    {error ? <View><Text accessibilityRole="alert" style={styles.error}>{error}</Text>{!showForm && !busy ? <Pressable accessibilityRole="button" onPress={() => void load()}><Text style={styles.pageText}>Retry</Text></Pressable> : null}</View> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    {loading ? <ActivityIndicator color="#6B1E2E" style={styles.loading} /> : !tasks.length && !error ? <View style={styles.emptyCard}><Text style={styles.empty}>{completed ? 'No completed tasks yet.' : 'No open tasks. Add a follow-up for a booking.'}</Text></View> : <View style={styles.list}>{tasks.map((task) => {
      const canOpen = events.some((event) => event.id === task.eventId)
      return <View key={task.id} style={styles.row}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={`${task.completedAt ? 'Reopen' : 'Complete'} ${task.title}`} accessibilityState={{ checked: Boolean(task.completedAt), disabled: busy }} disabled={busy} onPress={() => void toggle(task)} style={styles.checkbox}><MaterialIcons name={task.completedAt ? 'check-box' : 'check-box-outline-blank'} size={23} color="#6B1E2E" /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${task.title}, ${task.eventName}, due ${task.dueDate}${task.dueAt ? ` at ${new Date(task.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Manila' })}` : ''}${canOpen ? ', open booking' : ', booking unavailable'}`} disabled={!canOpen || busy} onPress={() => onOpenEvent(task.eventId)} style={styles.taskCopy}><Text numberOfLines={2} style={styles.taskTitle}>{task.contactFollowUp ? 'Follow up: ' : ''}{task.title}</Text><Text numberOfLines={1} style={styles.taskMeta}>{task.eventName} · Due {task.dueDate}{task.dueAt ? ` at ${new Date(task.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Manila' })}` : ''}</Text>{!canOpen ? <Text style={styles.caption}>Booking unavailable</Text> : null}</Pressable>
        {canOpen ? <MaterialIcons name="chevron-right" size={20} color="#877274" /> : null}
      </View>
    })}</View>}
    {count > pageSize ? <View style={styles.pagination}><Pressable accessibilityRole="button" disabled={busy || page === 0} onPress={() => setPage((value) => value - 1)}><Text style={[styles.pageText, page === 0 && styles.disabled]}>Previous</Text></Pressable><Text style={styles.caption}>{page + 1} / {Math.ceil(count / pageSize)}</Text><Pressable accessibilityRole="button" disabled={busy || (page + 1) * pageSize >= count} onPress={() => setPage((value) => value + 1)}><Text style={[styles.pageText, (page + 1) * pageSize >= count && styles.disabled]}>Next</Text></Pressable></View> : null}
  </View>
}

const styles = StyleSheet.create({
  section: { marginBottom: spacing.xl }, header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }, heading: { flex: 1 }, title: { color: workspace.text, ...workspace.sectionHeading }, caption: { color: workspace.secondary, fontSize: 12, lineHeight: 17 },
  addButton: { minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 20, backgroundColor: neutralSelection.surface, paddingHorizontal: 13, boxShadow: neutralSelection.raisedShadow }, addText: { color: '#6B1E2E', fontSize: 13, fontWeight: '700' },
  form: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#CDD5D9', gap: 8, marginBottom: 12 }, label: { color: '#5D5F5F', fontSize: 12, fontWeight: '700', marginTop: 4 }, input: { minHeight: 44, borderWidth: 1, borderColor: '#AAB4B9', borderRadius: 10, color: '#1B1C1C', fontSize: 14, paddingHorizontal: 10 }, followUpChoice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }, followUpText: { color: '#1B1C1C', fontSize: 13 },
  eventChoices: { gap: 6 }, eventChoice: { maxWidth: 220, minHeight: 44, borderWidth: 1, borderColor: '#AAB4B9', borderRadius: 10, justifyContent: 'center', paddingHorizontal: 10 }, eventChoiceSelected: { borderColor: '#6B1E2E', backgroundColor: '#6B1E2E' }, eventChoiceText: { color: '#1B1C1C', fontSize: 12 }, eventChoiceTextSelected: { color: '#FFFFFF', fontWeight: '700' },
  saveButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#6B1E2E' }, saveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 10, marginBottom: 10 }, tab: { minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 20, backgroundColor: neutralSelection.surface, paddingHorizontal: 15, boxShadow: neutralSelection.raisedShadow }, tabSelected: { borderColor: neutralSelection.selectedEdge, backgroundColor: neutralSelection.selectedSurface, boxShadow: neutralSelection.selectedRaisedShadow }, tabText: { color: '#5D5F5F', fontSize: 12, fontWeight: '700' }, tabTextSelected: { color: '#FFFFFF' },
  list: { gap: 10 }, row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 16, backgroundColor: neutralSelection.surface, paddingRight: 10, boxShadow: neutralSelection.raisedShadow }, checkbox: { width: workspace.controlHeight, minHeight: workspace.controlHeight, alignItems: 'center', justifyContent: 'center' }, taskCopy: { minWidth: 0, flex: 1, paddingVertical: 8 }, taskTitle: { color: workspace.text, fontSize: 14, lineHeight: 19, fontWeight: '700' }, taskMeta: { color: workspace.secondary, fontSize: 12, lineHeight: 17 },
  pagination: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 8 }, pageText: { color: '#6B1E2E', fontSize: 12, fontWeight: '700', paddingVertical: 14 }, disabled: { opacity: 0.45 }, loading: { padding: 12 }, emptyCard: { alignItems: 'center', borderWidth: 1, borderColor: neutralSelection.edge, borderRadius: 16, backgroundColor: neutralSelection.surface, padding: 16, boxShadow: neutralSelection.sunkenShadow }, empty: { color: '#5D5F5F', fontSize: 13, lineHeight: 19, textAlign: 'center' }, error: { color: '#A01327', fontSize: 12, lineHeight: 18, marginBottom: 6 }, notice: { color: '#28664A', fontSize: 12, lineHeight: 18, marginBottom: 6 },
})
