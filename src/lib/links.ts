import { supabase } from './supabase'
import type { AssetDenial } from './courses'

/** Lien externe d'un chapitre (ex. vidéo Google Drive). L'adresse n'est jamais lue directement par un étudiant. */
export interface ItemLink { id: string; item_id: string; label: string }
export interface AdminItemLink extends ItemLink { url: string }

/** Adresse https valide, sans espace ; renvoie l'adresse nettoyée ou null. */
export function cleanLink(raw: string): string | null {
  const value = raw.trim()
  if (value.length < 12 || value.length > 2048 || /\s/.test(value)) return null
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || !u.hostname.includes('.') || u.username || u.password) return null
    return u.toString()
  } catch {
    return null
  }
}

export function linkHost(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

export async function createItemLink(link: { id: string; itemId: string; label: string; url: string }) {
  const { error } = await supabase.from('item_links').insert({
    id: link.id, item_id: link.itemId, label: link.label.trim().slice(0, 120), url: link.url,
  })
  // Relancer la même création (même id) ne crée pas de doublon.
  return { error: error?.code === '23505' ? null : error }
}

export async function deleteItemLink(id: string) {
  const { error } = await supabase.from('item_links').delete().eq('id', id)
  return { error }
}

export async function fetchBundleLinks(bundleId: string) {
  const { data, error } = await supabase.rpc('admin_list_bundle_links', { p_bundle_id: bundleId })
  return { data: (data ?? []) as AdminItemLink[], error }
}

/** Demande l'adresse au serveur (accès, limite de sessions et d'ouvertures vérifiés) et l'ouvre dans un nouvel onglet. */
export async function openItemLink(linkId: string): Promise<{ denial?: AssetDenial }> {
  // Onglet ouvert tout de suite, pendant le clic, pour ne pas être bloqué comme fenêtre surgissante.
  const tab = window.open('about:blank', '_blank')
  const { data, error } = await supabase.rpc('open_item_link', { p_link_id: linkId })
  if (error || typeof data !== 'string' || !cleanLink(data)) {
    tab?.close()
    const message = error?.message ?? ''
    return { denial: message === 'session_limit' ? 'session_limit' : message === 'rate_limited' ? 'rate_limited' : 'unavailable' }
  }
  if (tab) { tab.opener = null; tab.location.href = data } else window.location.href = data
  return {}
}
