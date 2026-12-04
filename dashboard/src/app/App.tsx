import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider, useAuth } from './AuthProvider'
import { BusinessProvider } from './BusinessProvider'
import { Shell } from '../components/Shell'
import { Loading } from '../components/ui'
import { SignIn } from '../pages/SignIn'
import { Orders } from '../pages/Orders'
import { Bookings } from '../pages/Bookings'
import { Inbox } from '../pages/Inbox'
import { Menu } from '../pages/Menu'
import { Safety } from '../pages/Safety'
import { Chat } from '../pages/Chat'
import { Poster } from '../pages/Poster'

/** Staff pages: everything behind sign-in and a business membership. */
function Staff() {
  const { session, loading } = useAuth()
  if (loading) return <Loading label="Checking your sign-in" full />
  if (!session) return <SignIn />
  return (
    <BusinessProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Orders />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="inbox/:conversationId" element={<Inbox />} />
          <Route path="menu" element={<Menu />} />
          <Route path="safety" element={<Safety />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BusinessProvider>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public customer pages: no sign-in */}
        <Route path="/chat/:slug" element={<Chat />} />
        <Route path="/poster/:slug" element={<Poster />} />
        <Route
          path="/*"
          element={
            <AuthProvider>
              <Staff />
            </AuthProvider>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}
