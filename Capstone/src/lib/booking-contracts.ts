import * as Print from 'expo-print'
import { Platform } from 'react-native'
import { supabase } from './supabase'

export type SignaturePoint = { x: number; y: number }
export type SignatureStrokes = SignaturePoint[][]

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
  clientSignatureStrokes?: SignatureStrokes
  providerSigned: boolean
  providerSignedAt?: string
  providerSignerName?: string
  providerSignatureCertificatePath?: string
  providerSignatureStrokes?: SignatureStrokes
}

const readText = (value: unknown) => typeof value === 'string' ? value : ''

const signatureStrokesFrom = (value: unknown): SignatureStrokes | undefined => {
  if (!Array.isArray(value)) return undefined
  const strokes = value.map((stroke) => Array.isArray(stroke)
    ? stroke.flatMap((point) => {
      if (!point || typeof point !== 'object') return []
      const item = point as Record<string, unknown>
      const x = typeof item.x === 'number' ? item.x : Number.NaN
      const y = typeof item.y === 'number' ? item.y : Number.NaN
      return Number.isFinite(x) && Number.isFinite(y) ? [{ x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) }] : []
    }) : [])
  return strokes.filter((stroke) => stroke.length > 0)
}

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
    clientSignatureStrokes: signatureStrokesFrom(row.clientSignatureStrokes),
    providerSigned: row.providerSigned === true,
    providerSignedAt: readText(row.providerSignedAt) || undefined,
    providerSignerName: readText(row.providerSignerName) || undefined,
    providerSignatureCertificatePath: readText(row.providerSignatureCertificatePath) || undefined,
    providerSignatureStrokes: signatureStrokesFrom(row.providerSignatureStrokes),
  }
}

const client = () => {
  if (!supabase) throw new Error('Unable to connect to booking contracts.')
  return supabase
}

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
}[character] ?? character))

type CertificateSignature = { name: string; signedAt: string; strokes: SignatureStrokes }

const certificateLines = (contract: BookingContract, clientSignature: CertificateSignature, providerSignature?: CertificateSignature) => [
  'MULTIVENT Booking Contract Signature Certificate',
  '',
  `Booking ID: ${contract.bookingId}`,
  `Event: ${contract.eventName ?? 'Event'}`,
  `Service: ${contract.serviceName ?? 'Service'}`,
  `Provider: ${contract.providerName ?? 'Service provider'}`,
  `Scheduled: ${[contract.eventDate, contract.requestedTime].filter(Boolean).join(' ') || 'As recorded in the booking'}`,
  `Provider contract: ${contract.filename ?? 'Provider contract'}`,
  `Contract version: ${contract.contractVersionId ?? 'Not recorded'}`,
  `Client signed by: ${clientSignature.name}`,
  `Client signed at: ${clientSignature.signedAt} (UTC)`,
  ...(providerSignature ? [`Provider countersigned by: ${providerSignature.name}`, `Provider countersigned at: ${providerSignature.signedAt} (UTC)`] : ['Provider countersignature: pending']),
  '',
  'The parties electronically agreed to the booking contract identified above.',
  'This certificate is retained with the immutable provider contract version and its captured signature strokes.',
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

const pdfSignatureOperations = (strokes: SignatureStrokes, x: number, y: number, width: number, height: number) => [
  'q', '1.35 w', '0.31 0.02 0.10 RG',
  ...strokes.flatMap((stroke) => {
    if (!stroke.length) return []
    const first = stroke[0]
    const commands = [`${(x + first.x * width).toFixed(2)} ${(y + (1 - first.y) * height).toFixed(2)} m`]
    for (const point of stroke.slice(1)) commands.push(`${(x + point.x * width).toFixed(2)} ${(y + (1 - point.y) * height).toFixed(2)} l`)
    commands.push(stroke.length === 1 ? `${(x + first.x * width - 1).toFixed(2)} ${(y + (1 - first.y) * height - 1).toFixed(2)} 2 2 re f` : 'S')
    return commands
  }),
  'Q',
]

const signatureSvg = (strokes: SignatureStrokes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 120" width="400" height="120">${strokes.map((stroke) => `<polyline fill="none" stroke="#4e061a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${stroke.map((point) => `${point.x * 400},${point.y * 120}`).join(' ')}"/>`).join('')}</svg>`

const createWebSignatureCertificate = (contract: BookingContract, clientSignature: CertificateSignature, providerSignature?: CertificateSignature) => {
  const encoder = new TextEncoder()
  const lines = certificateLines(contract, clientSignature, providerSignature).flatMap((line) => wrapPdfLine(line))
  const stream = [
    'BT',
    '/F1 12 Tf',
    '72 760 Td',
    ...lines.flatMap((line, index) => [index ? '0 -17 Td' : '', `(${pdfEscape(line)}) Tj`]).filter(Boolean),
    'ET',
    '0.35 0.35 0.35 RG', '72 188 210 58 re S', '330 188 210 58 re S',
    ...pdfSignatureOperations(clientSignature.strokes, 78, 194, 198, 46),
    ...(providerSignature ? pdfSignatureOperations(providerSignature.strokes, 336, 194, 198, 46) : []),
    'BT', '/F1 9 Tf', '78 178 Td', '(Client signature) Tj', '258 0 Td', '(Provider signature) Tj', 'ET',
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

const createSignatureCertificate = async (contract: BookingContract, clientSignature: CertificateSignature, providerSignature?: CertificateSignature) => {
  if (Platform.OS === 'web') return createWebSignatureCertificate(contract, clientSignature, providerSignature)
  const providerDetails = providerSignature ? `<p><span class="label">Provider countersigned by:</span> ${escapeHtml(providerSignature.name)}</p><p><span class="label">Provider countersigned at:</span> ${escapeHtml(providerSignature.signedAt)} (UTC)</p><div class="signature">${signatureSvg(providerSignature.strokes)}</div>` : '<p><span class="label">Provider countersignature:</span> Pending</p>'
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#1f2933;padding:32px;line-height:1.5}h1{color:#6B1E2E;font-size:24px}.box,.signature{border:1px solid #b8c0c5;border-radius:10px;padding:18px;margin:18px 0}.label{font-weight:bold;color:#59636B}.signature{display:inline-block;padding:8px}</style></head><body><h1>MULTIVENT Booking Contract Signature Certificate</h1><div class="box"><p><span class="label">Booking ID:</span> ${escapeHtml(contract.bookingId)}</p><p><span class="label">Event:</span> ${escapeHtml(contract.eventName ?? 'Event')}</p><p><span class="label">Service:</span> ${escapeHtml(contract.serviceName ?? 'Service')}</p><p><span class="label">Provider:</span> ${escapeHtml(contract.providerName ?? 'Service provider')}</p><p><span class="label">Scheduled:</span> ${escapeHtml([contract.eventDate, contract.requestedTime].filter(Boolean).join(' ') || 'As recorded in the booking')}</p><p><span class="label">Provider contract:</span> ${escapeHtml(contract.filename ?? 'Provider contract')}</p><p><span class="label">Contract version:</span> ${escapeHtml(contract.contractVersionId ?? 'Not recorded')}</p><p><span class="label">Client signed by:</span> ${escapeHtml(clientSignature.name)}</p><p><span class="label">Client signed at:</span> ${escapeHtml(clientSignature.signedAt)} (UTC)</p></div><div class="signature">${signatureSvg(clientSignature.strokes)}</div>${providerDetails}<p>The parties electronically agreed to the booking contract identified above. This certificate is retained with the immutable provider contract version and its captured signature strokes.</p></body></html>`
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

const requireSignature = (strokes: SignatureStrokes) => {
  if (!strokes.some((stroke) => stroke.length > 1)) throw new Error('Draw your signature before continuing.')
}

export const signBookingContract = async (contract: BookingContract, signerName: string, strokes: SignatureStrokes) => {
  if (!contract.contractRequired || !contract.contractVersionId || !contract.contractObjectPath) {
    throw new Error('This provider does not have an active contract to sign.')
  }
  const normalizedName = signerName.trim()
  if (normalizedName.length < 2 || normalizedName.length > 160) {
    throw new Error('Enter the name you use to sign this agreement.')
  }
  requireSignature(strokes)
  const activeClient = client()
  const { data: auth, error: authError } = await activeClient.auth.getUser()
  if (authError || !auth.user) throw new Error('Sign in before signing a booking contract.')

  const signedAt = new Date().toISOString()
  const objectPath = `${auth.user.id}/${contract.bookingId}/${Date.now()}-signed-agreement.pdf`
  const { error: uploadError } = await activeClient.storage.from('booking-contract-agreements').upload(
    objectPath, await createSignatureCertificate(contract, { name: normalizedName, signedAt, strokes }), { contentType: 'application/pdf', upsert: false },
  )
  if (uploadError) throw new Error('Unable to save the signed agreement certificate.')

  const { error } = await activeClient.rpc('sign_my_booking_contract_v2', {
    target_booking_id: contract.bookingId,
    expected_contract_version_id: contract.contractVersionId,
    signed_name: normalizedName,
    signature_certificate_object_path: objectPath,
    drawn_signature_strokes: strokes,
    consent_accepted: true,
  })
  if (error) throw new Error(error.message || 'Unable to record your contract signature.')
  return loadBookingContract(contract.bookingId)
}

export const countersignAndAcceptBookingContract = async (
  contract: BookingContract,
  signerName: string,
  strokes: SignatureStrokes,
  responseNote = '',
) => {
  if (!contract.contractRequired || !contract.signed || !contract.signerName || !contract.signedAt) {
    throw new Error('The client must sign this active contract before you can accept the booking.')
  }
  const normalizedName = signerName.trim()
  if (normalizedName.length < 2 || normalizedName.length > 160) throw new Error('Enter the name you use to countersign this agreement.')
  requireSignature(strokes)
  const activeClient = client()
  const { data: auth, error: authError } = await activeClient.auth.getUser()
  if (authError || !auth.user) throw new Error('Sign in before countersigning a booking contract.')
  const signedAt = new Date().toISOString()
  const clientSignature: CertificateSignature = {
    name: contract.signerName,
    signedAt: contract.signedAt,
    strokes: contract.clientSignatureStrokes ?? [],
  }
  const objectPath = `${auth.user.id}/${contract.bookingId}/${Date.now()}-countersigned-agreement.pdf`
  const { error: uploadError } = await activeClient.storage.from('booking-contract-agreements').upload(
    objectPath,
    await createSignatureCertificate(contract, clientSignature, { name: normalizedName, signedAt, strokes }),
    { contentType: 'application/pdf', upsert: false },
  )
  if (uploadError) throw new Error('Unable to save the countersigned agreement certificate.')
  const { error } = await activeClient.rpc('countersign_and_accept_my_booking_contract_v2', {
    target_booking_id: contract.bookingId,
    signed_name: normalizedName,
    drawn_signature_strokes: strokes,
    signature_certificate_object_path: objectPath,
    response_note: responseNote.trim() || null,
  })
  if (error) throw new Error(error.message || 'Unable to countersign and accept this booking.')
  return loadBookingContract(contract.bookingId)
}
