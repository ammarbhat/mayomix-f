export function getProtectedRouteRedirect(token, location) {
  if (token) return null
  return {
    to: '/login',
    replace: true,
    state: { from: location },
  }
}
