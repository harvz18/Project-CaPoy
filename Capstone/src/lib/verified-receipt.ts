export interface ReceiptLineItem {
  id: string
  name: string
  serviceSubtotal: number
  platformFee: number
  totalCharge: number
  amountPaid: number
  remainingBalance: number
}

export interface VerifiedPaymentReceipt {
  paymentId: string
  verifiedAt: string
  eventName: string
  currency: 'PHP'
  environment: 'test' | 'live'
  paymentType: 'deposit' | 'full'
  items: ReceiptLineItem[]
  serviceSubtotal: number
  platformFee: number
  totalCharge: number
  amountPaid: number
  remainingBalance: number
}

const amount = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : undefined
}
const cents = (value: number) => Math.round(value * 100)
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''

export const parseVerifiedReceipt = (value: unknown): VerifiedPaymentReceipt | undefined => {
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  const paymentId = text(row.paymentId)
  const verifiedAt = text(row.verifiedAt)
  const eventName = text(row.eventName)
  if (!paymentId || !eventName || !verifiedAt || Number.isNaN(new Date(verifiedAt).getTime())
    || row.currency !== 'PHP' || (row.environment !== 'test' && row.environment !== 'live')
    || (row.paymentType !== 'deposit' && row.paymentType !== 'full') || !Array.isArray(row.items) || !row.items.length) return undefined

  const fields = ['serviceSubtotal', 'platformFee', 'totalCharge', 'amountPaid', 'remainingBalance'] as const
  const values = fields.map((field) => amount(row[field]))
  if (values.some((entry) => entry === undefined)) return undefined
  const items: ReceiptLineItem[] = []
  for (const raw of row.items) {
    if (!raw || typeof raw !== 'object') return undefined
    const item = raw as Record<string, unknown>
    const id = text(item.id)
    const name = text(item.name)
    const numbers = fields.map((field) => amount(item[field]))
    if (!id || !name || numbers.some((entry) => entry === undefined)) return undefined
    const [serviceSubtotal, platformFee, totalCharge, amountPaid, remainingBalance] = numbers as number[]
    if (cents(serviceSubtotal) + cents(platformFee) !== cents(totalCharge)
      || cents(amountPaid) + cents(remainingBalance) !== cents(totalCharge)) return undefined
    items.push({ id, name, serviceSubtotal, platformFee, totalCharge, amountPaid, remainingBalance })
  }
  const [serviceSubtotal, platformFee, totalCharge, amountPaid, remainingBalance] = values as number[]
  if (fields.some((field, index) => items.reduce((sum, item) => sum + cents(item[field]), 0) !== cents(values[index] as number))) return undefined
  return { paymentId, verifiedAt, eventName, currency: 'PHP', environment: row.environment, paymentType: row.paymentType, items, serviceSubtotal, platformFee, totalCharge, amountPaid, remainingBalance }
}

export const receiptMoney = (value: number) => new Intl.NumberFormat('en-PH', {
  style: 'currency', currency: 'PHP', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(value)

export const receiptDate = (value: string) => new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila',
}).format(new Date(value))

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character] ?? character)

export const verifiedReceiptHtml = (receipt: VerifiedPaymentReceipt) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment receipt</title>
<style>body{font:14px Arial,sans-serif;color:#242424;margin:0;padding:32px}main{max-width:720px;margin:auto}.head{border-bottom:3px solid #6b1e2e;padding-bottom:16px}h1{color:#6b1e2e;margin:8px 0}.seal{display:inline-block;border:2px solid #28664a;border-radius:24px;padding:7px 12px;color:#28664a;font-weight:bold}table{border-collapse:collapse;width:100%;margin-top:20px}th,td{border-bottom:1px solid #ddd;padding:10px 6px;text-align:left;vertical-align:top}.money{text-align:right;white-space:nowrap}.total{font-weight:bold}p{line-height:1.5}.note{color:#555;font-size:12px}@media print{body{padding:0}tr{break-inside:avoid}}</style></head>
<body><main><div class="head"><div class="seal">&#10003; PAYMENT VERIFIED</div><h1>MULTIVENT payment receipt</h1>${receipt.environment === 'test' ? '<p><strong>TEST PAYMENT</strong></p>' : ''}<p>${escapeHtml(receipt.eventName)}<br>Payment ID: ${escapeHtml(receipt.paymentId)}<br>Verified: ${escapeHtml(receiptDate(receipt.verifiedAt))} (Manila)<br>Payment: ${receipt.paymentType === 'deposit' ? 'Downpayment' : 'Full payment'}</p></div>
<table><thead><tr><th>Charge</th><th class="money">Amount</th></tr></thead><tbody>
${receipt.items.map((item) => `<tr><td>${escapeHtml(item.name)}<br><small>Service ${escapeHtml(receiptMoney(item.serviceSubtotal))} + platform fee ${escapeHtml(receiptMoney(item.platformFee))}<br>Paid ${escapeHtml(receiptMoney(item.amountPaid))}; balance after payment ${escapeHtml(receiptMoney(item.remainingBalance))}</small></td><td class="money">${escapeHtml(receiptMoney(item.totalCharge))}</td></tr>`).join('')}
<tr><td>Service subtotal</td><td class="money">${escapeHtml(receiptMoney(receipt.serviceSubtotal))}</td></tr><tr><td>Platform fee</td><td class="money">${escapeHtml(receiptMoney(receipt.platformFee))}</td></tr><tr class="total"><td>Total charge</td><td class="money">${escapeHtml(receiptMoney(receipt.totalCharge))}</td></tr><tr class="total"><td>Amount paid</td><td class="money">${escapeHtml(receiptMoney(receipt.amountPaid))}</td></tr><tr class="total"><td>Remaining balance after this payment</td><td class="money">${escapeHtml(receiptMoney(receipt.remainingBalance))}</td></tr></tbody></table><p class="note">This receipt verifies this payment only. The balance is the amount remaining immediately after this payment; later payments or adjustments are not reflected.</p></main></body></html>`
