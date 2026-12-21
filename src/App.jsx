import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Loader2 } from 'lucide-react';

import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LiveDataProvider } from './contexts/LiveDataContext';

import { PublicLayout } from './components/layout/PublicLayout';
import { AdminLayout } from './components/layout/AdminLayout';

import { HomePage } from './pages/public/HomePage';
import { RoomDetailPage } from './pages/public/RoomDetailPage';
import { CheckStatusPage } from './pages/public/CheckStatusPage';

import { LoginPage } from './pages/admin/LoginPage';
import { DashboardPage } from './pages/admin/DashboardPage';
import { ActiveRoomsPage } from './pages/admin/ActiveRoomsPage';
import { BookingsPage } from './pages/admin/BookingsPage';
import { CalendarPage } from './pages/admin/CalendarPage';
import { RoomsManagePage } from './pages/admin/RoomsManagePage';
import { ManualBookingPage } from './pages/admin/ManualBookingPage';
import { AdminsManagePage } from './pages/admin/AdminsManagePage';
import { ReportsPage } from './pages/admin/ReportsPage';
import { LogsPage } from './pages/admin/LogsPage';
import { SettingsPage } from './pages/admin/SettingsPage';
import { RecurringSchedulesPage } from './pages/admin/RecurringSchedulesPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false, // Dikelola penuh oleh mesin smart polling LiveDataProvider
      retry: 1,
    },
  },
});

function ProtectedRoute({ children, requireSuperAdmin = false }) {
  const { isAuthenticated, isSuperAdmin, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-navy-950">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  if (requireSuperAdmin && !isSuperAdmin) {
    return <Navigate to="/admin" replace />;
  }

  return children;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <LiveDataProvider>
                <BrowserRouter>
                  <Routes>
                    {/* Sisi Publik (Tanpa Login) */}
                    <Route element={<PublicLayout />}>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/ruangan/:id" element={<RoomDetailPage />} />
                      <Route path="/cek-status" element={<CheckStatusPage />} />
                    </Route>

                    {/* Login Admin / Super Admin */}
                    <Route path="/admin/login" element={<LoginPage />} />

                    {/* Panel Admin & Super Admin */}
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute>
                          <AdminLayout />
                        </ProtectedRoute>
                      }
                    >
                      <Route index element={<DashboardPage />} />
                      <Route path="bookings" element={<BookingsPage />} />
                      <Route path="sedang-dipakai" element={<ActiveRoomsPage />} />
                      <Route path="kalender" element={<CalendarPage />} />
                      <Route path="ruangan" element={<RoomsManagePage />} />
                      <Route path="buat-booking" element={<ManualBookingPage />} />

                      {/* Khusus Super Admin */}
                      <Route
                        path="jadwal-tetap"
                        element={
                          <ProtectedRoute requireSuperAdmin>
                            <RecurringSchedulesPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="kelola-admin"
                        element={
                          <ProtectedRoute requireSuperAdmin>
                            <AdminsManagePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="laporan"
                        element={
                          <ProtectedRoute requireSuperAdmin>
                            <ReportsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="log"
                        element={
                          <ProtectedRoute requireSuperAdmin>
                            <LogsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="pengaturan"
                        element={
                          <ProtectedRoute requireSuperAdmin>
                            <SettingsPage />
                          </ProtectedRoute>
                        }
                      />
                    </Route>

                    {/* Fallback */}
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </BrowserRouter>
              </LiveDataProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </MotionConfig>
  );
}
