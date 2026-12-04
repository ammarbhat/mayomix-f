import { AUTH_CHANGE_EVENT } from '../api/api.js'

export function subscribeToAuthChanges(onChange, eventTarget = window) {
  eventTarget.addEventListener(AUTH_CHANGE_EVENT, onChange)
  return () => eventTarget.removeEventListener(AUTH_CHANGE_EVENT, onChange)
}
