import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
}

type CheckoutPreparation = {
  amount: number
  amountCentavos: number
  attemptId: string
  checkoutReference: string
  checkoutUrl?: string
  currency: 'PHP'
  eventName?: string
  status: 'created' | 'creating_checkout' | 'checkout_created'
}

const json = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), {
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  status,
})

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const messageFrom = (value: unknown, fallback: string) => {
  if (!value || typeof value !== 'object') return fallback
  const record = value as { code?: unknown; detail?: unknown; message?: unknown }
  for (const candidate of [record.detail, record.message, record.code]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  }
  return fallback
}

const parseMethods = (environment: 'test' | 'live') => {
  const configured = Deno.env.get('PAYMONGO_PAYMENT_METHOD_TYPES')
  if (!configured) return environment === 'test' ? ['card'] : ['qrph']
  try {
    const parsed = JSON.parse(configured)
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((item) => typeof item === 'string')) {
      return parsed
    }
  } catch {
    // The safe QR Ph default is supported by PayMongo's hosted-checkout quick start.
  }
  // QR Ph's test-mode QR can still be payable.  Keep a sandbox checkout
  // safely card-only whenever the optional method configuration is absent or
  // malformed; production retains the established QR Ph fallback.
  return environment === 'test' ? ['card'] : ['qrph']
}

type ClientPaymentMethod = 'eWallet' | 'bankTransfer'
type ProcessorAccount = 'primary' | 'fallback'

type PaymongoGateway = {
  account: ProcessorAccount
  secret: string
}

const isPaymongoSecretForEnvironment = (secret: string, environment: 'test' | 'live') =>
  environment === 'test' ? secret.startsWith('sk_test_') : secret.startsWith('sk_live_')

// A timeout is deliberately not a failover condition. PayMongo may have
// received the request even when the client did not receive its response.
// Retrying that account with the same idempotency key is safe; creating a
// checkout in another merchant account is not.
const isDefinitiveAuthorizationFailure = (status: number) => status === 401 || status === 403

const methodsForClientSelection = (method: ClientPaymentMethod, environment: 'test' | 'live') => {
  // `bankTransfer` is retained only as the mobile app's legacy value.  The
  // hosted PayMongo experience labels it Card and opens the card channel.
  if (method === 'bankTransfer') return ['card']
  // QR Ph test codes may still be payable.  Test e-wallet demos use only
  // PayMongo's simulated redirect channels; QR Ph remains available in live
  // checkout once the merchant intentionally enables it.
  return environment === 'test' ? ['gcash', 'paymaya'] : ['gcash', 'paymaya', 'qrph']
}

const configuredReturnUrl = (name: string) => {
  const value = Deno.env.get(name)?.trim()
  // The public mobile domain is a harmless UX return fallback. A redirect is
  // never treated as payment proof; the signed webhook remains authoritative.
  return value && /^https:\/\//i.test(value) ? value : 'https://mobile.multivent.org'
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const environment = Deno.env.get('PAYMONGO_ENVIRONMENT') === 'live' ? 'live' : 'test'
  const primaryPaymongoSecret = Deno.env.get('PAYMONGO_SECRET_KEY') ?? ''
  const fallbackPaymongoSecret = Deno.env.get('PAYMONGO_FALLBACK_SECRET_KEY') ?? ''
  const fallbackEnabled = Deno.env.get('PAYMONGO_FALLBACK_ENABLED') === 'true'
  const authorization = request.headers.get('Authorization') ?? ''
  const primaryConfigured = isPaymongoSecretForEnvironment(primaryPaymongoSecret, environment)
  const fallbackConfigured = fallbackEnabled && isPaymongoSecretForEnvironment(fallbackPaymongoSecret, environment)
  if (!supabaseUrl || !anonKey || !serviceRoleKey || (!primaryConfigured && !fallbackConfigured)) {
    return json({ error: 'PayMongo checkout is not configured.' }, 503)
  }
  if (!authorization.startsWith('Bearer ')) return json({ error: 'Authentication is required.' }, 401)

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: authData, error: authError } = await userClient.auth.getUser()
  if (authError || !authData.user) return json({ error: 'Invalid session.' }, 401)

  let body: { eventId?: unknown; paymentMethod?: unknown; paymentType?: unknown; termsAccepted?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'A JSON request body is required.' }, 400)
  }
  if (typeof body.eventId !== 'string' || !uuidPattern.test(body.eventId)) {
    return json({ error: 'A valid eventId is required.' }, 400)
  }
  if (body.paymentType !== 'deposit' && body.paymentType !== 'full') {
    return json({ error: 'A valid payment type is required.' }, 400)
  }
  if (body.paymentMethod !== undefined && body.paymentMethod !== 'eWallet' && body.paymentMethod !== 'bankTransfer') {
    return json({ error: 'A valid payment method is required.' }, 400)
  }
  if (body.termsAccepted !== true) return json({ error: 'Accept the booking and cancellation terms first.' }, 400)

  const { data: preparedData, error: preparedError } = await userClient.rpc('prepare_my_paymongo_checkout_v16', {
    selected_payment_type: body.paymentType,
    target_environment: environment,
    target_event_id: body.eventId,
    terms_accepted: true,
  })
  if (preparedError) return json({ error: preparedError.message }, 409)
  const prepared = preparedData as CheckoutPreparation | null
  if (!prepared?.attemptId || !prepared.checkoutReference) {
    return json({ error: 'The server returned an invalid payment attempt.' }, 500)
  }
  if (prepared.status === 'checkout_created' && prepared.checkoutUrl) {
    return json({ attemptId: prepared.attemptId, checkoutUrl: prepared.checkoutUrl, reused: true })
  }
  if (prepared.status === 'creating_checkout') {
    return json({ error: 'Your checkout is being prepared. Please try again shortly.' }, 409)
  }
  if (!Number.isInteger(prepared.amountCentavos) || prepared.amountCentavos <= 0) {
    return json({ error: 'The server returned an invalid payment attempt.' }, 500)
  }

  const { data: claimed, error: claimError } = await userClient.rpc('claim_my_paymongo_checkout_v16', {
    target_attempt_id: prepared.attemptId,
  })
  if (claimError) return json({ error: claimError.message }, 409)
  if (claimed !== true) return json({ error: 'Your checkout is already being prepared. Please try again shortly.' }, 409)

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  try {
    const checkoutPayload = JSON.stringify({
      data: {
        attributes: {
          cancel_url: configuredReturnUrl('PAYMONGO_CANCEL_URL'),
          description: `MULTIVENT reservation for ${prepared.eventName ?? 'your event'}`,
          line_items: [{
            amount: prepared.amountCentavos,
            currency: prepared.currency,
            name: `MULTIVENT ${body.paymentType === 'full' ? 'full payment' : 'downpayment'}`,
            quantity: 1,
          }],
          metadata: {
            multivent_attempt_id: prepared.attemptId,
            multivent_checkout_reference: prepared.checkoutReference,
            multivent_event_id: body.eventId,
            multivent_requested_payment_method: body.paymentMethod ?? 'legacy',
          },
          payment_method_types: body.paymentMethod
            ? methodsForClientSelection(body.paymentMethod as ClientPaymentMethod, environment)
            : parseMethods(environment),
          reference_number: prepared.checkoutReference,
          success_url: configuredReturnUrl('PAYMONGO_SUCCESS_URL'),
        },
      },
    })

    const { data: storedRoute, error: routeError } = await admin.rpc('get_paymongo_checkout_processor_v16', {
      target_attempt_id: prepared.attemptId,
    })
    if (routeError || (storedRoute !== 'primary' && storedRoute !== 'fallback')) {
      return json({ error: routeError?.message ?? 'Unable to determine the payment processor safely.' }, 500)
    }

    const primaryGateway: PaymongoGateway | null = primaryConfigured
      ? { account: 'primary', secret: primaryPaymongoSecret }
      : null
    const fallbackGateway: PaymongoGateway | null = fallbackConfigured
      ? { account: 'fallback', secret: fallbackPaymongoSecret }
      : null

    const routeAttemptTo = async (account: ProcessorAccount) => {
      const { data, error } = await admin.rpc('set_paymongo_checkout_processor_v16', {
        target_attempt_id: prepared.attemptId,
        target_processor_account: account,
      })
      if (error || data !== account) throw new Error(error?.message ?? 'Unable to lock the payment processor safely.')
    }

    let gateway: PaymongoGateway | null = storedRoute === 'fallback' ? fallbackGateway : primaryGateway
    // A removed or malformed primary secret is an account-configuration
    // failure, so this is safe to route before any API call is made.
    if (!gateway && storedRoute === 'primary' && fallbackGateway) {
      await routeAttemptTo('fallback')
      gateway = fallbackGateway
    }
    if (!gateway) {
      await admin.rpc('fail_paymongo_checkout_attempt_v16', {
        failure_message: 'The assigned PayMongo merchant account is unavailable.',
        target_attempt_id: prepared.attemptId,
      })
      return json({ error: 'Payment checkout is temporarily unavailable. Please try again later.' }, 503)
    }

    const createCheckout = async (selectedGateway: PaymongoGateway) => {
      const paymongoHeaders = {
        Authorization: `Basic ${btoa(`${selectedGateway.secret}:`)}`,
        'Content-Type': 'application/json',
        // The account name is part of the key because PayMongo scopes keys to
        // the secret key. A retry on the same account therefore returns the
        // original Checkout Session instead of creating a duplicate.
        'Idempotency-Key': `multivent-checkout:${prepared.attemptId}:${selectedGateway.account}`,
      }
      let response = await fetch('https://api.paymongo.com/v2/checkout_sessions', {
        method: 'POST',
        headers: paymongoHeaders,
        body: checkoutPayload,
      })
      // Some established PayMongo merchant accounts still expose hosted checkout
      // creation only through the compatible V1 resource path.
      if (response.status === 404) {
        response = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
          method: 'POST',
          headers: paymongoHeaders,
          body: checkoutPayload,
        })
      }
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null
      const resource = payload?.data as { id?: unknown; attributes?: { checkout_url?: unknown } } | undefined
      return {
        response,
        payload,
        checkoutSessionId: typeof resource?.id === 'string' ? resource.id : '',
        checkoutUrl: typeof resource?.attributes?.checkout_url === 'string' ? resource.attributes.checkout_url : '',
      }
    }

    let checkout = await createCheckout(gateway)
    const checkoutIsValid = () => checkout.response.ok
      && Boolean(checkout.checkoutSessionId)
      && /^https:\/\/checkout\.paymongo\.com\//i.test(checkout.checkoutUrl)

    // Cross-account failover is deliberately narrow: only an explicit 401/403
    // proves the primary account did not create a Checkout Session. Network,
    // 5xx, and rate-limit failures remain safely retryable on the same account.
    if (!checkoutIsValid() && gateway.account === 'primary' && fallbackGateway
      && isDefinitiveAuthorizationFailure(checkout.response.status)) {
      await routeAttemptTo('fallback')
      gateway = fallbackGateway
      checkout = await createCheckout(gateway)
    }

    if (!checkoutIsValid()) {
      const errors = Array.isArray(checkout.payload?.errors) ? checkout.payload.errors : []
      const message = messageFrom(
        errors[0],
        messageFrom(checkout.payload, 'PayMongo could not create a checkout session.'),
      )
      await admin.rpc('fail_paymongo_checkout_attempt_v16', {
        failure_message: message,
        target_attempt_id: prepared.attemptId,
      })
      return json({ error: message }, 502)
    }

    const { data: recorded, error: recordError } = await admin.rpc('record_paymongo_checkout_session_v16', {
      external_checkout_session_id: checkout.checkoutSessionId,
      external_checkout_url: checkout.checkoutUrl,
      target_attempt_id: prepared.attemptId,
    })
    if (recordError || !recorded || typeof (recorded as { checkoutUrl?: unknown }).checkoutUrl !== 'string') {
      return json({ error: recordError?.message ?? 'Checkout session was created but could not be recorded safely.' }, 500)
    }
    return json({ attemptId: prepared.attemptId, checkoutUrl: (recorded as { checkoutUrl: string }).checkoutUrl })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create a PayMongo checkout session.'
    await admin.rpc('fail_paymongo_checkout_attempt_v16', {
      failure_message: message,
      target_attempt_id: prepared.attemptId,
    })
    return json({ error: 'Unable to create a PayMongo checkout session.' }, 502)
  }
})
