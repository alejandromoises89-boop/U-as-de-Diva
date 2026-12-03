import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import BookingForm from './components/BookingForm';
import AdminPanel from './components/AdminPanel';
import AdminGate from './components/AdminGate';
import Confirmation from './components/Confirmation';
import ServiceCatalog from './components/ServiceCatalog';
import ReviewSection from './components/ReviewSection';
import Auth from './components/Auth';
import ClientPortal from './components/ClientPortal';
import PWAInstallButton from './components/PWAInstallButton';
import OfflineIndicator from './components/OfflineIndicator';
import {
  Appointment,
  AppointmentStatus,
  AppSettings,
  Expense,
  Review,
  CatalogItem,
  ToastNotification,
  FavoriteBooking,
  Profile,
  PaymentRecord,
  DatabaseStatus,
  ClientProfile
} from './types';
import {
  CATALOG as DEFAULT_CATALOG,
  BANKING_DETAILS,
  BUSINESS_PHONE,
  FAVORITES_KEY
} from './constants';
import {
  ShieldCheck,
  Home,
  CheckCircle,
  AlertCircle,
  X,
  LogOut,
  User,
  LogIn,
  ClipboardList,
  Sparkles,
  Calendar
} from 'lucide-react';
import { supabase, SUPABASE_PROJECT_REF } from './src/lib/supabase';
import {
  loadAllFromDatabase,
  createOrderWithPaymentInDb,
  updateAppointmentStatusInDb,
  updateAppointmentAmountInDb,
  updateAppointmentNotesInDb,
  deleteAppointmentInDb,
  savePaymentProofInDb,
  updatePaymentRecordInDb,
  upsertServiceInDb,
  deleteServiceInDb,
  seedDefaultServicesInDb,
  upsertClientInDb,
  subscribeToBookingUpdates,
  addExpenseInDb,
  deleteExpenseInDb,
  addReviewInDb,
  saveSettingsInDb
} from './src/lib/database';
import { User as SupabaseUser } from '@supabase/supabase-js';
import { requestNotificationPermission } from './src/lib/firebase';

const App: React.FC = () => {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [currentView, setCurrentView] = useState<
    'booking' | 'ficha' | 'admin' | 'success' | 'auth'
  >('booking');

  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    slotInterval: 90,
    businessPhone: BUSINESS_PHONE,
    bankFamiliarAccount: BANKING_DETAILS.FAMILIAR.account,
    bankUenoAlias: BANKING_DETAILS.UENO.alias
  });
  const [favorites, setFavorites] = useState<Record<string, FavoriteBooking>>(() => {
    try {
      const saved = localStorage.getItem(FAVORITES_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [catalog, setCatalog] = useState<Record<string, CatalogItem>>(DEFAULT_CATALOG);
  const [lastAppointment, setLastAppointment] = useState<Appointment | null>(null);
  const [preSelectedService, setPreSelectedService] = useState<string | undefined>(
    undefined
  );
  const [dbStatus, setDbStatus] = useState<DatabaseStatus>({
    connected: true,
    schemaReady: false,
    missingTables: [],
    projectRef: SUPABASE_PROJECT_REF,
    lastChecked: Date.now()
  });

  const addToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4500);
    },
    []
  );

  const fetchAllData = useCallback(async () => {
    const result = await loadAllFromDatabase();
    setDbStatus(result.status);
    setCatalog(result.catalog);
    setClients(result.clients);
    setAppointments(result.appointments);
    setPayments(result.payments);
    setExpenses(result.expenses);
    setReviews(result.reviews);
    setSettings(result.settings);
  }, []);

  useEffect(() => {
    fetchAllData();

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
        requestNotificationPermission().catch(() => undefined);
      }
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        fetchProfile(session.user.id);
      } else {
        setProfile(null);
      }
    });

    const unsubscribeRealtime = subscribeToBookingUpdates(() => {
      fetchAllData();
    });

    return () => {
      subscription.unsubscribe();
      unsubscribeRealtime();
    };
  }, [fetchAllData]);

  const fetchProfile = async (userId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (data) setProfile(data);
  };

  const handleCreateOrder = async (
    newAppointment: Appointment,
    newPayment: PaymentRecord
  ) => {
    const { savedToSupabase, conflict, error, clientFicha } =
      await createOrderWithPaymentInDb(newAppointment, newPayment);

    if (conflict) {
      await fetchAllData();
      const msg =
        error ||
        'Ese horario acaba de ser reservado. Por favor selecciona otro disponible.';
      addToast(msg, 'error');
      throw new Error(msg);
    }

    if (clientFicha) {
      setClients((prev) => {
        const exists = prev.some((c) => c.id === clientFicha.id);
        return exists
          ? prev.map((c) => (c.id === clientFicha.id ? clientFicha : c))
          : [clientFicha, ...prev];
      });
    }

    const linkedAppointment: Appointment = clientFicha
      ? { ...newAppointment, clientId: clientFicha.id }
      : newAppointment;
    const linkedPayment: PaymentRecord = clientFicha
      ? { ...newPayment, clientId: clientFicha.id }
      : newPayment;

    setAppointments((prev) => [linkedAppointment, ...prev]);
    setPayments((prev) => [linkedPayment, ...prev]);
    setLastAppointment(linkedAppointment);
    setCurrentView('success');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (savedToSupabase) {
      addToast('¡Pedido y pago guardados en Supabase!', 'success');
    } else if (error) {
      addToast(
        'Pedido guardado localmente. Ejecuta el SQL en Admin para sincronizar Supabase.',
        'info'
      );
    }
  };

  const handleSaveClient = async (client: ClientProfile) => {
    setClients((prev) => {
      const exists = prev.some((c) => c.id === client.id);
      return exists
        ? prev.map((c) => (c.id === client.id ? client : c))
        : [client, ...prev];
    });
    const { error } = await upsertClientInDb(client);
    addToast(
      error ? 'Ficha guardada localmente' : 'Ficha de clienta guardada en Supabase',
      'success'
    );
  };

  const handleSelectService = (serviceId: string) => {
    setPreSelectedService(serviceId);
    setCurrentView('booking');
    setTimeout(() => {
      const bookingSection = document.getElementById('booking-section');
      if (bookingSection) {
        bookingSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  const scrollToSection = (sectionId: string) => {
    setCurrentView('booking');
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 60);
  };

  const handleUpdateStatus = async (id: string, status: AppointmentStatus) => {
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status } : a))
    );
    const { error } = await updateAppointmentStatusInDb(id, status);
    addToast(
      error ? 'Estado actualizado localmente' : 'Estado actualizado en Supabase',
      'info'
    );
  };

  const handleUpdateAmount = async (id: string, amount: number) => {
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, amount } : a))
    );
    await updateAppointmentAmountInDb(id, amount);
  };

  const handleUpdatePayment = async (
    paymentId: string,
    appointmentId: string,
    patch: Partial<
      Pick<PaymentRecord, 'paymentStatus' | 'paidAmount' | 'referenceNumber' | 'notes'>
    >
  ) => {
    setPayments((prev) =>
      prev.map((p) => (p.id === paymentId ? { ...p, ...patch } : p))
    );
    if (patch.paymentStatus || patch.paidAmount !== undefined) {
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === appointmentId
            ? {
                ...a,
                ...(patch.paymentStatus ? { paymentStatus: patch.paymentStatus } : {}),
                ...(patch.paidAmount !== undefined
                  ? { amountPaid: patch.paidAmount }
                  : {}),
                ...(patch.paymentStatus === 'PAGADO'
                  ? { status: AppointmentStatus.CONFIRMED }
                  : {})
              }
            : a
        )
      );
    }
    const { error } = await updatePaymentRecordInDb(paymentId, appointmentId, patch);
    addToast(
      error ? 'Pago actualizado localmente' : 'Pago actualizado en Supabase',
      'success'
    );
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setAdminToken(null);
    setCurrentView('booking');
  };

  const handleUpdateSettings = async (newSettings: AppSettings) => {
    setSettings(newSettings);
    const { error } = await saveSettingsInDb(newSettings);
    addToast(
      error ? 'Ajustes guardados localmente' : 'Ajustes guardados en Supabase',
      'success'
    );
  };

  const handleSaveService = async (item: CatalogItem) => {
    setCatalog((prev) => ({ ...prev, [item.id]: item }));
    const { error } = await upsertServiceInDb(item);
    addToast(
      error
        ? 'Servicio y foto actualizados localmente'
        : 'Servicio y foto guardados en Supabase',
      'success'
    );
  };

  const handleDeleteService = async (id: string) => {
    setCatalog((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    await deleteServiceInDb(id);
    addToast('Servicio eliminado', 'info');
  };

  const handleRestoreDefaultCatalog = async () => {
    const seeded = await seedDefaultServicesInDb();
    setCatalog(seeded);
    addToast('Catálogo y fotos reales restauradas', 'success');
  };

  const handleAddExpense = async (exp: Expense) => {
    setExpenses((prev) => [...prev, exp]);
    await addExpenseInDb(exp);
    addToast('Gasto registrado', 'success');
  };

  const handleDeleteExpense = async (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    await deleteExpenseInDb(id);
    addToast('Gasto eliminado', 'info');
  };

  const handleUpdateNotes = async (id: string, notes: string) => {
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, notes } : a))
    );
    await updateAppointmentNotesInDb(id, notes);
    addToast('Notas guardadas', 'success');
  };

  const handleUploadProof = async (id: string, proof: string) => {
    setAppointments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, paymentProof: proof } : a))
    );
    setPayments((prev) =>
      prev.map((p) => (p.appointmentId === id ? { ...p, proofUrl: proof } : p))
    );
    if (lastAppointment?.id === id) {
      setLastAppointment({ ...lastAppointment, paymentProof: proof });
    }
    const { error } = await savePaymentProofInDb(id, proof);
    addToast(
      error
        ? 'Comprobante guardado localmente'
        : 'Comprobante guardado en Supabase',
      'success'
    );
  };

  const handleSaveFavorite = (phone: string, fav: FavoriteBooking) => {
    const next = { ...favorites, [phone]: fav };
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    addToast('Perfil Diva guardado', 'success');
  };

  const resetView = () => {
    setLastAppointment(null);
    setPreSelectedService(undefined);
    setCurrentView('booking');
  };

  return (
    <div className="min-h-screen bg-brand-50 text-brand-900 font-sans flex flex-col pb-16 md:pb-0">
      <Header />

      {/* Barra Superior Compacta — accesible sin login */}
      <div className="bg-white/95 backdrop-blur-md border-b border-brand-200 px-3 sm:px-5 py-2 flex justify-between items-center gap-2 sticky top-0 z-50">
        <div className="flex items-center gap-2.5 min-w-0">
          {user ? (
            <>
              <div className="w-8 h-8 rounded-full bg-brand-200 flex items-center justify-center text-brand-900 font-bold shrink-0">
                {profile?.full_name?.charAt(0) || <User className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-brand-900 truncate">
                  {profile?.full_name || user.email || 'Diva'}
                </p>
                <p className="text-[10px] text-brand-400 uppercase tracking-wider">
                  {profile?.role || 'Cliente'}
                </p>
              </div>
            </>
          ) : (
            <button
              onClick={() => setCurrentView('booking')}
              className="text-xs font-serif font-bold tracking-wider text-brand-900 hover:text-gold-600 transition-colors truncate"
            >
              NAILS by Diva · Reservas Online
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />

          <button
            onClick={() =>
              setCurrentView(currentView === 'ficha' ? 'booking' : 'ficha')
            }
            className={`hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all min-h-[40px] ${
              currentView === 'ficha'
                ? 'bg-brand-900 text-white'
                : 'bg-brand-50 border border-brand-200 text-brand-900 hover:bg-brand-100'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 text-gold-600" />
            <span>Mi Ficha</span>
          </button>

          <button
            onClick={() =>
              setCurrentView(currentView === 'admin' ? 'booking' : 'admin')
            }
            className="hidden md:flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-100 text-brand-900 text-xs font-bold hover:bg-brand-200 transition-all min-h-[40px]"
          >
            {currentView === 'admin' ? (
              <Home className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-gold-600" />
            )}
            <span>{currentView === 'admin' ? 'Ver Sitio Web' : 'Panel Admin'}</span>
          </button>

          {!user ? (
            <button
              onClick={() => setCurrentView(currentView === 'auth' ? 'booking' : 'auth')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-brand-200 text-brand-800 text-xs font-semibold hover:bg-brand-50 transition-all min-h-[40px]"
              title="Acceso opcional con cuenta"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {currentView === 'auth' ? 'Reservar' : 'Cuenta'}
              </span>
            </button>
          ) : (
            <button
              onClick={handleLogout}
              className="p-2 rounded-xl text-brand-800 hover:bg-red-50 hover:text-red-600 transition-all min-w-[40px] min-h-[40px] flex items-center justify-center"
              title="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Toasts */}
      <div className="fixed top-16 right-4 z-[100] flex flex-col gap-2 max-w-xs w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-3 p-4 rounded-xl shadow-2xl border animate-in slide-in-from-right-10 duration-300 ${
              toast.type === 'success'
                ? 'bg-green-50 border-green-200 text-green-800'
                : toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            {toast.type === 'success' && <CheckCircle className="w-5 h-5 shrink-0" />}
            {toast.type === 'error' && <AlertCircle className="w-5 h-5 shrink-0" />}
            <span className="text-sm font-medium flex-1">{toast.message}</span>
            <button onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}>
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      <main className="flex-grow container mx-auto px-3 sm:px-4 py-8 relative">
        {currentView === 'auth' && (
          <div className="py-10">
            <Auth onSuccess={() => setCurrentView('ficha')} />
          </div>
        )}

        {currentView === 'booking' && (
          <div className="animate-in fade-in duration-700 space-y-12">
            <div id="catalog-section">
              <ServiceCatalog catalog={catalog} onSelectService={handleSelectService} />
            </div>
            <div id="booking-section">
              <BookingForm
                catalog={catalog}
                onCreateOrder={handleCreateOrder}
                onRefreshSlots={fetchAllData}
                preSelectedService={preSelectedService}
                existingAppointments={appointments}
                clients={clients}
                favorites={favorites}
                settings={settings}
                user={user}
                profile={profile}
              />
            </div>
            <ReviewSection
              reviews={reviews}
              onAddReview={async (rev) => {
                setReviews((prev) => [rev, ...prev]);
                const { error } = await addReviewInDb(rev);
                addToast(
                  error ? 'Reseña guardada localmente' : '¡Gracias por tu reseña!',
                  'success'
                );
              }}
            />
          </div>
        )}

        {currentView === 'ficha' && (
          <ClientPortal
            user={user}
            clients={clients}
            appointments={appointments}
            payments={payments}
            catalog={catalog}
            onSaveClient={handleSaveClient}
            onGoToBooking={(srvId) => {
              if (srvId) {
                handleSelectService(srvId);
              } else {
                scrollToSection('booking-section');
              }
            }}
          />
        )}

        {currentView === 'success' && lastAppointment && (
          <Confirmation
            appointment={lastAppointment}
            onBack={resetView}
            settings={settings}
            onUploadProof={handleUploadProof}
            onSaveFavorite={handleSaveFavorite}
          />
        )}

        {currentView === 'admin' &&
          (!adminToken ? (
            <AdminGate
              onAuthenticated={(token) => setAdminToken(token)}
              onCancel={() => setCurrentView('booking')}
            />
          ) : (
            <AdminPanel
              appointments={appointments}
              payments={payments}
              clients={clients}
              settings={settings}
              expenses={expenses}
              catalog={catalog}
              dbStatus={dbStatus}
              onRefreshData={fetchAllData}
              onUpdateStatus={handleUpdateStatus}
              onUpdateAmount={handleUpdateAmount}
              onUpdatePayment={handleUpdatePayment}
              onSaveClient={handleSaveClient}
              onUpdateSettings={handleUpdateSettings}
              onSaveService={handleSaveService}
              onDeleteService={handleDeleteService}
              onRestoreDefaultCatalog={handleRestoreDefaultCatalog}
              onDelete={async (id) => {
                setAppointments((prev) => prev.filter((a) => a.id !== id));
                setPayments((prev) => prev.filter((p) => p.appointmentId !== id));
                await deleteAppointmentInDb(id);
                addToast('Pedido eliminado', 'info');
              }}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              onUpdateNotes={handleUpdateNotes}
              onSaveFavorite={handleSaveFavorite}
            />
          ))}
      </main>

      <footer className="border-t border-brand-300 bg-brand-100 py-10 mt-10 text-center">
        <div className="flex flex-wrap justify-center gap-8 mb-6 border-t border-brand-200 pt-6 w-fit mx-auto px-4">
          <button
            onClick={() => setCurrentView('booking')}
            className={`text-xs uppercase tracking-widest flex items-center gap-2 ${
              currentView === 'booking'
                ? 'text-brand-900 font-bold border-b-2 border-brand-900 pb-1'
                : 'text-brand-400'
            }`}
          >
            <Home className="w-4 h-4" /> Inicio
          </button>
          <button
            onClick={() => setCurrentView('ficha')}
            className={`text-xs uppercase tracking-widest flex items-center gap-2 ${
              currentView === 'ficha'
                ? 'text-brand-900 font-bold border-b-2 border-brand-900 pb-1'
                : 'text-brand-400'
            }`}
          >
            <ClipboardList className="w-4 h-4" /> Mi Ficha
          </button>
          <button
            onClick={() => setCurrentView('admin')}
            className={`text-xs uppercase tracking-widest flex items-center gap-2 ${
              currentView === 'admin'
                ? 'text-brand-900 font-bold border-b-2 border-brand-900 pb-1'
                : 'text-brand-400'
            }`}
          >
            <ShieldCheck className="w-4 h-4" /> Admin
          </button>
        </div>
        <p className="text-brand-400 text-[10px] uppercase tracking-widest">
          © {new Date().getFullYear()} Nails by Diva. Studio Premium.
        </p>
      </footer>

      {/* Navegación móvil fija inferior (Android / iPhone) */}
      <nav
        aria-label="Navegación principal móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-brand-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          <button
            type="button"
            onClick={() => scrollToSection('catalog-section')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              currentView === 'booking' ? 'text-brand-900' : 'text-brand-400'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Servicios</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('booking-section')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              currentView === 'booking' ? 'text-brand-900' : 'text-brand-400'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Reservar</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('ficha')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              currentView === 'ficha' ? 'text-brand-900' : 'text-brand-400'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>Mi Ficha</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('admin')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
              currentView === 'admin' ? 'text-brand-900' : 'text-brand-400'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Admin</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
};

export default App;
