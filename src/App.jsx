import ProtectedRoute from './components/ProtectedRoute.jsx'
import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import Overview from './pages/Overview.jsx'
import Leads from './pages/Leads.jsx'
import LeadDetail from './pages/LeadDetail.jsx'
import Activity from './pages/Activity.jsx'
import Insights from './pages/Insights.jsx'
import Followups from './pages/Followups.jsx'
import Campaigns from './pages/Campaigns.jsx'
import Predict from './pages/Predict.jsx'
import Settings from './pages/Settings.jsx'
import Login from './pages/Login.jsx'
import Signup from './pages/Signup.jsx'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Overview />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/leads/:id" element={<LeadDetail />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/insights" element={<Insights />} />
          <Route path="/campaigns" element={<Campaigns />} />
          <Route path="/followups" element={<Followups />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/predict" element={<Predict />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
