import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { getStoredToken } from '../api/api.js'
import { subscribeToAuthChanges } from './authEvents.js'
import { getProtectedRouteRedirect } from './authRoute.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken())

  useEffect(() => {
    const syncToken = () => setToken(getStoredToken())
    return subscribeToAuthChanges(syncToken)
  }, [])

  const value = useMemo(() => ({ token, isAuthenticated: Boolean(token) }), [token])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function RequireAuth() {
  const { token } = useContext(AuthContext)
  const location = useLocation()
  const redirect = getProtectedRouteRedirect(token, location)
  if (redirect) return <Navigate {...redirect} />
  return <Outlet />
}
