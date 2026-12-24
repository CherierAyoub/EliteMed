import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { FacultyKey } from '../data/formations'

interface BundleMetadata {
  id: string
  slug: string
  title: string
  description: string
  faculty: FacultyKey | null
  faculty_name: string | null
  year_label: string | null
  price: number
  access_days: number
}
export type CatalogFaculty = FacultyKey
export interface CatalogCourse extends BundleMetadata {
  target_faculties: string[]
  target_years: string[]
  cover_path?: string | null
  free_from?: string | null
  free_until?: string | null
}
/** Vrai si la formation est gratuite en ce moment (période gratuite fixée par l'administration). */
export function isFreeNow(c: { free_from?: string | null; free_until?: string | null }, now = Date.now()) {
  return !!c.free_from && !!c.free_until && Date.parse(c.free_from) <= now && now < Date.parse(c.free_until)
}
/** Donne au compte connecté les formations gratuites en ce moment. Renvoie les formations obtenues. */
export async function claimFreeBundles() {
  const { data, error } = await supabase.rpc('claim_free_bundles')
  return { ids: (data ?? []) as string[], error }
}
const bundleFields = 'id,slug,title,description,faculty,faculty_name,year_label,price,access_days'
const catalogueFields = 'id,slug,title,description,faculty,faculty_name,year_label,price,access_days,target_faculties,target_years,cover_path,free_from,free_until'
function routeKey(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? 'id' : 'slug'
}
export async function fetchPublishedCourses(faculty: CatalogFaculty) {
  const { data, error } = await supabase.from('catalogue').select(catalogueFields)
    .or('faculty.eq.' + faculty + ',target_faculties.cs.{' + faculty + '}').order('title')
  return { data: (data ?? []) as CatalogCourse[], error }
}
export async function fetchAllPublishedCourses() {
  const { data, error } = await supabase.from('catalogue').select(catalogueFields).order('title')
  return { data: (data ?? []) as CatalogCourse[], error }
}
export async function fetchPublishedCourse(reference: string) {
  const { data, error } = await supabase.from('catalogue').select(catalogueFields)
    .eq(routeKey(reference), reference).maybeSingle()
  return { data: data as CatalogCourse | null, error }
}
export async function fetchContentBundle(reference: string) {
  const { data, error } = await supabase.from('bundles').select(bundleFields)
    .eq(routeKey(reference), reference).maybeSingle()
  return { data: data as BundleMetadata | null, error }
}
export async function hasCourseAccess(bundleId: string) {
  const { data, error } = await supabase.rpc('has_bundle_access', { p_bundle_id: bundleId })
  return { allowed: data === true, error }
}
export interface Material {
  id: string
  title: string
  kind: string
  media_type: string
  assets: { id: string; item_id: string; mime_type: string }[]
  links: { id: string; item_id: string; label: string }[]
}
export async function fetchCourseResources(bundleId: string) {
  const { data, error } = await supabase.from('bundle_items')
    .select('id,title,kind,media_type,assets:item_assets(id,item_id,mime_type),links:item_links(id,item_id,label)')
    .eq('bundle_id', bundleId).eq('is_published', true).order('position').order('id')
  return { data: (data ?? []) as Material[], error }
}
/** Codes renvoyés par la fonction get-asset quand un fichier est refusé. */
export type AssetDenial = 'session_limit' | 'rate_limited' | 'unavailable'

export async function getAssetLink(assetId: string): Promise<{ url?: string; denial?: AssetDenial }> {
  const { data, error } = await supabase.functions.invoke<{ url: string }>('get-asset', { body: { asset_id: assetId } })
  if (!error && data?.url) return { url: data.url }
  let code = ''
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null) as { error?: string } | null
    code = body?.error ?? ''
  }
  return { denial: code === 'session_limit' || code === 'rate_limited' ? code : 'unavailable' }
}

/** Fichiers d'aperçu gratuit d'une formation (identifiants et types seulement). */
export interface PreviewAsset { item_id: string; asset_id: string; mime_type: string }
export async function fetchPreviewAssets(bundleId: string) {
  const { data, error } = await supabase.rpc('course_preview_assets', { p_bundle_id: bundleId })
  return { data: (data ?? []) as PreviewAsset[], error }
}

/** Progression de l'étudiant connecté, par formation accessible. */
export interface CourseProgress {
  bundle_id: string
  items_total: number
  items_opened: number
  last_asset_id: string | null
  last_item_title: string | null
  last_mime_type: string | null
  last_opened_at: string | null
}
export async function fetchMyProgress() {
  const { data, error } = await supabase.rpc('my_course_progress')
  return { data: (data ?? []) as CourseProgress[], error }
}

/** Chiffres publics de la page d'accueil (arrondis côté serveur). */
export interface PublicStats { students: number; courses: number; avg_rating: number | null; reviews: number }
export async function fetchPublicStats() {
  const { data, error } = await supabase.rpc('public_stats')
  const row = Array.isArray(data) ? data[0] : data
  return { data: (row ?? null) as PublicStats | null, error }
}

/** Lien vers le lecteur intégré pour un fichier. */
export function viewerPath(courseRef: string, assetId: string, mime: string, title: string, back?: string) {
  const q = new URLSearchParams({ type: mime, titre: title })
  if (back) q.set('retour', back)
  return `/lecture/${encodeURIComponent(courseRef)}/${assetId}?${q.toString()}`
}
