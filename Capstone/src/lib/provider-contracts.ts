import { supabase } from './supabase'
import { validateProviderContractPdf } from './provider-contract-pdf'

export interface ProviderContractVersion {
  createdAt: string
  filename: string
  id: string
  objectPath: string
}

const contractClient = async () => {
  if (!supabase) throw new Error('Unable to connect to contract storage.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) throw new Error('Sign in to manage your contract.')
  const { data: provider, error: providerError } = await supabase.from('provider_profiles')
    .select('id').eq('user_id', data.user.id).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1).maybeSingle()
  if (providerError || !provider?.id) throw new Error('Unable to find your provider profile.')
  return { client: supabase, userId: data.user.id, providerId: provider.id }
}

export const loadProviderContract = async (): Promise<ProviderContractVersion | undefined> => {
  const { client, userId, providerId } = await contractClient()
  const { data, error } = await client.from('provider_contract_versions')
    .select('id, filename, object_path, created_at').eq('owner_id', userId).eq('provider_id', providerId).eq('is_active', true).maybeSingle()
  if (error) throw new Error('Unable to load your contract. Please try again.')
  return data ? { id: data.id, filename: data.filename, objectPath: data.object_path, createdAt: data.created_at } : undefined
}

export const uploadProviderContract = async (filename: string, content: ArrayBuffer) => {
  if (!validateProviderContractPdf(filename, content)) {
    throw new Error('Choose a valid PDF file no larger than 10 MB.')
  }
  const { client, userId } = await contractClient()
  const objectPath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`
  const { error: uploadError } = await client.storage.from('provider-contracts').upload(objectPath, content, {
    contentType: 'application/pdf', upsert: false,
  })
  if (uploadError) throw new Error('Unable to upload the PDF. Please try again.')
  const { error } = await client.rpc('activate_my_provider_contract', { target_path: objectPath, original_filename: filename })
  if (error) throw new Error('The PDF uploaded but could not be activated. Please try again.')
  return loadProviderContract()
}

export const getProviderContractUrl = async (contract: ProviderContractVersion, download = false) => {
  const { client } = await contractClient()
  const { data, error } = await client.storage.from('provider-contracts').createSignedUrl(
    contract.objectPath, 300, download ? { download: contract.filename } : undefined,
  )
  if (error || !data?.signedUrl) throw new Error('Unable to open the contract. Please try again.')
  return data.signedUrl
}
