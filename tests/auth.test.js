import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { apiRequest, AUTH_CHANGE_EVENT, clearStoredToken, signIn } from '../src/api/api.js'
import { subscribeToAuthChanges } from '../src/app/authEvents.js'
import { getProtectedRouteRedirect } from '../src/app/authRoute.js'

const originalFetch = globalThis.fetch
const originalSessionStorage = globalThis.sessionStorage
const originalWindow = globalThis.window

class MemoryStorage {
  values = new Map()

  getItem(key) {
    return this.values.get(key) ?? null
  }

  setItem(key, value) {
    this.values.set(key, String(value))
  }

  removeItem(key) {
    this.values.delete(key)
  }
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

let authEvents

function storeToken(token) {
  sessionStorage.setItem('mayomix.access_token', token)
  sessionStorage.setItem('mayomix.token_type', 'Bearer')
}

beforeEach(() => {
  globalThis.sessionStorage = new MemoryStorage()
  globalThis.window = new EventTarget()
  authEvents = []
  window.addEventListener(AUTH_CHANGE_EVENT, () => authEvents.push(AUTH_CHANGE_EVENT))
})

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalSessionStorage === undefined) delete globalThis.sessionStorage
  else globalThis.sessionStorage = originalSessionStorage
  if (originalWindow === undefined) delete globalThis.window
  else globalThis.window = originalWindow
})

test('protected routes send signed-out users to login and retain the attempted location', () => {
  const location = { pathname: '/albums/album-1', search: '?view=reviews', hash: '#review-7' }

  assert.deepEqual(getProtectedRouteRedirect(null, location), {
    to: '/login',
    replace: true,
    state: { from: location },
  })
})

test('protected routes allow requests through when a token is present', () => {
  assert.equal(getProtectedRouteRedirect('session-token', { pathname: '/profile' }), null)
})

test('the auth provider subscription receives auth events and can unsubscribe', () => {
  const target = new EventTarget()
  let changes = 0
  const unsubscribe = subscribeToAuthChanges(() => { changes += 1 }, target)

  target.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
  assert.equal(changes, 1)

  unsubscribe()
  target.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
  assert.equal(changes, 1)
})

test('a 401 from an authenticated API request clears the session and announces the change', async () => {
  storeToken('expired-token')
  globalThis.fetch = async () => jsonResponse({ detail: 'Not authenticated' }, 401)

  await assert.rejects(apiRequest('/users/me', { token: 'expired-token', cache: false }), (error) => error.status === 401)

  assert.equal(sessionStorage.getItem('mayomix.access_token'), null)
  assert.equal(sessionStorage.getItem('mayomix.token_type'), null)
  assert.equal(sessionStorage.getItem('mayomix.login_notice'), 'Your session expired. Please sign in again.')
  assert.deepEqual(authEvents, [AUTH_CHANGE_EVENT])
})

test('a late 401 for an old token cannot clear a newer session', async () => {
  storeToken('old-token')
  let finishRequest
  globalThis.fetch = () => new Promise((resolve) => { finishRequest = resolve })
  const request = apiRequest('/users/me', { token: 'old-token', cache: false })

  storeToken('new-token')
  finishRequest(jsonResponse({ detail: 'Not authenticated' }, 401))
  await assert.rejects(request, (error) => error.status === 401)

  assert.equal(sessionStorage.getItem('mayomix.access_token'), 'new-token')
  assert.equal(sessionStorage.getItem('mayomix.login_notice'), null)
  assert.deepEqual(authEvents, [])
})

test('incorrect password responses for password changes and account deletion keep the session', async () => {
  storeToken('current-token')
  globalThis.fetch = async () => jsonResponse({ detail: 'Incorrect password' }, 401)

  const requests = [
    apiRequest('/users/me/password', { method: 'PATCH', token: 'current-token', cache: false }),
    apiRequest('/users/alice', { method: 'DELETE', token: 'current-token', cache: false }),
  ]
  for (const request of requests) {
    await assert.rejects(request, (error) => error.status === 401 && /incorrect password/i.test(error.message))
  }

  assert.equal(sessionStorage.getItem('mayomix.access_token'), 'current-token')
  assert.equal(sessionStorage.getItem('mayomix.login_notice'), null)
  assert.deepEqual(authEvents, [])
})

test('sign-in stores the new token and notifies the auth provider', async () => {
  globalThis.fetch = async () => jsonResponse({ access_token: 'signed-in-token', token_type: 'bearer' })

  await signIn('alice', 'password')

  assert.equal(sessionStorage.getItem('mayomix.access_token'), 'signed-in-token')
  assert.equal(sessionStorage.getItem('mayomix.token_type'), 'bearer')
  assert.deepEqual(authEvents, [AUTH_CHANGE_EVENT])
})

test('explicit logout removes the token and notifies the auth provider', () => {
  storeToken('current-token')

  clearStoredToken()

  assert.equal(sessionStorage.getItem('mayomix.access_token'), null)
  assert.equal(sessionStorage.getItem('mayomix.token_type'), null)
  assert.deepEqual(authEvents, [AUTH_CHANGE_EVENT])
})
