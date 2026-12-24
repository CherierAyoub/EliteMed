import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import EmptyState from '../components/ui/EmptyState'
import { ArrowLeft, BadgeCheck, BookOpen } from '../components/ui/Icons'
import { useAuth } from '../hooks/useAuth'
import { useT } from '../i18n/useT'
import { fetchContentBundle, fetchCourseResources, hasCourseAccess, type AssetDenial, type Material } from '../lib/courses'
import { openItemLink } from '../lib/links'
import '../styles/home.css'
import '../styles/pages.css'
import './FormationContentPage.css'

function fileKind(mime: string) {
  if (mime === 'application/pdf') return 'PDF'
  if (mime.startsWith('video/')) return 'Vidéo'
  if (mime.startsWith('audio/')) return 'Audio'
  if (mime.startsWith('image/')) return 'Image'
  return 'Fichier'
}

const KIND_LABELS: Record<string, string> = {
  course: 'Cours', td: 'TD', tp: 'TP', exam: 'Examen', summary: 'Résumé', qcm: 'QCM', other: 'Autre',
}

const DENIALS: Record<AssetDenial, string> = {
  session_limit: 'Votre compte est ouvert sur trop d’appareils. Déconnectez les autres appareils depuis votre profil, puis réessayez.',
  rate_limited: 'Trop d’ouvertures en une heure. Réessayez un peu plus tard.',
  unavailable: 'Ce lien n’est pas disponible pour le moment.',
}

interface Content {
  reference: string
  owner: string
  bundleId: string
  title: string
  allowed: boolean
  items: Material[]
  error: string
}
export default function FormationContentPage() {
  const t = useT()
  const { courseId } = useParams()
  const { user } = useAuth()
  const owner = user?.id
  const [result, setResult] = useState<Content | null>(null)
  useEffect(() => {
    document.title = t('Contenu de la formation') + ' — EliteMed'
    if (!courseId || !owner) return
    let active = true
    async function load(reference: string, userId: string) {
      const { data: bundle, error } = await fetchContentBundle(reference)
      const state: Content = { reference, owner: userId, bundleId: bundle?.id ?? '', title: bundle?.title ?? '', allowed: false, items: [], error: error ? 'Une erreur est survenue. Réessayez dans un instant.' : '' }
      if (bundle) {
        const permission = await hasCourseAccess(bundle.id)
        state.allowed = permission.allowed
        if (permission.error) state.error = 'Une erreur est survenue. Réessayez dans un instant.'
        if (permission.allowed) {
          const materials = await fetchCourseResources(bundle.id)
          state.items = materials.data
          if (materials.error) state.error = 'Une erreur est survenue. Réessayez dans un instant.'
        }
      }
      if (active) {
        setResult(state)
        if (state.title) document.title = state.title + ' — EliteMed'
      }
    }
    void load(courseId, owner)
    return () => { active = false }
  }, [courseId, owner, t])
  const [linkNote, setLinkNote] = useState('')
  const [opening, setOpening] = useState('')
  async function openLink(id: string) {
    setOpening(id); setLinkNote('')
    const { denial } = await openItemLink(id)
    setOpening('')
    if (denial) setLinkNote(DENIALS[denial])
  }
  const current = result?.reference === courseId && result?.owner === owner ? result : null
  const viewerLink = (assetId: string, mime: string, title: string) =>
    `/lecture/${courseId}/${assetId}?type=${encodeURIComponent(mime)}&titre=${encodeURIComponent(title)}`

  return <>
    <Navbar />
    <main className="content-page"><div className="container">
      <Link to="/dashboard" className="content-page__back"><ArrowLeft size={16} /> {t('Retour au tableau de bord')}</Link>
      {!current ? <p role="status">{t('Vérification de votre accès…')}</p>
        : current.error ? <p role="alert" className="note note--err">{t(current.error)}</p>
        : !current.allowed ? (
          <EmptyState sticker="locked" title={t('Accès en attente')}
            text={t('Votre reçu est en cours de vérification ou votre accès a expiré. Vous serez notifié dès l’activation.')}
            action={<Link to="/dashboard" className="b b--ghost">{t('Voir mes inscriptions')}</Link>} />
        )
        : <>
          <header className="content-page__head">
            <span className="content-badge content-badge--paid"><BadgeCheck size={14} /> {t('Accès activé')}</span>
            <h1>{current.title}</h1>
          </header>
          {linkNote && <p role="alert" className="note note--err">{t(linkNote)}</p>}
          {current.items.length === 0 ? (
            <EmptyState sticker="resources" title={t('Aucune ressource pour le moment')}
              text={t('Les cours, PDF et vidéos de ce module arrivent bientôt. Revenez un peu plus tard.')} />
          ) : (
            <section className="content-panel" aria-label={t('Supports de la formation')}>
              {current.items.map(item => (
                <article key={item.id}><h2><BookOpen size={18} /> {item.title}</h2>
                  <p>{t(KIND_LABELS[item.kind] ?? item.kind)} · {item.media_type.toUpperCase()}</p>
                  {item.assets.length === 0 && (item.links ?? []).length === 0 ? <p>{t('Aucun fichier disponible.')}</p> : item.assets.map((asset, index) => (
                    <Link className="content-file" key={asset.id} to={viewerLink(asset.id, asset.mime_type, item.title)}>
                      {item.assets.length > 1 ? t('Ouvrir le fichier {n}', { n: index + 1 }) : t('Ouvrir')}
                      <small>{t(fileKind(asset.mime_type))}</small>
                    </Link>
                  ))}
                  {(item.links ?? []).map((link, index) => (
                    <button type="button" className="content-file" key={link.id} disabled={opening !== ''} onClick={() => void openLink(link.id)}>
                      {opening === link.id ? t('Ouverture…') : link.label || ((item.links ?? []).length > 1 ? t('Ouvrir le lien {n}', { n: index + 1 }) : t('Ouvrir le lien'))}
                      <small>{t('Lien externe')} ↗</small>
                    </button>
                  ))}
                </article>
              ))}
            </section>
          )}
          {current.bundleId && <p style={{ marginTop: 20 }}>
            <Link to={'/support'} className="b b--link">{t('Un problème avec un support ? Écrivez-nous.')}</Link>
          </p>}
        </>}
    </div></main>
    <Footer />
  </>
}
