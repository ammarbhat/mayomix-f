import { getUserReviews } from '../../api/api.js'

function reviewUsername(review) {
  return review?.username
    || review?.user?.username
    || review?.reviewer?.username
    || review?.author?.username
    || ''
}

export function reviewMatchesUsername(review, username) {
  const author = reviewUsername(review).trim().toLowerCase()
  const expected = String(username || '').trim().toLowerCase()
  return Boolean(author && expected && author === expected)
}

export function sameReview(left, right) {
  if (!left || !right) return false

  const leftId = left.id ?? left.review_id
  const rightId = right.id ?? right.review_id
  if (leftId != null && rightId != null) return String(leftId) === String(rightId)

  const leftUsername = reviewUsername(left).toLowerCase()
  const rightUsername = reviewUsername(right).toLowerCase()
  return Boolean(leftUsername && rightUsername && leftUsername === rightUsername)
}

export function prioritizeOwnReview(reviews, ownReview) {
  const list = Array.isArray(reviews) ? reviews : []
  if (!ownReview) return [...list]
  return [ownReview, ...list.filter((review) => !sameReview(review, ownReview))]
}

export async function findOwnAlbumReview(username, token, mbid, { fresh = false } = {}) {
  if (!username) return null

  let offset = 0
  const pageSize = 29

  while (true) {
    const ownReviews = await getUserReviews(username, token, pageSize, offset, { cache: !fresh }).catch((error) => {
      if (error.status === 404 || /404|not found/i.test(error.message || '')) return []
      throw error
    })
    const matchingReview = ownReviews.find((review) => String(review.mbid || review.album_mbid || review.album?.mbid || '') === String(mbid))
    if (matchingReview) return matchingReview
    if (ownReviews.length < pageSize) return null
    offset += pageSize
  }
}
