import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import AppHeader from '../../components/layout/AppHeader.jsx'
import { apiRequest, clearStoredToken, createAlbumReview, getAlbumDetails, getAlbumReviews, getStoredToken, getUserReviews, getAlbumTracklist, itemDetails } from '../../api/api.js'
import RatingVinyls from '../../components/ratings/RatingVinyls.jsx'
import MetadataBuffering from '../../components/feedback/MetadataBuffering.jsx'
import ReviewActions from '../../components/reviews/ReviewActions.jsx'
import './AlbumPage.css'

function AlbumPage() {
  const { mbid } = useParams()
  const token = getStoredToken()
  const [album, setAlbum] = useState(null)
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [tracklistLoading, setTracklistLoading] = useState(true)
  const [tracklistExpanded, setTracklistExpanded] = useState(false)
  const [tracklistHeights, setTracklistHeights] = useState(null)
  const tracklistRef = useRef(null)
  const [error, setError] = useState('')
  const [reviewsError, setReviewsError] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [reviewCheck, setReviewCheck] = useState('checking')
  const [ownReview, setOwnReview] = useState(null)
  const [currentUsername, setCurrentUsername] = useState('')
  const [reviewText, setReviewText] = useState('')
  const [rating, setRating] = useState(0)
  const [posting, setPosting] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!token) { window.location.replace('/login'); return undefined }
    let cancelled = false
    let tracklistPending = false
    async function load() {
      setLoading(true)
      setTracklistLoading(true)
      setTracklistExpanded(false)
      setTracklistHeights(null)
      setError('')
      setReviewCheck('checking')
      setOwnReview(null)
      setCurrentUsername('')
      setComposerOpen(false)
      try {
        const [detailsResult, reviewsResult, profileResult] = await Promise.allSettled([
          getAlbumDetails(mbid, token),
          getAlbumReviews(mbid, token),
          apiRequest('/users/me', { token }),
        ])
        if (detailsResult.status === 'rejected') throw detailsResult.reason
        const details = detailsResult.value
        if (cancelled) return
        setAlbum(details)
        setLoading(false)
        tracklistPending = true
        getAlbumTracklist(mbid, details)
          .catch(() => [])
          .then((tracklist) => {
            if (!cancelled) setAlbum((current) => ({ ...current, tracks: tracklist }))
          })
          .finally(() => {
            if (!cancelled) setTracklistLoading(false)
          })
        if (reviewsResult.status === 'fulfilled') {
          setReviews(reviewsResult.value)
          setReviewsError('')
        } else {
          setReviews([])
          setReviewsError(reviewsResult.reason?.message || 'Reviews could not be loaded.')
        }
        if (profileResult.status === 'fulfilled') {
          try {
            const username = profileResult.value.username
            setCurrentUsername(username)
            let matchingReview = null
            let offset = 0
            const pageSize = 29
            while (!matchingReview) {
              const ownReviews = await getUserReviews(username, token, pageSize, offset).catch((reviewError) => {
                if (reviewError.status === 404 || /404|not found/i.test(reviewError.message)) return []
                throw reviewError
              })
              if (cancelled) return
              matchingReview = ownReviews.find((review) => String(review.mbid || review.album_mbid || review.album?.mbid || '') === String(mbid)) || null
              if (ownReviews.length < pageSize) break
              offset += pageSize
            }
            setOwnReview(matchingReview)
            setReviewCheck(matchingReview ? 'reviewed' : 'available')
          } catch {
            if (!cancelled) setReviewCheck('error')
          }
        } else {
          setReviewCheck('error')
        }
      } catch (requestError) {
        if (!cancelled) {
          if (/401|unauthorized|unauthenticated|not authenticated|credentials/i.test(requestError.message)) {
            clearStoredToken()
            window.location.replace('/login')
          } else setError(requestError.message || 'Could not load this album.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
          if (!tracklistPending) setTracklistLoading(false)
        }
      }
    }
    load()
    return () => { cancelled = true }
  }, [mbid, token])

  async function submitReview(event) {
    event.preventDefault()
    if (!reviewText.trim()) { setNotice('Write a few words about the album first.'); return }
    if (!rating) { setNotice('Choose a vinyl rating first.'); return }
    setPosting(true)
    setNotice('')
    try {
      await createAlbumReview(mbid, reviewText.trim(), rating, token)
      const updated = await getAlbumReviews(mbid, token)
      setReviews(updated)
      setReviewCheck('reviewed')
      setReviewText('')
      setComposerOpen(false)
      setNotice('Your review was posted.')
    } catch (requestError) {
      setNotice(/409|already/i.test(requestError.message) ? 'You have already reviewed this album.' : requestError.message || 'Could not post your review.')
    } finally { setPosting(false) }
  }

  function updateOwnReview(updated) {
    const sameReview = (candidate) => String(candidate.id || candidate.review_id) === String(updated.id || updated.review_id)
    setOwnReview(updated)
    setReviews((current) => current.map((review) => sameReview(review) ? updated : review))
  }

  function removeOwnReview(removed) {
    const sameReview = (candidate) => String(candidate.id || candidate.review_id) === String(removed.id || removed.review_id)
    setReviews((current) => current.filter((review) => !sameReview(review)))
    setOwnReview(null)
    setReviewCheck('available')
    setNotice('Your review was deleted.')
  }

  const details = itemDetails(album || {})
  const title = details.title && details.title !== mbid ? details.title : 'Album'
  const artistCredits = album?.['artist-credit'] || album?.artist_credit || album?.meta?.['artist-credit'] || album?.meta?.artist_credit || details['artist-credit'] || details.artist_credit || []
  const creditedArtist = Array.isArray(artistCredits)
    ? artistCredits.map((credit) => {
        if (typeof credit === 'string') return credit
        return `${credit?.name || credit?.artist?.name || ''}${credit?.joinphrase || ''}`
      }).join('').trim()
    : ''
  const artist = (typeof details.artist === 'string' ? details.artist : details.artist?.name) || creditedArtist
  const year = album?.['first-release-date']?.slice(0, 4) || album?.year || ''
  const genre = (album?.genres?.[0]?.name || 'Pop').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
  const tracks = album?.tracks || album?.tracklist || album?.media?.flatMap((medium) => medium.tracks || []) || []
  const hasTracklistDisclosure = tracks.length > 13
  const tracklistId = `tracklist-${mbid}`
  const displayedReviews = [...reviews]
  if (ownReview && !displayedReviews.some((review) => String(review.id || review.review_id) === String(ownReview.id || ownReview.review_id))) displayedReviews.push(ownReview)
  const albumMetadataLoading = loading || tracklistLoading

  useLayoutEffect(() => {
    const list = tracklistRef.current
    if (!list || tracks.length <= 13) {
      setTracklistHeights(null)
      return undefined
    }

    let frame = 0
    const measure = () => {
      const items = list.querySelectorAll('li')
      if (items.length <= 13) return
      const listTop = list.getBoundingClientRect().top
      const collapsed = Math.ceil(items[12].getBoundingClientRect().bottom - listTop)
      const expanded = Math.ceil(list.scrollHeight)
      setTracklistHeights((current) => current?.collapsed === collapsed && current?.expanded === expanded ? current : { collapsed, expanded })
    }
    const queueMeasure = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(measure)
    }
    measure()
    const observer = new ResizeObserver(queueMeasure)
    observer.observe(list)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [tracks])

  const tracklistFrameStyle = hasTracklistDisclosure && tracklistHeights
    ? { height: `${tracklistExpanded ? tracklistHeights.expanded : tracklistHeights.collapsed}px` }
    : undefined

  return <main className="album-page">
      <AppHeader />
    <div className="album-page-wrap">
      <section className="album-board" aria-busy={albumMetadataLoading}>
        {albumMetadataLoading ? <div className="album-page-loading"><MetadataBuffering label="Loading album and track details" /></div> : <>
        {error && <p className="album-page-message is-error" role="alert">{error}</p>}
        <section className="album-left-column" aria-label={`${title} album details`}>
          <div className="album-summary">
            <div className="album-cover">{details.image && <img src={details.image} alt={`${title} cover`} onError={(event) => event.currentTarget.remove()} />}</div>
            <h1>{title}</h1>
            <p>{artist}<span>{year ? `${genre} | ${year}` : ''}</span></p>
          </div>
          <div className={`album-review-launch${composerOpen ? ' is-open' : ''}`}>
            {reviewCheck === 'available' && <button className="album-review-toggle album-review-toggle-desktop" type="button" aria-label={composerOpen ? 'Close review composer' : 'Write an album review'} aria-expanded={composerOpen} onClick={() => { setComposerOpen((open) => !open); setNotice('') }}><span aria-hidden="true" /></button>}
          </div>
          <div className="album-track-heading">Tracklist</div>
          <div className="album-track-panel">
            {tracks.length ? <>
              <div id={tracklistId} className="album-tracklist-frame" style={tracklistFrameStyle}>
                <ol ref={tracklistRef}>{tracks.map((track, index) => <li key={track.id || `${track.title}-${index}`}>{track.title || track.recording?.title || `Track ${index + 1}`}</li>)}</ol>
              </div>
              {hasTracklistDisclosure && <button className="album-tracklist-toggle" type="button" aria-controls={tracklistId} aria-expanded={tracklistExpanded} onClick={() => setTracklistExpanded((expanded) => !expanded)}>
                <span className="sr-only">{tracklistExpanded ? 'Show the first 13 tracks' : `Show all ${tracks.length} tracks`}</span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 8 7 7 7-7" /></svg>
              </button>}
            </> : <p className="album-no-tracks">Tracklist unavailable.</p>}
            <span className="album-down-mark" aria-hidden="true">⌄</span>
          </div>
          <Link className="album-reviews-link-mobile" to={`/albums/${encodeURIComponent(mbid)}/reviews`}>Reviews</Link>
        </section>
        {reviewCheck === 'available' && composerOpen && <form className="album-review-composer" onSubmit={submitReview}>
            <button className="composer-close" type="button" aria-label="Close review composer" onClick={() => setComposerOpen(false)}>×</button>
            <textarea maxLength={400} value={reviewText} onChange={(event) => setReviewText(event.target.value)} placeholder="What do you think of this album?" aria-label="Your album review" />
            <div className="composer-footer">
              <div className="composer-rating" aria-label="Album rating">
                {Array.from({ length: 5 }, (_, index) => {
                  const fullValue = (index + 1) * 2
                  const state = rating >= fullValue ? 'full' : rating === fullValue - 1 ? 'half' : 'empty'
                  const nextState = state === 'empty' ? 'full' : state === 'full' ? 'half' : 'reset'
                  const nextRating = state === 'empty' ? fullValue : state === 'full' ? fullValue - 1 : 0
                  return <button key={index} type="button" className={`vinyl-rating-button is-${state}`} aria-label={`${index + 1}${state === 'full' ? ' full' : state === 'half' ? ' half' : ''} vinyl${state === 'empty' ? '' : `, ${rating} out of 10 total`}. Click to ${nextState === 'reset' ? 'reset rating' : `set ${nextRating} out of 10`}`} aria-pressed={state !== 'empty'} onClick={() => setRating(nextRating)}>
                    <img className="vinyl-rating-empty" src="/images/vinyl.png" alt="" />
                    {state === 'full' && <img className="vinyl-rating-fill" src="/images/vinyl.png" alt="" />}
                    {state === 'half' && <img className="vinyl-rating-fill is-half" src="/images/vinyl-half.png" alt="" />}
                  </button>
                })}
                <span>{rating ? `${rating}/10` : 'Rate'}</span>
              </div>
              <div className="composer-actions">
                <button className="composer-cancel" type="button" onClick={() => setComposerOpen(false)}>Cancel</button>
                <button className="composer-post" type="submit" disabled={posting}>{posting ? 'POSTING...' : 'POST'}</button>
              </div>
            </div>
            {notice && <p className="composer-notice" role="status">{notice}</p>}
        </form>}
        {notice && !composerOpen && <p className="album-post-notice" role="status">{notice}</p>}
        <section className="album-reviews-panel" aria-label="Album reviews">
          {reviewsError && <p className="album-empty-reviews" role="status">Reviews are temporarily unavailable.</p>}
          {displayedReviews.length ? displayedReviews.map((review, index) => {
            const isOwnReview = Boolean(ownReview && String(review.id || review.review_id) === String(ownReview.id || ownReview.review_id))
            return <article className="album-review-entry" key={review.id || review.review_id || index}>
            {isOwnReview && <ReviewActions review={ownReview} token={token} onSaved={updateOwnReview} onDeleted={removeOwnReview} />}
            <span>@{review.username || review.user?.username || review.reviewer?.username || review.author?.username || (isOwnReview ? currentUsername : '') || 'listener'}</span>
            <p>{review.review_str || review.review_text || ''}</p>
            <RatingVinyls className="album-review-rating" size="small" rating={review.rating} />
          </article>}) : !loading && !error && !reviewsError ? <p className="album-empty-reviews">No reviews yet. Start the conversation.</p> : null}
        </section>
        </>}
      </section>
    </div>
  </main>
}

export default AlbumPage
