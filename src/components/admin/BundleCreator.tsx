import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  acceptFor, checkAssetFile, createBundle, createItem, mediaForFile, setBundlePublished, uploadAsset, uploadCover,
  type CourseFaculty, type ItemKind, type MediaType,
} from '../../lib/admin'
import { KIND_LABELS, MEDIA_LABELS } from '../../data/content'
import { yearOptions } from '../../data/formations'
import { dbErrorMessage } from '../../lib/errors'
import { cleanLink, createItemLink, linkHost } from '../../lib/links'
import { useT } from '../../i18n/useT'
import { BadgeCheck, CloseIcon, PlusSquare } from '../ui/Icons'
import './BundleCreator.css'

const FACULTIES: Record<CourseFaculty, string> = { medecine: 'Médecine', pharmacie: 'Pharmacie', 'medecine-dentaire': 'Médecine dentaire' }

interface Chapter {
  key: string
  title: string
  kind: ItemKind
  media: MediaType
  files: File[]
  links: { key: string; label: string; url: string }[]
  linkUrl: string
  linkLabel: string
  linkOpen: boolean
  visible: boolean
  preview: boolean
}
const newChapter = (): Chapter => ({ key: crypto.randomUUID(), title: '', kind: 'course', media: 'pdf', files: [], links: [], linkUrl: '', linkLabel: '', linkOpen: false, visible: true, preview: false })

/** Début du jour local choisi (ou du jour suivant, pour une date de fin incluse), en ISO. */
const dayToIso = (day: string, endOfDay = false) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d + (endOfDay ? 1 : 0)).toISOString()
}

type Step = { key: string; label: string; state: 'todo' | 'run' | 'done' | 'err' }

/**
 * Création d'une formation complète en une fois : détails, couverture, chapitres et fichiers.
 * Chaque étape réussie est mémorisée : après une erreur, « Reprendre » continue là où l'envoi
 * s'est arrêté, sans créer de doublon (les identifiants sont fixés par le formulaire).
 */
export default function BundleCreator() {
  const t = useT()
  const navigate = useNavigate()
  const [bundleId] = useState(() => crypto.randomUUID())
  const [title, setTitle] = useState('')
  const [faculty, setFaculty] = useState<CourseFaculty>('medecine')
  const [year, setYear] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [days, setDays] = useState('365')
  const [cover, setCover] = useState<File | null>(null)
  const [free, setFree] = useState(false)
  const [freeTo, setFreeTo] = useState('')
  const [publish, setPublish] = useState(true)
  const [chapters, setChapters] = useState<Chapter[]>([newChapter()])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [steps, setSteps] = useState<Step[]>([])
  const [failure, setFailure] = useState('')
  const [running, setRunning] = useState(false)
  // Étapes déjà réussies (survit aux nouveaux essais) et identifiants stables des supports.
  const done = useRef(new Set<string>())
  const itemIds = useRef(new Map<string, string>())
  const coverUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : ''), [cover])
  const [created, setCreated] = useState(false)
  // Un chapitre laissé vide (sans titre ni fichier) est simplement ignoré.
  const filled = chapters.filter((c) => c.title.trim() || c.files.length || c.links.length)
  const locked = running || created

  const update = (key: string, patch: Partial<Chapter>) =>
    setChapters((list) => list.map((c) => (c.key === key ? { ...c, ...patch } : c)))
  const move = (index: number, by: number) => setChapters((list) => {
    const next = [...list]
    const [row] = next.splice(index, 1)
    next.splice(index + by, 0, row)
    return next
  })

  function pickFiles(chapter: Chapter, picked: File[]) {
    if (!picked.length) return
    // Un chapitre peut mélanger les formats (PDF, vidéo, Word…) : il passe alors en « Autre ».
    const kinds = new Set([...(chapter.files.length ? [chapter.media] : []), ...picked.map(mediaForFile)])
    const media: MediaType = kinds.size === 1 ? [...kinds][0] : 'other'
    const bad = picked.map((f) => checkAssetFile(media, f)).find((r) => 'message' in r)
    if (bad && 'message' in bad) { setErrors((e) => ({ ...e, [chapter.key]: t(bad.message) })); return }
    setErrors((e) => ({ ...e, [chapter.key]: '' }))
    const name = picked[0].name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
    update(chapter.key, { files: [...chapter.files, ...picked], media, title: chapter.title || name })
  }

  function addLink(chapter: Chapter) {
    const url = cleanLink(chapter.linkUrl)
    if (!url) { setErrors((e) => ({ ...e, [chapter.key]: t('Collez une adresse complète qui commence par https://') })); return }
    setErrors((e) => ({ ...e, [chapter.key]: '' }))
    const media = chapter.files.length || chapter.links.length ? chapter.media : 'video'
    update(chapter.key, {
      links: [...chapter.links, { key: crypto.randomUUID(), label: chapter.linkLabel.trim(), url }],
      linkUrl: '', linkLabel: '', linkOpen: false, media, title: chapter.title || chapter.linkLabel.trim(),
    })
  }

  function validate() {
    const found: Record<string, string> = {}
    if (title.trim().length < 3) found.title = t('Au moins 3 caractères.')
    if (!year) found.year = t('Choisissez l’année.')
    if (price === '' || !(Number(price) >= 0)) found.price = t('Indiquez un prix (0 ou plus).')
    if (!Number.isInteger(Number(days)) || Number(days) < 1) found.days = t('Entrez un nombre entier de jours, au moins 1.')
    if (free && (!freeTo || dayToIso(freeTo, true) <= new Date().toISOString())) found.free = t('Choisissez la date de fin de la période gratuite (aujourd’hui ou plus tard).')
    if (cover && (!['image/jpeg', 'image/png', 'image/webp'].includes(cover.type) || cover.size > 5 * 1024 * 1024)) {
      found.cover = t('La couverture doit être une image JPG, PNG ou WEBP de 5 Mo maximum.')
    }
    filled.forEach((c) => {
      if (c.title.trim().length < 2) found[c.key] = t('Donnez un titre à ce chapitre.')
      else if (c.linkUrl.trim()) found[c.key] = t('Cliquez sur « Ajouter le lien » ou videz le champ du lien.')
    })
    if (publish && !filled.some((c) => c.visible && (c.files.length || c.links.length))) {
      found.publish = t('Pour publier tout de suite, ajoutez au moins un chapitre visible avec un fichier ou un lien.')
    }
    setErrors(found)
    const ok = Object.keys(found).length === 0
    setFailure(ok ? '' : t('Corrigez les champs signalés en rouge, puis réessayez.'))
    // Amène l'administrateur sur le premier champ à corriger, même s'il est loin dans la page.
    if (!ok) requestAnimationFrame(() => document.querySelector('.creator__err')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return ok
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (running || !validate()) return
    setRunning(true)

    const plan: { key: string; label: string; run: () => PromiseLike<{ error: { message?: string; code?: string } | null }> }[] = []
    plan.push({ key: 'bundle', label: t('Création de la formation'), run: () => createBundle({
      id: bundleId, title, faculty, yearLabel: year, description, price: Number(price), accessDays: Number(days),
      freeFrom: free ? new Date().toISOString() : null, freeUntil: free ? dayToIso(freeTo, true) : null,
    }) })
    if (cover) plan.push({ key: 'cover', label: t('Couverture'), run: () => uploadCover(bundleId, cover, null) })
    filled.forEach((c, i) => {
      if (!itemIds.current.has(c.key)) itemIds.current.set(c.key, crypto.randomUUID())
      const itemId = itemIds.current.get(c.key)!
      plan.push({ key: 'item:' + c.key, label: t('Chapitre {n}', { n: i + 1 }) + ' · ' + c.title.trim(), run: () => createItem({
        id: itemId, bundle_id: bundleId, title: c.title, kind: c.kind, media_type: c.media, position: i,
        is_published: c.visible, is_preview: c.preview,
      }) })
      c.files.forEach((f, j) => plan.push({
        key: 'file:' + c.key + ':' + j + ':' + f.name, label: '↳ ' + f.name,
        run: () => uploadAsset(bundleId, itemId, c.media, f),
      }))
      c.links.forEach((l) => plan.push({
        key: 'link:' + l.key, label: '↳ ' + (l.label || linkHost(l.url)),
        run: () => createItemLink({ id: l.key, itemId, label: l.label, url: l.url }),
      }))
    })
    if (publish) plan.push({ key: 'publish', label: t('Publication'), run: () => setBundlePublished(bundleId, true) })

    setSteps(plan.map((s) => ({ key: s.key, label: s.label, state: done.current.has(s.key) ? 'done' : 'todo' })))
    for (const s of plan) {
      if (done.current.has(s.key)) continue
      setSteps((list) => list.map((x) => (x.key === s.key ? { ...x, state: 'run' } : x)))
      const { error } = await s.run()
      if (error) {
        setSteps((list) => list.map((x) => (x.key === s.key ? { ...x, state: 'err' } : x)))
        setFailure(t(dbErrorMessage(error)))
        setRunning(false)
        return
      }
      done.current.add(s.key)
      if (s.key === 'bundle') setCreated(true)
      setSteps((list) => list.map((x) => (x.key === s.key ? { ...x, state: 'done' } : x)))
    }
    navigate('/admin/contenu/' + bundleId, { replace: true, state: { created: true } })
  }

  const fileCount = filled.reduce((n, c) => n + c.files.length, 0)
  const linkCount = filled.reduce((n, c) => n + c.links.length, 0)
  return (
    <form className="creator" onSubmit={submit} noValidate aria-busy={running}>
      <fieldset disabled={locked} className="creator__main">
        <section className="panel">
          <h2><span className="creator__num">1</span>{t('Détails')}</h2>
          <div className="form-grid">
            <label className="field full"><span>{t('Titre')}</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={150} placeholder={t('Ex. : Anatomie — Membre supérieur')} />
              {errors.title && <small className="creator__err">{errors.title}</small>}
            </label>
            <label className="field"><span>{t('Faculté')}</span>
              <select value={faculty} onChange={(e) => {
                const next = e.target.value as CourseFaculty
                setFaculty(next)
                if (!yearOptions(next).includes(year)) setYear('')
              }}>
                {(Object.keys(FACULTIES) as CourseFaculty[]).map((f) => <option key={f} value={f}>{t(FACULTIES[f])}</option>)}
              </select>
            </label>
            <label className="field"><span>{t('Année')}</span>
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="">{t('Choisir l’année')}</option>
                {yearOptions(faculty).map((y) => <option key={y} value={y}>{t(y)}</option>)}
              </select>
              {errors.year && <small className="creator__err">{errors.year}</small>}
            </label>
            <label className="field full"><span>{t('Description')}</span>
              <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000}
                placeholder={t('Ce que l’étudiant trouvera dans cette formation.')} />
            </label>
          </div>
        </section>

        <section className="panel">
          <h2><span className="creator__num">2</span>{t('Prix et accès')}</h2>
          <div className="form-grid">
            <label className="field"><span>{t('Prix (DA)')}</span>
              <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
              {errors.price && <small className="creator__err">{errors.price}</small>}
            </label>
            <label className="field"><span>{t('Durée d’accès (jours)')}</span>
              <input type="number" min={1} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
              {errors.days ? <small className="creator__err">{errors.days}</small>
                : <small>{t('Chaque étudiant garde l’accès pendant cette durée après la validation de son paiement.')}</small>}
            </label>
          </div>
          <label className="creator__check">
            <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
            {t('Gratuite pendant une période')}
          </label>
          {free && <div className="form-grid">
            <label className="field"><span>{t('Gratuite jusqu’au (inclus)')}</span><input type="date" value={freeTo} onChange={(e) => setFreeTo(e.target.value)} /></label>
            <small className="full creator__hint">{errors.free
              ? <span className="creator__err">{errors.free}</span>
              : t('Pendant cette période, chaque étudiant qui se connecte reçoit la formation directement, sans panier ni paiement, pour la durée d’accès ci-dessus.')}</small>
          </div>}
        </section>

        <section className="panel">
          <h2><span className="creator__num">3</span>{t('Couverture')}</h2>
          <div className="creator__cover">
            <div className="creator__cover-img" style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined}>
              {!coverUrl && <span>1280 × 720</span>}
            </div>
            <div>
              <label className="b b--ghost" style={{ cursor: 'pointer' }}>
                {cover ? t('Changer l’image') : t('Choisir une image')}
                <input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { setCover(e.target.files?.[0] ?? null); e.target.value = '' }} />
              </label>
              {cover && <button type="button" className="b b--link" onClick={() => setCover(null)}>{t('Retirer')}</button>}
              <p className="creator__hint">{errors.cover
                ? <span className="creator__err">{errors.cover}</span>
                : t('Facultatif. JPG, PNG ou WEBP, 5 Mo maximum.')}</p>
            </div>
          </div>
        </section>

        <section className="panel">
          <h2><span className="creator__num">4</span>{t('Chapitres et fichiers')}</h2>
          <p className="creator__hint">{t('Ajoutez chaque chapitre avec ses fichiers. Le format est reconnu à partir du fichier.')}</p>
          <ol className="creator__chapters">
            {chapters.map((c, i) => (
              <li key={c.key} className="creator__chapter">
                <div className="creator__chapter-head">
                  <span className="creator__num creator__num--sm">{i + 1}</span>
                  <input className="creator__chapter-title" value={c.title} maxLength={150} aria-label={t('Titre du chapitre')}
                    placeholder={t('Titre du chapitre')} onChange={(e) => update(c.key, { title: e.target.value })} />
                  <div className="creator__chapter-tools">
                    <button type="button" className="b b--link" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('Monter')}>↑</button>
                    <button type="button" className="b b--link" disabled={i === chapters.length - 1} onClick={() => move(i, 1)} aria-label={t('Descendre')}>↓</button>
                    <button type="button" className="b b--link" disabled={chapters.length === 1}
                      onClick={() => setChapters((list) => list.filter((x) => x.key !== c.key))} aria-label={t('Supprimer')}><CloseIcon size={14} /></button>
                  </div>
                </div>
                <div className="creator__chapter-grid">
                  <label className="field"><span>{t('Type')}</span>
                    <select value={c.kind} onChange={(e) => update(c.key, { kind: e.target.value as ItemKind })}>
                      {(Object.keys(KIND_LABELS) as ItemKind[]).map((k) => <option key={k} value={k}>{t(KIND_LABELS[k])}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>{t('Format')}</span>
                    <select value={c.media} disabled={c.files.length > 0} onChange={(e) => update(c.key, { media: e.target.value as MediaType })}>
                      {(Object.keys(MEDIA_LABELS) as MediaType[]).map((m) => <option key={m} value={m}>{t(MEDIA_LABELS[m])}</option>)}
                    </select>
                  </label>
                  <div className="creator__flags">
                    <label className="creator__check"><input type="checkbox" checked={c.visible} onChange={(e) => update(c.key, { visible: e.target.checked })} />{t('Visible')}</label>
                    <label className="creator__check"><input type="checkbox" checked={c.preview} onChange={(e) => update(c.key, { preview: e.target.checked })} />{t('Aperçu gratuit')}</label>
                  </div>
                </div>
                <div className="creator__files">
                  {c.files.map((f, j) => (
                    <span key={j} className="creator__file">
                      {f.name} <small>{(f.size / 1024 / 1024).toFixed(1)} Mo</small>
                      <button type="button" aria-label={t('Retirer')} onClick={() => update(c.key, { files: c.files.filter((_, k) => k !== j) })}><CloseIcon size={12} /></button>
                    </span>
                  ))}
                  {c.links.map((l) => (
                    <span key={l.key} className="creator__file creator__file--link">
                      🔗 {l.label || linkHost(l.url)} <small dir="ltr">{linkHost(l.url)}</small>
                      <button type="button" aria-label={t('Retirer')} onClick={() => update(c.key, { links: c.links.filter((x) => x.key !== l.key) })}><CloseIcon size={12} /></button>
                    </span>
                  ))}
                  <label className="creator__drop">
                    <PlusSquare size={16} /> {c.files.length ? t('Ajouter un autre fichier') : t('Joindre un fichier')}
                    <input type="file" hidden multiple accept={acceptFor('other')}
                      onChange={(e) => { pickFiles(c, Array.from(e.target.files ?? [])); e.target.value = '' }} />
                  </label>
                  {!c.linkOpen && (
                    <button type="button" className="creator__drop" onClick={() => update(c.key, { linkOpen: true })}>
                      <PlusSquare size={16} /> {t('Ajouter un lien (Google Drive…)')}
                    </button>
                  )}
                </div>
                {c.linkOpen && (
                  <div className="creator__link-form">
                    <label className="field"><span>{t('Adresse du lien')}</span>
                      <input type="url" dir="ltr" inputMode="url" value={c.linkUrl} placeholder="https://drive.google.com/file/d/…"
                        onChange={(e) => update(c.key, { linkUrl: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(c) } }} />
                    </label>
                    <label className="field"><span>{t('Nom affiché (facultatif)')}</span>
                      <input value={c.linkLabel} maxLength={120} placeholder={t('Ex. : Vidéo — partie 1')}
                        onChange={(e) => update(c.key, { linkLabel: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(c) } }} />
                    </label>
                    <div className="creator__link-actions">
                      <button type="button" className="b b--primary b--sm" onClick={() => addLink(c)}>{t('Ajouter le lien')}</button>
                      <button type="button" className="b b--ghost b--sm" onClick={() => update(c.key, { linkOpen: false, linkUrl: '', linkLabel: '' })}>{t('Annuler')}</button>
                    </div>
                    <small className="creator__hint">{t('Le lien n’est donné qu’aux étudiants qui ont accès à la formation. Sur Google Drive, partagez le fichier en « Tous les utilisateurs disposant du lien ».')}</small>
                  </div>
                )}
                {errors[c.key] && <small className="creator__err">{errors[c.key]}</small>}
              </li>
            ))}
          </ol>
          <button type="button" className="b b--ghost" onClick={() => setChapters((list) => [...list, newChapter()])}>
            <PlusSquare size={16} /> {t('Ajouter un chapitre')}
          </button>
        </section>
      </fieldset>

      <aside className="creator__side">
        <div className="panel creator__summary">
          <h2>{t('Récapitulatif')}</h2>
          <dl>
            <dt>{t('Titre')}</dt><dd>{title.trim() || '—'}</dd>
            <dt>{t('Prix')}</dt><dd>{free ? t('Gratuit pendant la période') : price === '' ? '—' : price + ' DA'}</dd>
            <dt>{t('Accès')}</dt><dd>{t('{n} jours', { n: days || '—' })}</dd>
            <dt>{t('Chapitres')}</dt><dd>{filled.length}</dd>
            <dt>{t('Fichiers')}</dt><dd>{fileCount}</dd>
            <dt>{t('Liens')}</dt><dd>{linkCount}</dd>
          </dl>
          <label className="creator__check">
            <input type="checkbox" checked={publish} disabled={locked} onChange={(e) => setPublish(e.target.checked)} />
            {t('Publier tout de suite')}
          </label>
          {errors.publish && <small className="creator__err">{errors.publish}</small>}
          {!publish && <small className="creator__hint">{t('Elle restera en brouillon, visible seulement par l’administration.')}</small>}
          <button className="b b--primary creator__submit" disabled={running}>
            {running ? t('Envoi en cours…') : failure && created ? t('Reprendre') : publish ? t('Créer et publier') : t('Créer en brouillon')}
          </button>
          {steps.length > 0 && (
            <ul className="creator__steps" aria-live="polite">
              {steps.map((s) => (
                <li key={s.key} className={'is-' + s.state}>
                  <span aria-hidden="true">{s.state === 'done' ? <BadgeCheck size={14} /> : s.state === 'err' ? '!' : s.state === 'run' ? '…' : '·'}</span>
                  {s.label}
                </li>
              ))}
            </ul>
          )}
          {failure && <p className="note note--err" role="alert">
            {failure} {steps.length > 0 && t('Ce qui est déjà envoyé est conservé : « Reprendre » continue sans rien créer en double.')}
          </p>}
          {failure && created && (
            <button type="button" className="b b--ghost creator__submit" onClick={() => navigate('/admin/contenu/' + bundleId, { replace: true })}>
              {t('Terminer dans l’éditeur')}
            </button>
          )}
        </div>
      </aside>
    </form>
  )
}
