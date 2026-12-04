import { supabase } from './supabase'
import { parseVerifiedReceipt } from './verified-receipt'

export const fetchVerifiedPaymentReceipt = async (eventId: string) => {
  if (!supabase) throw new Error('Unable to connect to payment records.')
  const { data, error } = await supabase.rpc('get_my_verified_payment_receipt', { target_event_id: eventId })
  if (error) throw new Error('Unable to load a verified receipt. Please try again later.')
  const receipt = parseVerifiedReceipt(data)
  if (!receipt) throw new Error('The verified payment details could not be reconciled. Please try again later.')
  return receipt
}
