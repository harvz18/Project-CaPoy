import * as Print from 'expo-print'
import { Platform } from 'react-native'
import { supabase } from './supabase'

export interface BookingContract {
  bookingId: string
  contractObjectPath?: string
  contractRequired: boolean
  contractVersionId?: string
  createdAt?: string
  filename?: string
  eventDate?: string
  eventName?: string
  providerId: string
  providerName?: string
  requestedTime?: string
  serviceName?: string
  signatureCertificatePath?: string
  signed: boolean
  signedAt?: string
  signerName?: string
}

const readText = (value: unknown) => typeof value === 'string' ? value : ''

const parseContract = (value: unknown): BookingContract | undefined => {
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  const bookingId = readText(row.bookingId)
  const providerId = readText(row.providerId)
  if (!bookingId || !providerId) return undefined
  return {
    bookingId,
    contractObjectPath: readText(row.contractObjectPath) || undefined,
    contractRequired: row.contractRequired === true,
    contractVersionId: readText(row.contractVersionId) || undefined,
    createdAt: readText(row.createdAt) || undefined,
    filename: readText(row.filename) || undefined,
    eventDate: readText(row.eventDate) || undefined,
    eventName: readText(row.eventName) || undefined,
    providerId,
    providerName: readText(row.providerName) || undefined,
    requestedTime: readText(row.requestedTime) || undefined,
    serviceName: readText(row.serviceName) || undefined,
    signatureCertificatePath: readText(row.signatureCertificatePath) || undefined,
    signed: row.signed === true,
    signedAt: readText(row.signedAt) || undefined,
    signerName: readText(row.signerName) || undefined,
  }
}

const client = () => {
  if (!supabase) throw new Error('Unable to connect to booking contracts.')
  return supabase
}

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
}[character] ?? character))

const certificateLines = (contract: BookingContract, signerName: string, signedAt: string) => [
  'MULTIVENT Booking Contract Signature Certificate',
  '',
  `Booking ID: ${contract.bookingId}`,
  `Event: ${contract.eventName ?? 'Event'}`,
  `Service: ${contract.serviceName ?? 'Service'}`,
  `Provider: ${contract.providerName ?? 'Service provider'}`,
  `Scheduled: ${[contract.eventDate, contract.requestedTime].filter(Boolean).join(' ') || 'As recorded in the booking'}`,
  `Provider contract: ${contract.filename ?? 'Provider contract'}`,
  `Contract version: ${contract.contractVersionId ?? 'Not recorded'}`,
  `Signed by: ${signerName}`,
  `Signed at: ${signedAt} (UTC)`,
  '',
  'I reviewed the provider contract and electronically agree to its terms for this booking.',
  'This certificate is retained with the immutable provider contract version; it does not replace that PDF.',
]

const pdfEscape = (value: string) => value
  .replace(/[\\()]/g, (character) => `\\${character}`)
  .replace(/[^\x20-\x7E]/g, '?')

const wrapPdfLine = (value: string, maximumLength = 82) => {
  if (value.length <= maximumLength) return [value]
  const words = value.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && next.length > maximumLength) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

const createWebSignatureCertificate = (contract: BookingContract, signerName: string, signedAt: string) => {
  const encoder = new TextEncoder()
  const lines = certificateLines(contract, signerName, signedAt).flatMap((line) => wrapPdfLine(line))
  const stream = [
    'BT',
    '/F1 12 Tf',
    '72 760 Td',
    ...lines.flatMap((line, index) => [index ? '0 -17 Td' : '', `(${pdfEscape(line)}) Tj`]).filter(Boolean),
    'ET',
  ].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let document = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(encoder.encode(document).length)
    document += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xrefOffset = encoder.encode(document).length
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.slice(1).forEach((offset) => { document += `${String(offset).padStart(10, '0')} 00000 n \n` })
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  const bytes = encoder.encode(document)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

const createSignatureCertificate = async (contract: BookingContract, signerName: string, signedAt: string) => {
  if (Platform.OS === 'web') return createWebSignatureCertificate(contract, signerName, signedAt)
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#1f2933;padding:32px;line-height:1.5}h1{color:#6B1E2E;font-size:24px}.box{border:1px solid #b8c0c5;border-radius:10px;padding:18px;margin:18px 0}.label{font-weight:bold;color:#59636B}</style></head><body><h1>MULTIVENT Booking Contract Signature Certificate</h1><div class="box"><p><span class="label">Booking ID:</span> ${escapeHtml(contract.bookingId)}</p><p><span class="label">Event:</span> ${escapeHtml(contract.eventName ?? 'Event')}</p><p><span class="label">Service:</span> ${escapeHtml(contract.serviceName ?? 'Service')}</p><p><span class="label">Provider:</span> ${escapeHtml(contract.providerName ?? 'Service provider')}</p><p><span class="label">Scheduled:</span> ${escapeHtml([contract.eventDate, contract.requestedTime].filter(Boolean).join(' ') || 'As recorded in the booking')}</p><p><span class="label">Provider contract:</span> ${escapeHtml(contract.filename ?? 'Provider contract')}</p><p><span class="label">Contract version:</span> ${escapeHtml(contract.contractVersionId ?? 'Not recorded')}</p><p><span class="label">Signed by:</span> ${escapeHtml(signerName)}</p><p><span class="label">Signed at:</span> ${escapeHtml(signedAt)} (UTC)</p></div><p>I reviewed the provider contract identified above and electronically agree to its terms for this booking. This certificate is retained with the immutable provider contract version; it does not replace that PDF.</p></body></html>`
  const printed = await Print.printToFileAsync({ html })
  const response = await fetch(printed.uri)
  if (!response.ok) throw new Error('Unable to create the signed agreement certificate.')
  return response.arrayBuffer()
}

export const loadBookingContract = async (bookingId: string): Promise<BookingContract> => {
  const { data, error } = await client().rpc('get_my_booking_contract', { target_booking_id: bookingId })
  const contract = parseContract(data)
  if (error || !contract) throw new Error('Unable to load this booking contract.')
  return contract
}

export const getBookingContractUrl = async (objectPath: string, filename: string, download = false) => {
  const { data, error } = await client().storage.from('provider-contracts').createSignedUrl(
    objectPath, 300, download ? { download: filename } : undefined,
  )
  if (error || !data?.signedUrl) throw new Error('Unable to open the provider contract.')
  return data.signedUrl
}

export const getSignedAgreementCertificateUrl = async (objectPath: string, download = false) => {
  const { data, error } = await client().storage.from('booking-contract-agreements').createSignedUrl(
    objectPath, 300, download ? { download: 'multivent-signed-agreement-certificate.pdf' } : undefined,
  )
  if (error || !data?.signedUrl) throw new Error('Unable to open the signed agreement certificate.')
  return data.signedUrl
}

export const signBookingContract = async (contract: BookingContract, signerName: string) => {
  if (!contract.contractRequired || !contract.contractVersionId || !contract.contractObjectPath) {
    throw new Error('This provider does not have an active contract to sign.')
  }
  const normalizedName = signerName.trim()
  if (normalizedName.length < 2 || normalizedName.length > 160) {
    throw new Error('Enter the name you use to sign this agreement.')
  }
  const activeClient = client()
  const { data: auth, error: authError } = await activeClient.auth.getUser()
  if (authError || !auth.user) throw new Error('Sign in before signing a booking contract.')

  const signedAt = new Date().toISOString()
  const objectPath = `${auth.user.id}/${contract.bookingId}/${Date.now()}-signed-agreement.pdf`
  const { error: uploadError } = await activeClient.storage.from('booking-contract-agreements').upload(
    objectPath, await createSignatureCertificate(contract, normalizedName, signedAt), { contentType: 'application/pdf', upsert: false },
  )
  if (uploadError) throw new Error('Unable to save the signed agreement certificate.')

  const { error } = await activeClient.rpc('sign_my_booking_contract', {
    target_booking_id: contract.bookingId,
    expected_contract_version_id: contract.contractVersionId,
    signed_name: normalizedName,
    signature_certificate_object_path: objectPath,
    consent_accepted: true,
  })
  if (error) throw new Error(error.message || 'Unable to record your contract signature.')
  return loadBookingContract(contract.bookingId)
}
