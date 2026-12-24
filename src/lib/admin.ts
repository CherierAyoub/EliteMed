import { supabase } from './supabase'

export interface UserOverview {
  user_id: string
  email: string | null
  full_name: string | null
  phone: string | null
  created_at: string
  last_sign_in_at: string | null
  total_enrollments: number
  paid_enrollments: number
  role: string
  status: string
}

export interface AuditEntry {
  id: number
  created_at: string
  actor_id: string | null
  action: string
  entity: string
  entity_id: string
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  reason: string | null
}

export interface StudioStats {
  pending: number
  confirmed: number
  paid: number
  rejected: number
  revenue_total: number
  revenue_30d: number
  students: number
  new_students_7d: number
  top_courses: { course_title: string; paid: number }[]
}

export type CourseFaculty = 'medecine' | 'pharmacie' | 'medecine-dentaire'

export interface AdminCourse {
  id: string
  slug: string
  faculty: CourseFaculty | null
  faculty_name: string | null
  year_label: string | null
  title: string
  price: number
  access_days: number
  is_published: boolean
  archived_at: string | null
}

const courseFields = 'id,slug,faculty,faculty_name,year_label,title,price,access_days,is_published,archived_at'

/** Catalogue de gestion, y compris les formations masquées aux visiteurs. */
export async function fetchAdminCourses() {
  const { data, error } = await supabase
    .from('bundles')
    .select(courseFields)
    .order('faculty_name')
    .order('year_label')
    .order('title')
  return { data: (data ?? []) as AdminCourse[], error }
}

/** Met à jour les champs administrables; RLS limite l'écriture aux admins. */
export async function saveAdminCourse(course: AdminCourse) {
  const { data, error } = await supabase
    .from('bundles')
    .update({
      title: course.title.trim(),
      year_label: course.year_label?.trim() || null,
      faculty: course.faculty,
      faculty_name: course.faculty_name,
      price: course.price,
      access_days: course.access_days,
      is_published: course.is_published,
      updated_at: new Date().toISOString(),
    })
    .eq('id', course.id)
    .select(courseFields)
    .single()
  return { data: data as AdminCourse | null, error }
}

/** Compteurs du studio admin (inscriptions, chiffre d'affaires, étudiants). */
export async function fetchStudioStats() {
  const { data, error } = await supabase.rpc('admin_studio_stats')
  return { data: (data ?? null) as StudioStats | null, error }
}

/** Supervision des comptes : inscriptions et dernière connexion. */
export async function fetchUsersOverview() {
  const { data, error } = await supabase.rpc('admin_users_overview')
  return { data: (data ?? []) as UserOverview[], error }
}

/** Journal des décisions : inscriptions, catalogue, liens. */
export async function fetchAuditLog(limit = 100) {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)
  return { data: (data ?? []) as AuditEntry[], error }
}

/** Noms des auteurs d'actions, pour afficher le journal. */
export async function fetchProfileNames(ids: string[]) {
  const unique = Array.from(new Set(ids.filter(Boolean)))
  if (unique.length === 0) return {} as Record<string, string>

  const { data } = await supabase.from('profiles').select('id, full_name').in('id', unique)
  const map: Record<string, string> = {}
  for (const row of (data ?? []) as { id: string; full_name: string | null }[]) {
    map[row.id] = row.full_name?.trim() || 'Administrateur'
  }
  return map
}


export interface SharingSignal {
  user_id: string
  email: string | null
  full_name: string | null
  live_sessions: number
  distinct_ips: number
  sessions_in_period: number
  last_session_at: string | null
  opens_in_period: number
}

/** Comptes qui semblent partagés : trop de sessions actives ou d'adresses IP. Rien n'est bloqué automatiquement. */
export async function fetchSharingSignals(days = 30) {
  const { data, error } = await supabase.rpc('admin_sharing_signals', { p_days: days })
  return { data: (data ?? []) as SharingSignal[], error }
}

/* ---------- Comptes : suspension, accès manuels ---------- */

export async function setAccountStatus(userId: string, status: 'active' | 'suspended', reason: string) {
  return supabase.rpc('admin_set_account_status', { p_user_id: userId, p_status: status, p_reason: reason })
}

export interface UserEntitlement {
  id: string
  bundle_id: string
  starts_at: string
  expires_at: string | null
  revoked_at: string | null
  bundle: { title: string } | null
}

export async function fetchUserEntitlements(userId: string) {
  const { data, error } = await supabase.from('entitlements')
    .select('id,bundle_id,starts_at,expires_at,revoked_at,bundle:bundles(title)')
    .eq('user_id', userId).order('starts_at', { ascending: false })
  return { data: (data ?? []) as unknown as UserEntitlement[], error }
}

export async function grantAccess(userId: string, bundleId: string, reason: string, days: number | null) {
  return supabase.rpc('admin_grant', { p_user_id: userId, p_bundle_id: bundleId, p_reason: reason, p_days: days })
}

export async function extendAccess(entitlementId: string, expiresAt: string, reason: string) {
  return supabase.rpc('admin_extend', { p_entitlement_id: entitlementId, p_expires_at: expiresAt, p_reason: reason })
}

/* ---------- Invitations administrateur ---------- */

export interface AdminInvite {
  id: string
  created_by: string
  created_at: string
  expires_at: string
  redeemed_by: string | null
  redeemed_at: string | null
}

export async function fetchInvites() {
  const { data, error } = await supabase.from('admin_invites')
    .select('id,created_by,created_at,expires_at,redeemed_by,redeemed_at').order('created_at', { ascending: false }).limit(20)
  return { data: (data ?? []) as AdminInvite[], error }
}

export async function createInvite(hours: number) {
  const { data, error } = await supabase.rpc('admin_create_invite', { p_valid_hours: hours })
  return { token: (data ?? null) as string | null, error }
}

export async function redeemInvite(token: string) {
  return supabase.rpc('redeem_admin_invite', { p_token: token })
}

/* ---------- Journal complet ---------- */

export async function fetchAuditPage(page: number, size: number, entity: string) {
  let query = supabase.from('audit_log').select('*', { count: 'exact' })
    .order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
  if (entity) query = query.eq('entity', entity)
  const { data, error, count } = await query
  return { data: (data ?? []) as AuditEntry[], count: count ?? 0, error }
}

/* ---------- Contenu des formations ---------- */

export type ItemKind = 'course' | 'td' | 'tp' | 'exam' | 'summary' | 'qcm' | 'other'
export type MediaType = 'pdf' | 'video' | 'audio' | 'image' | 'document' | 'other'

export interface AdminItem {
  id: string
  bundle_id: string
  title: string
  kind: ItemKind
  media_type: MediaType
  position: number
  is_published: boolean
  is_preview: boolean
}

export interface AdminAsset {
  asset_id: string
  item_id: string
  storage_path: string
  mime_type: string
  created_at: string
}

export interface AdminBundleDetail extends AdminCourse {
  description: string
  cover_path: string | null
  free_from: string | null
  free_until: string | null
}

export async function fetchAdminBundle(id: string) {
  const { data, error } = await supabase.from('bundles').select(courseFields + ',description,cover_path,free_from,free_until').eq('id', id).maybeSingle()
  return { data: data as unknown as AdminBundleDetail | null, error }
}

export interface NewBundleInput {
  id: string
  title: string
  faculty: CourseFaculty | null
  yearLabel: string
  description: string
  price: number
  accessDays: number
  freeFrom: string | null
  freeUntil: string | null
}
/**
 * Crée une formation en brouillon avec tous ses détails. L'identifiant vient du formulaire :
 * un deuxième envoi (double clic, réseau lent, reprise après erreur) retrouve la même
 * formation au lieu d'en créer une autre.
 */
export async function createBundle(input: NewBundleInput) {
  const base = input.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'formation'
  const slug = base + '-' + input.id.slice(0, 5)
  const names: Record<CourseFaculty, string> = { medecine: 'Médecine', pharmacie: 'Pharmacie', 'medecine-dentaire': 'Médecine dentaire' }
  const { error } = await supabase.from('bundles').insert({
    id: input.id, slug, title: input.title.trim(), faculty: input.faculty, faculty_name: input.faculty ? names[input.faculty] : null,
    year_label: input.yearLabel.trim() || null, description: input.description.trim(), price: input.price,
    access_days: input.accessDays, free_from: input.freeFrom, free_until: input.freeUntil, is_published: false,
  })
  if (error?.code === '23505') {
    const existing = await supabase.from('bundles').select('id').eq('id', input.id).maybeSingle()
    if (existing.data) return { error: null }
  }
  return { error }
}

/** Ajoute un support avec un identifiant choisi par le formulaire (sans doublon en cas de reprise). */
export async function createItem(item: AdminItem) {
  const { error } = await supabase.from('bundle_items').insert({
    id: item.id, bundle_id: item.bundle_id, title: item.title.trim(), kind: item.kind, media_type: item.media_type,
    position: item.position, is_published: item.is_published, is_preview: item.is_preview,
  })
  return { error: error?.code === '23505' ? null : error }
}

export async function setBundlePublished(id: string, published: boolean) {
  return supabase.from('bundles').update({ is_published: published }).eq('id', id)
}

/** Format de support déduit du nom de fichier (PDF, vidéo, audio, image, document). */
export function mediaForFile(file: File): MediaType {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  for (const media of ['pdf', 'video', 'audio', 'image', 'document'] as MediaType[]) {
    if (EXT_GROUPS[media].includes(ext)) return media
  }
  return 'other'
}

/** Durée d'accès de la formation et période gratuite (dates ISO, ou null pour aucune). */
export async function saveBundleAccess(id: string, accessDays: number, freeFrom: string | null, freeUntil: string | null) {
  return supabase.from('bundles').update({ access_days: accessDays, free_from: freeFrom, free_until: freeUntil }).eq('id', id)
}

export async function saveBundleDetails(id: string, description: string) {
  return supabase.from('bundles').update({ description: description.trim() }).eq('id', id)
}

export async function fetchAdminItems(bundleId: string) {
  const { data, error } = await supabase.from('bundle_items')
    .select('id,bundle_id,title,kind,media_type,position,is_published,is_preview').eq('bundle_id', bundleId).order('position').order('created_at')
  return { data: (data ?? []) as AdminItem[], error }
}

export async function saveItem(item: Omit<AdminItem, 'id'> & { id?: string }) {
  const row = { bundle_id: item.bundle_id, title: item.title.trim(), kind: item.kind, media_type: item.media_type,
    position: item.position, is_published: item.is_published, is_preview: item.is_preview }
  return item.id ? supabase.from('bundle_items').update(row).eq('id', item.id) : supabase.from('bundle_items').insert(row)
}

export async function deleteItem(id: string, paths: string[]) {
  const { error } = await supabase.from('bundle_items').delete().eq('id', id)
  if (!error && paths.length) await supabase.storage.from('content').remove(paths)
  return { error }
}

export async function fetchBundleAssets(bundleId: string) {
  const { data, error } = await supabase.rpc('admin_list_bundle_assets', { p_bundle_id: bundleId })
  return { data: (data ?? []) as AdminAsset[], error }
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
/** Les seuls formats acceptés pour les fichiers de cours (même liste que le bucket "content"). */
export const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', wav: 'audio/wav',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  doc: 'application/msword', docx: DOCX, ppt: 'application/vnd.ms-powerpoint', pptx: PPTX,
  xls: 'application/vnd.ms-excel', xlsx: XLSX,
}
const EXT_GROUPS: Record<MediaType, string[]> = {
  pdf: ['pdf'],
  video: ['mp4', 'webm', 'mov'],
  audio: ['mp3', 'm4a', 'aac', 'ogg', 'wav'],
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif'],
  document: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'],
  other: Object.keys(MIME_BY_EXT),
}
/** Valeur de l'attribut accept du sélecteur de fichier, par type de support. */
export const acceptFor = (media: MediaType) => EXT_GROUPS[media].map((e) => '.' + e).join(',')
export const ASSET_MAX_BYTES = 500 * 1024 * 1024
/** Au-delà, un PDF ne peut pas recevoir le filigrane (limite de la fonction get-asset). */
export const PDF_MAX_BYTES = 20 * 1024 * 1024

/** Vérifie le fichier avant l'envoi ; renvoie le type MIME retenu ou un message d'erreur. */
export function checkAssetFile(media: MediaType, file: File): { mime: string; ext: string } | { message: string; code: 'EM_CLIENT' } {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!EXT_GROUPS[media].includes(ext)) {
    return { code: 'EM_CLIENT', message: 'Format non accepté pour ce support.' }
  }
  const mime = MIME_BY_EXT[ext]
  if (file.size === 0) return { code: 'EM_CLIENT', message: 'Le fichier est vide.' }
  if (file.size > ASSET_MAX_BYTES) return { code: 'EM_CLIENT', message: 'Le fichier dépasse 500 Mo.' }
  if (mime === 'application/pdf' && file.size > PDF_MAX_BYTES) {
    return { code: 'EM_CLIENT', message: 'Un PDF ne doit pas dépasser 20 Mo, sinon le filigrane ne peut pas être ajouté. Compressez-le ou divisez-le.' }
  }
  return { mime, ext: ext === 'jpeg' ? 'jpg' : ext }
}

/** Envoie le fichier dans le bucket privé "content", puis le rattache au support. */
export async function uploadAsset(bundleId: string, itemId: string, media: MediaType, file: File) {
  const checked = checkAssetFile(media, file)
  if ('message' in checked) return { error: checked }
  const path = `${bundleId}/${itemId}/${crypto.randomUUID()}.${checked.ext}`
  const up = await supabase.storage.from('content').upload(path, file, { contentType: checked.mime, upsert: false })
  if (up.error) return { error: up.error }
  const { error } = await supabase.from('item_assets').insert({ item_id: itemId, storage_path: path, mime_type: checked.mime })
  if (error) await supabase.storage.from('content').remove([path])
  return { error }
}

/**
 * Ajoute un fichier à un support existant, quel que soit son format : si le fichier ne correspond pas
 * au format du support (ex. une vidéo dans un support PDF), le support passe en « Autre » (formats mélangés).
 */
export async function addAssetToItem(bundleId: string, item: AdminItem, file: File) {
  let media = item.media_type
  if ('message' in checkAssetFile(media, file)) {
    const checked = checkAssetFile('other', file)
    if ('message' in checked) return { error: checked }
    media = 'other'
    const { error } = await supabase.from('bundle_items').update({ media_type: media }).eq('id', item.id)
    if (error) return { error }
  }
  return uploadAsset(bundleId, item.id, media, file)
}

export async function deleteAsset(assetId: string) {
  const { data, error } = await supabase.rpc('admin_delete_item_asset', { p_asset_id: assetId })
  if (!error && data) await supabase.storage.from('content').remove([data as string])
  return { error }
}

export async function uploadCover(bundleId: string, file: File, previous: string | null) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { error: { code: 'EM_CLIENT', message: 'La couverture doit être une image JPG, PNG ou WEBP.' }, path: null }
  if (file.size > 5 * 1024 * 1024) return { error: { code: 'EM_CLIENT', message: "L'image dépasse 5 Mo." }, path: null }
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${bundleId}/${crypto.randomUUID()}.${ext}`
  const up = await supabase.storage.from('covers').upload(path, file, { contentType: file.type, upsert: false })
  if (up.error) return { error: up.error, path: null }
  const { error } = await supabase.from('bundles').update({ cover_path: path }).eq('id', bundleId)
  if (error) { await supabase.storage.from('covers').remove([path]); return { error, path: null } }
  if (previous) await supabase.storage.from('covers').remove([previous])
  return { error: null, path }
}

export const coverUrl = (path: string | null) =>
  path ? supabase.storage.from('covers').getPublicUrl(path).data.publicUrl : null

/** Clé administrateur : vérifiée uniquement côté serveur (seul son hachage est stocké). */
export type AdminKeyResult = 'granted' | 'invalid' | 'rate_limited' | 'error'
export async function redeemAdminKey(key: string): Promise<AdminKeyResult> {
  const { data, error } = await supabase.rpc('redeem_admin_key', { p_key: key.trim() })
  if (error) return error.message.includes('rate_limited') ? 'rate_limited' : 'error'
  if (data !== true) return 'invalid'
  // Nouveau jeton : le rôle est relu et le studio devient accessible .
  await supabase.auth.refreshSession()
  return 'granted'
}
