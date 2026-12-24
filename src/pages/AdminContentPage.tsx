import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AdminNav from '../components/admin/AdminNav'
import EmptyState from '../components/ui/EmptyState'
import { isFreeNow } from '../lib/courses'
import ActionDialog from '../components/ui/ActionDialog'
import BundleCreator from '../components/admin/BundleCreator'
import { useT } from '../i18n/useT'
import { cleanLink, createItemLink, deleteItemLink, fetchBundleLinks, linkHost, type AdminItemLink } from '../lib/links'
import '../components/admin/BundleCreator.css'
import {
  coverUrl, deleteAsset, deleteItem, fetchAdminBundle, fetchAdminItems, fetchBundleAssets, saveAdminCourse,
  acceptFor, addAssetToItem, checkAssetFile, saveBundleAccess, saveBundleDetails, saveItem, uploadCover,
  type AdminAsset, type AdminBundleDetail, type AdminItem, type ItemKind, type MediaType,
} from '../lib/admin'
import { dbErrorMessage } from '../lib/errors'
import '../styles/home.css'
import '../styles/admin.css'
import { KIND_LABELS, MEDIA_LABELS } from '../data/content'
import '../styles/pages.css'

const KINDS = KIND_LABELS
const MEDIA = MEDIA_LABELS

type Note = { kind: 'ok' | 'err'; text: string } | null

/** Date locale (AAAA-MM-JJ) d'un instant ISO, pour un champ <input type="date">. */
const toDay = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Début du jour local choisi, ou début du jour suivant pour une date de fin incluse. */
const fromDay = (day: string, endOfDay = false) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d + (endOfDay ? 1 : 0)).toISOString()
}

function AccessPanel({ bundle, busy, onSave }: {
  bundle: AdminBundleDetail
  busy: boolean
  onSave: (days: number, from: string | null, until: string | null, ok: string) => void
}) {
  const t = useT()
  const [days, setDays] = useState(String(bundle.access_days))
  const [free, setFree] = useState(!!bundle.free_from)
  // free_until est le début du jour qui suit le dernier jour gratuit.
  const [until, setUntil] = useState(bundle.free_until ? toDay(new Date(Date.parse(bundle.free_until) - 1).toISOString()) : '')
  const [error, setError] = useState('')
  const [running] = useState(() => isFreeNow(bundle))

  function save() {
    const n = Number(days)
    if (!Number.isInteger(n) || n < 1) { setError(t('Entrez un nombre entier de jours, au moins 1.')); return }
    if (free && (!until || fromDay(until, true) <= new Date().toISOString())) { setError(t('Choisissez la date de fin de la période gratuite (aujourd’hui ou plus tard).')); return }
    setError('')
    onSave(n, free ? (bundle.free_from ?? new Date().toISOString()) : null, free ? fromDay(until, true) : null, 'Accès enregistré.')
  }

  return (
    <section className="panel">
      <h2>{t('Accès')}</h2>
      <label className="field"><span>{t('Durée d’accès (jours)')}</span>
        <input type="number" min={1} step={1} value={days} onChange={(e) => setDays(e.target.value)} disabled={busy} />
      </label>
      <p style={{ fontSize: 13, color: '#66758c', margin: '6px 0 14px' }}>{t('Chaque étudiant garde l’accès pendant cette durée après la validation de son paiement.')}</p>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
        <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} disabled={busy} />
        {t('Gratuite pendant une période')}
      </label>
      {free && <>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <label className="field"><span>{t('Gratuite jusqu’au (inclus)')}</span><input type="date" value={until} onChange={(e) => setUntil(e.target.value)} disabled={busy} /></label>
        </div>
        <p style={{ fontSize: 13, color: '#66758c', margin: '6px 0 0' }}>
          {t('Pendant cette période, chaque étudiant qui se connecte reçoit la formation directement, sans panier ni paiement, pour la durée d’accès ci-dessus.')}
        </p>
      </>}
      {running && <p className="note note--ok" style={{ marginTop: 10 }}>{t('Période gratuite en cours.')}</p>}
      {error && <p className="note note--err" role="alert" style={{ marginTop: 10 }}>{error}</p>}
      <button type="button" className="b b--primary" style={{ marginTop: 12 }} disabled={busy} onClick={save}>{t('Enregistrer l’accès')}</button>
    </section>
  )
}

export default function AdminContentPage() {
  const t = useT()
  const { bundleId } = useParams()
  const isNew = bundleId === 'nouveau'
  const [bundle, setBundle] = useState<AdminBundleDetail | null | undefined>(undefined)
  const [items, setItems] = useState<AdminItem[]>([])
  const [assets, setAssets] = useState<AdminAsset[]>([])
  const [links, setLinks] = useState<AdminItemLink[]>([])
  const [linkFor, setLinkFor] = useState<{ itemId: string; url: string; label: string } | null>(null)
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<(Omit<AdminItem, 'id'> & { id?: string }) | null>(null)
  const [toDelete, setToDelete] = useState<{ id: string; title: string; paths: string[] } | null>(null)
  const [busy, setBusy] = useState('')
  const location = useLocation()
  const [note, setNote] = useState<Note>(() =>
    (location.state as { created?: boolean } | null)?.created ? { kind: 'ok', text: 'Formation créée en brouillon. Ajoutez ses supports.' } : null)

  useEffect(() => { document.title = t('Contenu de la formation') + ' — EliteMed' }, [t])

  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!bundleId || isNew) return
    let active = true
    Promise.all([fetchAdminBundle(bundleId), fetchAdminItems(bundleId), fetchBundleAssets(bundleId), fetchBundleLinks(bundleId)]).then(([b, i, a, l]) => {
      if (!active) return
      setBundle(b.data); setItems(i.data); setAssets(a.data); setLinks(l.data); setDescription(b.data?.description ?? '')
    })
    return () => { active = false }
  }, [bundleId, isNew, version])

  async function act(key: string, action: () => PromiseLike<{ error: { message?: string } | null }>, ok: string) {
    setBusy(key); setNote(null)
    const { error } = await action()
    setBusy('')
    setNote(error ? { kind: 'err', text: dbErrorMessage(error) } : { kind: 'ok', text: ok })
    if (!error) setVersion((v) => v + 1)
    return !error
  }

  if (isNew) {
    return <><Navbar /><main className="admin pg"><div className="container">
      <header className="pg__head"><div><h1>{t('Nouvelle formation')}</h1><p>{t('Remplissez tout sur cette page : détails, prix, couverture, chapitres et fichiers. La formation est créée en un seul clic.')}</p></div></header><AdminNav /><BundleCreator />
    </div></main><Footer /></>
  }

  const cover = coverUrl(bundle?.cover_path ?? null)

  return (
    <>
      <Navbar />
      <main className="admin pg">
        <div className="container">
          <Link to="/admin/catalogue" className="pg__back">← {t('Retour au catalogue')}</Link>
          <header className="pg__head">
            <div>
              <h1>{bundle?.title ?? t('Contenu de la formation')}</h1>
              <p>{t('Supports, fichiers, description et couverture.')}</p>
            </div>
            {bundle && <span className={'tag ' + (bundle.is_published ? 'tag--ok' : 'tag--off')}>{bundle.is_published ? t('Publié') : t('Brouillon')}</span>}
          </header>
          <AdminNav />
          {note && <p className={'note note--' + note.kind} role={note.kind === 'err' ? 'alert' : 'status'} style={{ marginBottom: 16 }}>{t(note.text)}</p>}
          {bundle === undefined ? <p role="status">{t('Chargement…')}</p> : bundle === null ? (
            <EmptyState sticker="notFound" title={t('Formation introuvable')} action={<Link to="/admin/catalogue" className="b b--ghost">{t('Retour au catalogue')}</Link>} />
          ) : (
            <div className="pg__grid">
              <div className="pg__stack">
                <section className="panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                    <h2 style={{ margin: 0 }}>{t('Supports')}</h2>
                    <button type="button" className="b b--primary b--sm" onClick={() => setDraft({ bundle_id: bundle.id, title: '', kind: 'course', media_type: 'pdf', position: items.length + 1, is_published: true, is_preview: false })}>
                      {t('Ajouter un support')}
                    </button>
                  </div>
                  {draft && (
                    <div className="panel" style={{ marginTop: 14, background: '#f8faff' }}>
                      <div className="form-grid">
                        <label className="field full"><span>{t('Titre du support')}</span><input value={draft.title} maxLength={150} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
                        <label className="field"><span>{t('Type')}</span>
                          <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as ItemKind })}>
                            {(Object.keys(KINDS) as ItemKind[]).map((k) => <option key={k} value={k}>{t(KINDS[k])}</option>)}
                          </select>
                        </label>
                        <label className="field"><span>{t('Format')}</span>
                          <select value={draft.media_type} onChange={(e) => setDraft({ ...draft, media_type: e.target.value as MediaType })}>
                            {(Object.keys(MEDIA) as MediaType[]).map((k) => <option key={k} value={k}>{t(MEDIA[k])}</option>)}
                          </select>
                        </label>
                        <label className="field"><span>{t('Ordre')}</span><input type="number" min={0} value={draft.position} onChange={(e) => setDraft({ ...draft, position: Number(e.target.value) })} /></label>
                        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={draft.is_published} onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })} /> {t('Visible par les étudiants')}</label>
                        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={draft.is_preview} onChange={(e) => setDraft({ ...draft, is_preview: e.target.checked })} /> {t('Aperçu gratuit (ouvert à tout compte connecté)')}</label>
                      </div>
                      <div className="btn-row">
                        <button type="button" className="b b--primary b--sm" disabled={busy !== '' || draft.title.trim().length < 2}
                          onClick={() => act('item', () => saveItem(draft), 'Support enregistré.').then(() => setDraft(null))}>{t('Enregistrer')}</button>
                        <button type="button" className="b b--ghost b--sm" onClick={() => setDraft(null)}>{t('Annuler')}</button>
                      </div>
                    </div>
                  )}
                  {items.length === 0 && !draft ? (
                    <EmptyState compact sticker="resources" title={t('Aucune ressource pour le moment')} text={t('Ajoutez un premier support, puis joignez-lui un fichier.')} />
                  ) : (
                    <ul className="list" style={{ marginTop: 14 }}>
                      {items.map((item) => {
                        const files = assets.filter((a) => a.item_id === item.id)
                        return (
                          <li key={item.id} className="list-row" style={{ alignItems: 'flex-start' }}>
                            <div className="list-row__main">
                              <strong>{item.position}. {item.title}</strong>
                              <small>{t(KINDS[item.kind])} · {t(MEDIA[item.media_type])} · {item.is_published ? t('Visible') : t('Masqué')}{item.is_preview ? ' · ' + t('Aperçu gratuit') : ''}</small>
                              <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, fontSize: 13 }}>
                                {files.map((f) => (
                                  <li key={f.asset_id}>
                                    <span dir="ltr">{f.storage_path.split('/').pop()}</span> <small>({f.mime_type})</small>{' '}
                                    <button type="button" className="b b--link" disabled={busy !== ''} onClick={() => act('asset', () => deleteAsset(f.asset_id), 'Fichier supprimé.')}>{t('Supprimer')}</button>
                                  </li>
                                ))}
                                {links.filter((l) => l.item_id === item.id).map((l) => (
                                  <li key={l.id}>
                                    🔗 {l.label ? l.label + ' · ' : ''}<a href={l.url} target="_blank" rel="noreferrer" dir="ltr">{linkHost(l.url)}</a>{' '}
                                    <button type="button" className="b b--link" disabled={busy !== ''} onClick={() => act('link', () => deleteItemLink(l.id), 'Lien supprimé.')}>{t('Supprimer')}</button>
                                  </li>
                                ))}
                              </ul>
                              {linkFor?.itemId === item.id && (
                                <form className="creator__link-form" onSubmit={(e) => {
                                  e.preventDefault()
                                  const url = cleanLink(linkFor.url)
                                  if (!url) { setNote({ kind: 'err', text: 'Collez une adresse complète qui commence par https://' }); return }
                                  void act('link' + item.id, () => createItemLink({ id: crypto.randomUUID(), itemId: item.id, label: linkFor.label, url }), 'Lien ajouté.')
                                    .then((ok) => { if (ok) setLinkFor(null) })
                                }}>
                                  <label className="field"><span>{t('Adresse du lien')}</span>
                                    <input type="url" dir="ltr" value={linkFor.url} autoFocus placeholder="https://drive.google.com/file/d/…"
                                      onChange={(e) => setLinkFor({ ...linkFor, url: e.target.value })} />
                                  </label>
                                  <label className="field"><span>{t('Nom affiché (facultatif)')}</span>
                                    <input value={linkFor.label} maxLength={120} onChange={(e) => setLinkFor({ ...linkFor, label: e.target.value })} />
                                  </label>
                                  <div className="creator__link-actions">
                                    <button type="submit" className="b b--primary b--sm" disabled={busy !== ''}>{busy === 'link' + item.id ? t('Ajout…') : t('Ajouter le lien')}</button>
                                    <button type="button" className="b b--ghost b--sm" onClick={() => setLinkFor(null)}>{t('Annuler')}</button>
                                  </div>
                                </form>
                              )}
                            </div>
                            <div className="list-row__side">
                              <label className="b b--ghost b--sm" style={{ cursor: 'pointer' }}>
                                {busy === 'upload' + item.id ? t('Envoi…') : t('Joindre des fichiers')}
                                <input type="file" hidden multiple accept={acceptFor('other')} disabled={busy !== ''}
                                  onChange={(e) => {
                                    const picked = Array.from(e.target.files ?? []); e.target.value = ''
                                    if (picked.length) void act('upload' + item.id, async () => {
                                      let current = item
                                      for (const f of picked) {
                                        const { error } = await addAssetToItem(bundle.id, current, f)
                                        if (error) return { error }
                                        if ('message' in checkAssetFile(current.media_type, f)) current = { ...current, media_type: 'other' }
                                      }
                                      return { error: null }
                                    }, picked.length > 1 ? 'Fichiers ajoutés.' : 'Fichier ajouté.')
                                  }} />
                              </label>
                              <button type="button" className="b b--ghost b--sm" disabled={busy !== ''} onClick={() => setLinkFor({ itemId: item.id, url: '', label: '' })}>{t('Ajouter un lien')}</button>
                              <button type="button" className="b b--ghost b--sm" onClick={() => setDraft({ ...item })}>{t('Modifier')}</button>
                              <button type="button" className="b b--ghost b--sm" disabled={busy !== ''}
                                onClick={() => setToDelete({ id: item.id, title: item.title, paths: files.map((f) => f.storage_path) })}>{t('Supprimer')}</button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>

                <section className="panel">
                  <h2>{t('Description')}</h2>
                  <label className="field"><span className="sr-only">{t('Description')}</span>
                    <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} style={{ minHeight: 140 }} />
                  </label>
                  <div className="btn-row"><button type="button" className="b b--primary" disabled={busy !== ''} onClick={() => act('desc', () => saveBundleDetails(bundle.id, description), 'Description enregistrée.')}>{t('Enregistrer')}</button></div>
                </section>
              </div>

              <aside className="pg__stack">
                <section className="panel">
                  <h2>{t('Couverture')}</h2>
                  {cover ? <img src={cover} alt="" style={{ width: '100%', borderRadius: 10, aspectRatio: '16 / 9', objectFit: 'cover' }} />
                    : <p>{t('Aucune image. Format conseillé : 1280 × 720, JPG, PNG ou WEBP, 5 Mo maximum.')}</p>}
                  <label className="b b--ghost" style={{ cursor: 'pointer', marginTop: 12 }}>
                    {busy === 'cover' ? t('Envoi…') : t('Choisir une image')}
                    <input type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={busy !== ''}
                      onChange={(e) => {
                        const f = e.target.files?.[0]; e.target.value = ''
                        if (!f) return
                        if (f.size > 5 * 1024 * 1024) { setNote({ kind: 'err', text: 'Le fichier dépasse 5 Mo.' }); return }
                        void act('cover', () => uploadCover(bundle.id, f, bundle.cover_path), 'Couverture mise à jour.')
                      }} />
                  </label>
                </section>
                <AccessPanel key={bundle.id + ':' + version} bundle={bundle} busy={busy !== ''}
                  onSave={(days, from, until, ok) => act('access', () => saveBundleAccess(bundle.id, days, from, until), ok)} />
                <section className="panel">
                  <h2>{t('Publication')}</h2>
                  <p>{t('Une formation n’est visible qu’avec au moins un support visible.')}</p>
                  <button type="button" className={'b ' + (bundle.is_published ? 'b--ghost' : 'b--primary')} disabled={busy !== ''}
                    onClick={() => act('pub', () => saveAdminCourse({ ...bundle, is_published: !bundle.is_published }), bundle.is_published ? 'Formation masquée.' : 'Formation publiée.')}>
                    {bundle.is_published ? t('Masquer la formation') : t('Publier la formation')}
                  </button>
                </section>
              </aside>
            </div>
          )}
        </div>
        <ActionDialog open={toDelete !== null} tone="danger" title={t('Supprimer ce support et ses fichiers ?')} confirmLabel={t('Supprimer')}
          onClose={() => setToDelete(null)}
          onConfirm={() => {
            const target = toDelete
            setToDelete(null)
            if (target) void act('del', () => deleteItem(target.id, target.paths), 'Support supprimé.')
          }}>
          <p>{toDelete?.title} · {t('Les fichiers seront supprimés définitivement.')}</p>
        </ActionDialog>
      </main>
      <Footer />
    </>
  )
}
