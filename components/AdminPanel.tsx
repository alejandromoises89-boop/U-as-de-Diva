
import React, { useState, useMemo } from 'react';
import {
  Trash2,
  CheckCircle,
  Calendar as CalendarIcon,
  DollarSign,
  Upload,
  LayoutDashboard,
  Settings,
  List,
  Sparkles,
  ImageIcon,
  Edit2,
  Plus,
  X,
  Copy,
  Check,
  Info,
  Clock,
  CloudSync,
  ExternalLink,
  FileText,
  TrendingUp,
  TrendingDown,
  BarChart3,
  PieChart as PieChartIcon,
  CreditCard,
  Eye,
  EyeOff,
  RefreshCw,
  Database,
  RotateCcw,
  ZoomIn,
  Users,
  Search,
  Phone,
  MessageCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Appointment,
  AppointmentStatus,
  AppSettings,
  Expense,
  CatalogItem,
  FavoriteBooking,
  FinancialStats,
  PaymentRecord,
  PaymentStatus,
  DatabaseStatus,
  ClientProfile,
  PaymentMethod
} from '../types';
import { SUPABASE_SETUP_SQL, NAIL_SHAPES, PAYMENT_METHODS } from '../constants';
import { generateWhatsAppLink, generateId, formatCurrency, exportToPDF } from '../utils';
import { uploadImageAsset, normalizePhoneId } from '../src/lib/database';

interface AdminPanelProps {
  appointments: Appointment[];
  payments: PaymentRecord[];
  clients?: ClientProfile[];
  settings: AppSettings;
  expenses: Expense[];
  catalog: Record<string, CatalogItem>;
  dbStatus: DatabaseStatus;
  onRefreshData: () => Promise<void>;
  onUpdateStatus: (id: string, status: AppointmentStatus) => void;
  onUpdateAmount: (id: string, amount: number) => void;
  onUpdatePayment: (
    paymentId: string,
    appointmentId: string,
    patch: Partial<Pick<PaymentRecord, 'paymentStatus' | 'paidAmount' | 'referenceNumber' | 'notes'>>
  ) => Promise<void>;
  onSaveClient?: (client: ClientProfile) => Promise<void>;
  onUpdateSettings: (settings: AppSettings) => Promise<void> | void;
  onSaveService: (item: CatalogItem) => Promise<void>;
  onDeleteService: (id: string) => Promise<void>;
  onRestoreDefaultCatalog: () => Promise<void>;
  onDelete: (id: string) => void;
  onAddExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onSaveFavorite: (phone: string, fav: FavoriteBooking) => void;
}

const AdminPanel: React.FC<AdminPanelProps> = ({
  appointments = [],
  payments = [],
  clients = [],
  settings = { slotInterval: 90 } as AppSettings,
  expenses = [],
  catalog = {},
  dbStatus,
  onRefreshData,
  onUpdateStatus,
  onUpdatePayment,
  onSaveClient,
  onUpdateSettings,
  onSaveService,
  onDeleteService,
  onRestoreDefaultCatalog,
  onDelete,
  onAddExpense,
  onDeleteExpense
}) => {
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'appointments' | 'payments' | 'clients' | 'expenses' | 'services' | 'settings'
  >('dashboard');
  const [dateFilter, setDateFilter] = useState<'all' | 'day' | 'week' | 'month'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');
  const [clientSearch, setClientSearch] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isRefreshingDb, setIsRefreshingDb] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<string | null>(null);

  const [startDate] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0]
  );
  const [endDate] = useState(new Date().toISOString().split('T')[0]);

  const [editingService, setEditingService] = useState<CatalogItem | null>(null);
  const [editingExpense, setEditingExpense] = useState<Partial<Expense> | null>(null);
  const [editingClient, setEditingClient] = useState<Partial<ClientProfile> | null>(null);
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');
  const [chartRange, setChartRange] = useState<'6m' | '12m' | 'all'>('all');
  const [breakdownView, setBreakdownView] = useState<'expenses' | 'services'>('expenses');

  React.useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  const filteredAppointments = useMemo(() => {
    const now = new Date();
    const today = now.toISOString().split('T')[0];

    return appointments
      .filter((a) => {
        if (dateFilter === 'all') return true;
        if (dateFilter === 'day') return a.date === today;

        const aptDate = new Date(a.date + 'T00:00:00');
        if (dateFilter === 'week') {
          const weekAgo = new Date();
          weekAgo.setDate(now.getDate() - 7);
          return aptDate >= weekAgo && aptDate <= now;
        }
        if (dateFilter === 'month') {
          return (
            aptDate.getMonth() === now.getMonth() &&
            aptDate.getFullYear() === now.getFullYear()
          );
        }
        return true;
      })
      .slice();
  }, [appointments, dateFilter]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'all') return payments;
    return payments.filter((p) => p.paymentStatus === paymentFilter);
  }, [payments, paymentFilter]);

  const paymentSummary = useMemo(() => {
    const collected = payments
      .filter(
        (p) =>
          p.paymentStatus === PaymentStatus.PAID ||
          p.paymentStatus === PaymentStatus.PARTIAL
      )
      .reduce((sum, p) => sum + (p.paidAmount || 0), 0);

    const pending = payments
      .filter(
        (p) =>
          p.paymentStatus === PaymentStatus.PENDING ||
          p.paymentStatus === PaymentStatus.IN_REVIEW
      )
      .reduce((sum, p) => sum + Math.max(0, p.totalAmount - (p.paidAmount || 0)), 0);

    return { collected, pending, count: payments.length };
  }, [payments]);

  const sortedServices = useMemo(() => {
    return (Object.values(catalog || {}) as CatalogItem[]).sort(
      (a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99)
    );
  }, [catalog]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.nailShape && c.nailShape.toLowerCase().includes(q))
    );
  }, [clients, clientSearch]);

  const stats = useMemo<FinancialStats>(() => {
    const income = appointments
      .filter(
        (a) =>
          a.status === AppointmentStatus.COMPLETED ||
          a.status === AppointmentStatus.CONFIRMED
      )
      .reduce((sum, a) => sum + (a.amount || 0), 0);
    const expTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
    return { income, expenses: expTotal, net: income - expTotal };
  }, [appointments, expenses]);

  const confirmedCount = useMemo(() => {
    return appointments.filter(
      (a) =>
        a.status === AppointmentStatus.COMPLETED ||
        a.status === AppointmentStatus.CONFIRMED
    ).length;
  }, [appointments]);

  const monthlyFinancialData = useMemo(() => {
    const monthlyMap = new Map<
      string,
      { ingresos: number; egresos: number; citas: number }
    >();

    appointments.forEach((a) => {
      if (
        a.status !== AppointmentStatus.COMPLETED &&
        a.status !== AppointmentStatus.CONFIRMED
      )
        return;
      if (!a.date || a.date.length < 7) return;
      const key = a.date.slice(0, 7);
      const current = monthlyMap.get(key) || { ingresos: 0, egresos: 0, citas: 0 };
      current.ingresos += a.amount || 0;
      current.citas += 1;
      monthlyMap.set(key, current);
    });

    expenses.forEach((e) => {
      if (!e.date || e.date.length < 7) return;
      const key = e.date.slice(0, 7);
      const current = monthlyMap.get(key) || { ingresos: 0, egresos: 0, citas: 0 };
      current.egresos += e.amount || 0;
      monthlyMap.set(key, current);
    });

    const sortedKeys = Array.from(monthlyMap.keys()).sort((a, b) => a.localeCompare(b));
    const slicedKeys =
      chartRange === '6m'
        ? sortedKeys.slice(-6)
        : chartRange === '12m'
        ? sortedKeys.slice(-12)
        : sortedKeys;

    return slicedKeys.map((key) => {
      const [yearStr, monthStr] = key.split('-');
      const d = new Date(Number(yearStr), Number(monthStr) - 1, 1);
      const shortMonth = d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
      const label = `${
        shortMonth.charAt(0).toUpperCase() + shortMonth.slice(1)
      } ${yearStr.slice(-2)}`;
      const fullLabel = d.toLocaleDateString('es-ES', {
        month: 'long',
        year: 'numeric'
      });
      const entry = monthlyMap.get(key)!;
      const utilidad = entry.ingresos - entry.egresos;
      const margin =
        entry.ingresos > 0 ? Math.round((utilidad / entry.ingresos) * 100) : 0;

      return {
        monthKey: key,
        label,
        fullLabel: fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1),
        ingresos: entry.ingresos,
        egresos: entry.egresos,
        utilidad,
        citas: entry.citas,
        margin
      };
    });
  }, [appointments, expenses, chartRange]);

  const breakdownData = useMemo(() => {
    const map = new Map<string, number>();
    if (breakdownView === 'expenses') {
      expenses.forEach((e) => {
        const key = e.category || 'Otros';
        map.set(key, (map.get(key) || 0) + (e.amount || 0));
      });
    } else {
      appointments.forEach((a) => {
        if (
          a.status !== AppointmentStatus.COMPLETED &&
          a.status !== AppointmentStatus.CONFIRMED
        )
          return;
        const key = a.service || 'Servicio';
        map.set(key, (map.get(key) || 0) + (a.amount || 0));
      });
    }
    const entries = Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
    const total = entries.reduce((sum, item) => sum + item.value, 0);
    return entries.map((item) => ({
      ...item,
      percent: total > 0 ? Math.round((item.value / total) * 100) : 0
    }));
  }, [expenses, appointments, breakdownView]);

  const CHART_COLORS = ['#2C241B', '#D4AF37', '#8C6D46', '#B91C1C', '#5D534A', '#AA8C2C'];

  const formatCompactCurrency = (value: number) => {
    if (Math.abs(value) >= 1_000_000) {
      return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (Math.abs(value) >= 1_000) {
      return `${Math.round(value / 1_000)}k`;
    }
    return `${value}`;
  };

  const profitMargin = stats.income > 0 ? Math.round((stats.net / stats.income) * 100) : 0;

  const handleNotifyStatus = (apt: Appointment, status: AppointmentStatus) => {
    onUpdateStatus(apt.id, status);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && editingService) {
      setIsUploadingImage(true);
      try {
        const uploadedUrl = await uploadImageAsset(
          e.target.files[0],
          'services',
          editingService.id
        );
        setEditingService({ ...editingService, image: uploadedUrl });
      } catch (err) {
        console.error('Error al procesar la imagen:', err);
      } finally {
        setIsUploadingImage(false);
      }
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleCheckConnection = async () => {
    setIsRefreshingDb(true);
    try {
      await onRefreshData();
    } finally {
      setIsRefreshingDb(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 pb-24 space-y-8 animate-in fade-in duration-500">
      {/* ESTADO DE SUPABASE Y ACCIONES */}
      <div className="bg-white p-6 md:p-8 rounded-[2.5rem] border border-brand-200 shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <div
            className={`p-4 md:p-5 rounded-3xl ${
              dbStatus.schemaReady
                ? 'bg-brand-900 text-gold-400'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            <CloudSync className="w-8 h-8 md:w-10 md:h-10" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-2xl md:text-3xl text-brand-900">
                Base de Datos Supabase
              </h3>
              <span
                className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider ${
                  dbStatus.checking
                    ? 'bg-brand-100 text-brand-800'
                    : dbStatus.schemaReady && !(dbStatus.missingUpdates?.length)
                    ? 'bg-green-100 text-green-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {dbStatus.checking
                  ? 'Verificando...'
                  : dbStatus.schemaReady && !(dbStatus.missingUpdates?.length)
                  ? 'Conectado y Activo ✓'
                  : dbStatus.schemaReady
                  ? 'Actualización SQL Pendiente'
                  : !dbStatus.connected
                  ? 'Error de Conexión'
                  : 'Faltan Tablas SQL'}
              </span>
            </div>
            <p className="text-[10px] font-black uppercase text-brand-400 tracking-widest mt-1">
              Proyecto: nails-by-diva ({dbStatus.projectRef})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 w-full md:w-auto">
          <button
            onClick={handleCheckConnection}
            disabled={isRefreshingDb}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 py-4 bg-brand-50 border border-brand-200 text-brand-900 rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-100 transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshingDb ? 'animate-spin' : ''}`} />
            Sincronizar
          </button>
          <button
            onClick={() => setShowSqlModal(true)}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 px-5 py-4 bg-brand-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-black transition-all shadow-lg"
          >
            <Database className="w-4 h-4 text-gold-400" /> Script SQL
          </button>
          <button
            onClick={() => exportToPDF(appointments, expenses, startDate, endDate, stats)}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-4 bg-gold-500 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-gold-600 transition-all shadow-xl"
          >
            <FileText className="w-4 h-4" /> Exportar PDF
          </button>
        </div>
      </div>

      {/* ALERTA DE TABLAS O ACTUALIZACIONES SQL EN SUPABASE */}
      {!dbStatus.checking &&
        (!dbStatus.schemaReady || (dbStatus.missingUpdates?.length || 0) > 0) && (
        <div className="bg-amber-50 border-2 border-amber-200 rounded-[2rem] p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-black uppercase tracking-wider text-amber-900">
              {dbStatus.missingTables.length > 0
                ? 'Conexión con Supabase lista · Crea las tablas con 1 clic'
                : dbStatus.missingUpdates?.length
                ? 'Tablas conectadas · Actualización de columnas disponible'
                : 'No se pudo verificar el esquema de Supabase'}
            </p>
            <p className="text-xs text-amber-800 leading-relaxed">
              {dbStatus.missingTables.length > 0 ? (
                <>
                  Tu proyecto <span className="font-mono font-bold">{dbStatus.projectRef}</span>{' '}
                  está conectado, pero aún faltan las tablas ({dbStatus.missingTables.join(', ')}).
                  Copia el SQL, pégalo en tu SQL Editor de Supabase y pulsa "Run", luego presiona
                  Sincronizar.
                </>
              ) : dbStatus.missingUpdates?.length ? (
                <>
                  Tu proyecto <span className="font-mono font-bold">{dbStatus.projectRef}</span>{' '}
                  ya tiene las 7 tablas creadas y funcionando. Para activar los campos nuevos (
                  {dbStatus.missingUpdates.join(', ')}), copia el Script SQL actualizado, pulsa
                  "Run" en Supabase y luego presiona Sincronizar.
                </>
              ) : (
                <>
                  Hubo un problema temporal al consultar{' '}
                  <span className="font-mono font-bold">{dbStatus.projectRef}</span>:{' '}
                  {dbStatus.error || 'Verifica tu conexión y presiona Sincronizar.'}
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={handleCopySql}
              className="px-4 py-3 bg-amber-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-black transition-all"
            >
              {copiedSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedSql ? 'SQL Copiado' : 'Copiar SQL'}
            </button>
            <a
              href={`https://supabase.com/dashboard/project/${dbStatus.projectRef}/sql/new`}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-3 bg-white border border-amber-300 text-amber-900 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-amber-100 transition-all"
            >
              Abrir SQL Editor <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {/* TABS NAVIGATION */}
      <div className="flex overflow-x-auto no-scrollbar gap-2 bg-white/85 backdrop-blur-xl p-2 rounded-[2rem] border border-brand-200 shadow-sm sticky top-14 z-40">
        {[
          { id: 'dashboard', icon: LayoutDashboard, label: 'Resumen' },
          { id: 'appointments', icon: List, label: `Agenda (${appointments.length})` },
          { id: 'payments', icon: CreditCard, label: `Pagos (${payments.length})` },
          { id: 'clients', icon: Users, label: `Clientas (${clients.length})` },
          { id: 'expenses', icon: DollarSign, label: 'Egresos' },
          { id: 'services', icon: Sparkles, label: 'Servicios y Fotos' },
          { id: 'settings', icon: Settings, label: 'Ajustes' }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`flex items-center gap-2 px-5 py-4 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-brand-900 text-white shadow-xl'
                : 'text-brand-400 hover:bg-brand-50'
            }`}
          >
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      <div className="min-h-[500px]">
        {/* TAB: DASHBOARD FINANCIERO */}
        {activeTab === 'dashboard' && (
          <div className="space-y-8 animate-in slide-in-from-bottom-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-8 md:p-10 rounded-[2.5rem] border border-brand-200 shadow-lg text-center flex flex-col justify-between">
                <p className="text-[10px] font-black text-brand-400 uppercase tracking-widest mb-3">
                  Ventas Brutas
                </p>
                <h3 className="text-4xl lg:text-5xl font-mono font-black text-green-600">
                  {formatCurrency(stats.income)}
                </h3>
                <p className="text-[10px] mt-3 text-brand-400 font-bold uppercase tracking-wider">
                  {confirmedCount} citas confirmadas / finalizadas
                </p>
              </div>
              <div className="bg-white p-8 md:p-10 rounded-[2.5rem] border border-brand-200 shadow-lg text-center flex flex-col justify-between">
                <p className="text-[10px] font-black text-brand-400 uppercase tracking-widest mb-3">
                  Gastos
                </p>
                <h3 className="text-4xl lg:text-5xl font-mono font-black text-red-600">
                  {formatCurrency(stats.expenses)}
                </h3>
                <p className="text-[10px] mt-3 text-brand-400 font-bold uppercase tracking-wider">
                  {expenses.length} egresos registrados
                </p>
              </div>
              <div className="bg-brand-900 p-8 md:p-10 rounded-[2.5rem] shadow-xl text-center text-white flex flex-col justify-between">
                <p className="text-[10px] font-black text-gold-400 uppercase tracking-widest mb-3">
                  Utilidad Neta
                </p>
                <h3
                  className={`text-4xl lg:text-5xl font-mono font-black ${
                    stats.net < 0 ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {formatCurrency(stats.net)}
                </h3>
                <p className="text-[10px] mt-3 text-gold-400/90 font-bold uppercase tracking-wider">
                  Margen neto: {profitMargin}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white p-6 md:p-8 rounded-[2.5rem] border border-brand-200 shadow-xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-gold-600 text-[10px] font-black uppercase tracking-widest mb-1">
                      <TrendingUp className="w-4 h-4" /> Dashboard Financiero
                    </div>
                    <h3 className="font-serif text-2xl md:text-3xl text-brand-900">
                      Ingresos vs. Egresos Mensuales
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex bg-brand-50 p-1 rounded-xl border border-brand-100">
                      {(['6m', '12m', 'all'] as const).map((r) => (
                        <button
                          key={r}
                          onClick={() => setChartRange(r)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                            chartRange === r
                              ? 'bg-brand-900 text-white shadow-sm'
                              : 'text-brand-400 hover:text-brand-900'
                          }`}
                        >
                          {r === 'all' ? 'Todo' : r.toUpperCase()}
                        </button>
                      ))}
                    </div>

                    <div className="flex bg-brand-50 p-1 rounded-xl border border-brand-100">
                      <button
                        onClick={() => setChartType('area')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all ${
                          chartType === 'area'
                            ? 'bg-gold-500 text-white shadow-sm'
                            : 'text-brand-400 hover:text-brand-900'
                        }`}
                      >
                        <TrendingUp className="w-3.5 h-3.5" /> Área
                      </button>
                      <button
                        onClick={() => setChartType('bar')}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 transition-all ${
                          chartType === 'bar'
                            ? 'bg-gold-500 text-white shadow-sm'
                            : 'text-brand-400 hover:text-brand-900'
                        }`}
                      >
                        <BarChart3 className="w-3.5 h-3.5" /> Barras
                      </button>
                    </div>
                  </div>
                </div>

                {monthlyFinancialData.length === 0 ? (
                  <div className="h-[320px] flex flex-col items-center justify-center bg-brand-50/60 rounded-3xl border border-dashed border-brand-200 text-center p-6">
                    <BarChart3 className="w-10 h-10 text-brand-300 mb-3" />
                    <p className="font-serif text-lg text-brand-800">
                      Sin movimientos mensuales registrados
                    </p>
                    <p className="text-xs text-brand-400 mt-1">
                      Confirma citas o registra gastos para visualizar las tendencias.
                    </p>
                  </div>
                ) : (
                  <div className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      {chartType === 'area' ? (
                        <AreaChart
                          data={monthlyFinancialData}
                          margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.38} />
                              <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#DC2626" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#DC2626" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#EADFD0"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: '#5D534A', fontSize: 11, fontWeight: 700 }}
                            axisLine={{ stroke: '#DCC8B3' }}
                            tickLine={false}
                          />
                          <YAxis
                            tickFormatter={formatCompactCurrency}
                            tick={{ fill: '#5D534A', fontSize: 11, fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                            width={52}
                          />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload || !payload.length) return null;
                              const row = payload[0].payload;
                              return (
                                <div className="bg-brand-900 text-white p-4 rounded-2xl shadow-2xl border border-gold-500/30 min-w-[210px] space-y-2">
                                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                                    <span className="font-serif text-sm text-gold-400">
                                      {row.fullLabel}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase text-brand-200">
                                      {row.citas} citas
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="text-gold-400 font-semibold">
                                      Ingresos
                                    </span>
                                    <span className="font-mono font-bold">
                                      {formatCurrency(row.ingresos)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="text-red-300 font-semibold">
                                      Egresos
                                    </span>
                                    <span className="font-mono font-bold">
                                      {formatCurrency(row.egresos)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs pt-2 border-t border-white/10">
                                    <span className="font-bold uppercase text-[10px] tracking-wider text-brand-200">
                                      Utilidad
                                    </span>
                                    <span
                                      className={`font-mono font-black ${
                                        row.utilidad >= 0 ? 'text-green-400' : 'text-red-400'
                                      }`}
                                    >
                                      {formatCurrency(row.utilidad)}
                                    </span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{
                              fontSize: '11px',
                              fontWeight: 700,
                              paddingTop: '12px'
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="ingresos"
                            name="Ingresos"
                            stroke="#D4AF37"
                            strokeWidth={3}
                            fillOpacity={1}
                            fill="url(#incomeGrad)"
                            dot={{ r: 4, fill: '#D4AF37', strokeWidth: 2, stroke: '#fff' }}
                            activeDot={{ r: 6 }}
                          />
                          <Area
                            type="monotone"
                            dataKey="egresos"
                            name="Egresos"
                            stroke="#DC2626"
                            strokeWidth={2.5}
                            fillOpacity={1}
                            fill="url(#expenseGrad)"
                            dot={{ r: 4, fill: '#DC2626', strokeWidth: 2, stroke: '#fff' }}
                            activeDot={{ r: 6 }}
                          />
                        </AreaChart>
                      ) : (
                        <BarChart
                          data={monthlyFinancialData}
                          margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#EADFD0"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: '#5D534A', fontSize: 11, fontWeight: 700 }}
                            axisLine={{ stroke: '#DCC8B3' }}
                            tickLine={false}
                          />
                          <YAxis
                            tickFormatter={formatCompactCurrency}
                            tick={{ fill: '#5D534A', fontSize: 11, fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                            width={52}
                          />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload || !payload.length) return null;
                              const row = payload[0].payload;
                              return (
                                <div className="bg-brand-900 text-white p-4 rounded-2xl shadow-2xl border border-gold-500/30 min-w-[210px] space-y-2">
                                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                                    <span className="font-serif text-sm text-gold-400">
                                      {row.fullLabel}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase text-brand-200">
                                      {row.citas} citas
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="text-gold-400 font-semibold">
                                      Ingresos
                                    </span>
                                    <span className="font-mono font-bold">
                                      {formatCurrency(row.ingresos)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="text-red-300 font-semibold">
                                      Egresos
                                    </span>
                                    <span className="font-mono font-bold">
                                      {formatCurrency(row.egresos)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center text-xs pt-2 border-t border-white/10">
                                    <span className="font-bold uppercase text-[10px] tracking-wider text-brand-200">
                                      Utilidad
                                    </span>
                                    <span
                                      className={`font-mono font-black ${
                                        row.utilidad >= 0 ? 'text-green-400' : 'text-red-400'
                                      }`}
                                    >
                                      {formatCurrency(row.utilidad)}
                                    </span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{
                              fontSize: '11px',
                              fontWeight: 700,
                              paddingTop: '12px'
                            }}
                          />
                          <Bar
                            dataKey="ingresos"
                            name="Ingresos"
                            fill="#2C241B"
                            radius={[8, 8, 0, 0]}
                            maxBarSize={36}
                          />
                          <Bar
                            dataKey="egresos"
                            name="Egresos"
                            fill="#DC2626"
                            radius={[8, 8, 0, 0]}
                            maxBarSize={36}
                          />
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="lg:col-span-4 bg-white p-6 md:p-8 rounded-[2.5rem] border border-brand-200 shadow-xl flex flex-col justify-between space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-gold-600 text-[10px] font-black uppercase tracking-widest mb-1">
                      <PieChartIcon className="w-3.5 h-3.5" /> Distribución
                    </div>
                    <h3 className="font-serif text-xl text-brand-900">
                      {breakdownView === 'expenses'
                        ? 'Gastos por Categoría'
                        : 'Ingresos por Servicio'}
                    </h3>
                  </div>
                  <div className="flex bg-brand-50 p-1 rounded-xl border border-brand-100">
                    <button
                      onClick={() => setBreakdownView('expenses')}
                      className={`px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${
                        breakdownView === 'expenses'
                          ? 'bg-brand-900 text-white'
                          : 'text-brand-400 hover:text-brand-900'
                      }`}
                    >
                      Egresos
                    </button>
                    <button
                      onClick={() => setBreakdownView('services')}
                      className={`px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase transition-all ${
                        breakdownView === 'services'
                          ? 'bg-brand-900 text-white'
                          : 'text-brand-400 hover:text-brand-900'
                      }`}
                    >
                      Servicios
                    </button>
                  </div>
                </div>

                {breakdownData.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-center py-12 text-brand-300 text-xs italic">
                    Sin datos para mostrar
                  </div>
                ) : (
                  <>
                    <div className="h-[180px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={breakdownData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={48}
                            outerRadius={74}
                            paddingAngle={3}
                          >
                            {breakdownData.map((entry, idx) => (
                              <Cell
                                key={entry.name}
                                fill={CHART_COLORS[idx % CHART_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: number) => formatCurrency(value)}
                            contentStyle={{
                              backgroundColor: '#2C241B',
                              border: 'none',
                              borderRadius: '12px',
                              color: '#fff',
                              fontSize: '12px'
                            }}
                            itemStyle={{ color: '#E5C558', fontWeight: 700 }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2.5 max-h-[150px] overflow-y-auto pr-1">
                      {breakdownData.map((item, idx) => (
                        <div
                          key={item.name}
                          className="flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: CHART_COLORS[idx % CHART_COLORS.length]
                              }}
                            />
                            <span className="font-bold text-brand-800 truncate">
                              {item.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-black text-brand-400">
                              {item.percent}%
                            </span>
                            <span className="font-mono font-bold text-brand-900">
                              {formatCurrency(item.value)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {monthlyFinancialData.length > 0 && (
              <div className="bg-white p-6 md:p-8 rounded-[2.5rem] border border-brand-200 shadow-lg overflow-hidden">
                <h4 className="font-serif text-xl text-brand-900 mb-4">Detalle Mensual</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-brand-200 text-[10px] font-black uppercase tracking-widest text-brand-400">
                        <th className="py-3 pr-4">Mes</th>
                        <th className="py-3 px-4 text-center">Citas</th>
                        <th className="py-3 px-4 text-right">Ingresos</th>
                        <th className="py-3 px-4 text-right">Egresos</th>
                        <th className="py-3 px-4 text-right">Utilidad Neta</th>
                        <th className="py-3 pl-4 text-right">Margen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-100 text-xs">
                      {monthlyFinancialData
                        .slice()
                        .reverse()
                        .map((row) => (
                          <tr
                            key={row.monthKey}
                            className="hover:bg-brand-50/70 transition-colors"
                          >
                            <td className="py-3.5 pr-4 font-bold text-brand-900">
                              {row.fullLabel}
                            </td>
                            <td className="py-3.5 px-4 text-center font-mono text-brand-800">
                              {row.citas}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-green-600">
                              {formatCurrency(row.ingresos)}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-red-600">
                              {formatCurrency(row.egresos)}
                            </td>
                            <td
                              className={`py-3.5 px-4 text-right font-mono font-black ${
                                row.utilidad >= 0 ? 'text-brand-900' : 'text-red-600'
                              }`}
                            >
                              {formatCurrency(row.utilidad)}
                            </td>
                            <td className="py-3.5 pl-4 text-right">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black ${
                                  row.margin >= 0
                                    ? 'bg-green-50 text-green-700'
                                    : 'bg-red-50 text-red-700'
                                }`}
                              >
                                {row.margin >= 0 ? (
                                  <TrendingUp className="w-3 h-3" />
                                ) : (
                                  <TrendingDown className="w-3 h-3" />
                                )}
                                {row.margin}%
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: AGENDA DE TURNOS */}
        {activeTab === 'appointments' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h3 className="font-serif text-3xl">Agenda de Turnos y Pedidos</h3>
              <div className="flex bg-brand-50 p-1 rounded-xl border border-brand-100">
                {(['all', 'day', 'week', 'month'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setDateFilter(f)}
                    className={`px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${
                      dateFilter === f
                        ? 'bg-brand-900 text-white shadow-md'
                        : 'text-brand-400 hover:text-brand-900'
                    }`}
                  >
                    {f === 'all'
                      ? 'Todos'
                      : f === 'day'
                      ? 'Hoy'
                      : f === 'week'
                      ? 'Semana'
                      : 'Mes'}
                  </button>
                ))}
              </div>
            </div>

            {filteredAppointments.length === 0 ? (
              <div className="bg-white p-20 rounded-[3rem] border border-brand-200 shadow-inner text-center">
                <CalendarIcon className="w-12 h-12 text-brand-200 mx-auto mb-4" />
                <p className="text-brand-400 font-serif italic">
                  No hay citas para este periodo
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredAppointments.map((a) => (
                  <div
                    key={a.id}
                    className={`bg-white p-6 rounded-[2rem] border-l-8 shadow-md flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 transition-all ${
                      a.status === AppointmentStatus.CANCELLED
                        ? 'opacity-60 grayscale border-gray-400'
                        : 'border-brand-900'
                    }`}
                  >
                    <div className="flex-1 text-left w-full space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <h4 className="font-serif text-2xl text-brand-900">
                          {a.clientName}
                        </h4>
                        <span
                          className={`text-[8px] font-black uppercase px-3 py-1 rounded-full text-white ${
                            a.status === AppointmentStatus.CONFIRMED
                              ? 'bg-green-600'
                              : a.status === AppointmentStatus.IN_REVIEW
                              ? 'bg-orange-500'
                              : a.status === AppointmentStatus.COMPLETED
                              ? 'bg-blue-600'
                              : a.status === AppointmentStatus.CANCELLED
                              ? 'bg-gray-500'
                              : 'bg-yellow-500'
                          }`}
                        >
                          {a.status}
                        </span>
                        <span className="text-[9px] font-mono font-bold px-2.5 py-1 rounded-full bg-brand-50 text-brand-800 border border-brand-200">
                          {a.paymentMethod} · {formatCurrency(a.amount || 0)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-4 text-xs font-bold text-brand-400 uppercase">
                        <span className="flex items-center gap-1">
                          <CalendarIcon className="w-3 h-3" /> {a.date}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {a.time}hs
                        </span>
                        <span className="flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-gold-500" /> {a.service}
                        </span>
                        {a.paymentReference && (
                          <span className="font-mono text-brand-800">
                            Ref: {a.paymentReference}
                          </span>
                        )}
                      </div>
                      {a.notes && (
                        <p className="text-xs text-brand-800 italic bg-brand-50 px-3 py-2 rounded-xl">
                          "{a.notes}"
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 w-full lg:w-auto">
                      {a.paymentProof && (
                        <button
                          onClick={() => setProofPreviewUrl(a.paymentProof!)}
                          className="p-3 bg-amber-50 text-amber-700 rounded-xl hover:bg-amber-600 hover:text-white transition-all flex items-center gap-1.5 text-[8px] font-black uppercase"
                        >
                          <ZoomIn className="w-4 h-4" /> Comprobante
                        </button>
                      )}
                      {a.status !== AppointmentStatus.CANCELLED && (
                        <>
                          <button
                            onClick={() =>
                              handleNotifyStatus(a, AppointmentStatus.IN_REVIEW)
                            }
                            className="flex-1 lg:flex-none p-3 bg-orange-50 text-orange-600 rounded-xl hover:bg-orange-600 hover:text-white transition-all flex items-center justify-center gap-1.5 text-[8px] font-black uppercase"
                          >
                            <Clock className="w-4 h-4" /> Revisión
                          </button>
                          <button
                            onClick={() =>
                              handleNotifyStatus(a, AppointmentStatus.CONFIRMED)
                            }
                            className="flex-1 lg:flex-none p-3 bg-green-50 text-green-600 rounded-xl hover:bg-green-600 hover:text-white transition-all flex items-center justify-center gap-1.5 text-[8px] font-black uppercase"
                          >
                            <CheckCircle className="w-4 h-4" /> Confirmar
                          </button>
                          <button
                            onClick={() =>
                              handleNotifyStatus(a, AppointmentStatus.COMPLETED)
                            }
                            className="flex-1 lg:flex-none p-3 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all flex items-center justify-center gap-1.5 text-[8px] font-black uppercase"
                          >
                            <Sparkles className="w-4 h-4" /> Finalizar
                          </button>
                          <button
                            onClick={() =>
                              handleNotifyStatus(a, AppointmentStatus.CANCELLED)
                            }
                            className="flex-1 lg:flex-none p-3 bg-red-50 text-red-600 rounded-xl hover:bg-red-600 hover:text-white transition-all flex items-center justify-center gap-1.5 text-[8px] font-black uppercase"
                          >
                            <X className="w-4 h-4" /> Cancelar
                          </button>
                        </>
                      )}
                      <a
                        href={generateWhatsAppLink(a, false, a.status, settings.businessPhone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3 bg-[#25D366]/15 text-[#128C7E] rounded-xl hover:bg-[#25D366] hover:text-white transition-all flex items-center justify-center gap-1.5 text-[8px] font-black uppercase"
                        title="Notificar por WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" /> WhatsApp
                      </a>
                      <button
                        onClick={() => onDelete(a.id)}
                        className="p-3 bg-red-50 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition-all"
                        title="Eliminar Permanentemente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: PAGOS ALMACENADOS EN SUPABASE */}
        {activeTab === 'payments' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-[2rem] border border-brand-200 shadow-sm">
                <p className="text-[10px] font-black uppercase tracking-widest text-brand-400">
                  Total Cobrado (Confirmado)
                </p>
                <p className="text-3xl font-mono font-black text-green-600 mt-2">
                  {formatCurrency(paymentSummary.collected)}
                </p>
              </div>
              <div className="bg-white p-6 rounded-[2rem] border border-brand-200 shadow-sm">
                <p className="text-[10px] font-black uppercase tracking-widest text-brand-400">
                  Por Cobrar / En Revisión
                </p>
                <p className="text-3xl font-mono font-black text-amber-600 mt-2">
                  {formatCurrency(paymentSummary.pending)}
                </p>
              </div>
              <div className="bg-brand-900 text-white p-6 rounded-[2rem] shadow-sm">
                <p className="text-[10px] font-black uppercase tracking-widest text-gold-400">
                  Transacciones en BD
                </p>
                <p className="text-3xl font-mono font-black mt-2">{paymentSummary.count}</p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <h3 className="font-serif text-3xl text-brand-900">
                Historial Completo de Pagos
              </h3>
              <div className="flex flex-wrap bg-brand-50 p-1 rounded-xl border border-brand-100 gap-1">
                {(
                  [
                    'all',
                    PaymentStatus.PAID,
                    PaymentStatus.IN_REVIEW,
                    PaymentStatus.PENDING,
                    PaymentStatus.PARTIAL
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    onClick={() => setPaymentFilter(st)}
                    className={`px-3 py-2 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all ${
                      paymentFilter === st
                        ? 'bg-brand-900 text-white shadow'
                        : 'text-brand-400 hover:text-brand-900'
                    }`}
                  >
                    {st === 'all' ? 'Todos' : st}
                  </button>
                ))}
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="bg-white p-16 rounded-[2.5rem] border border-brand-200 text-center text-brand-400">
                <CreditCard className="w-10 h-10 mx-auto mb-3 text-brand-200" />
                <p className="font-serif italic">No hay pagos registrados con este filtro</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="bg-white p-6 rounded-[2rem] border border-brand-200 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                  >
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-[10px] font-black px-2.5 py-1 rounded-lg bg-brand-100 text-brand-900">
                          {pay.id}
                        </span>
                        <h4 className="font-serif text-xl text-brand-900">
                          {pay.clientName}
                        </h4>
                        <span
                          className={`text-[9px] font-black uppercase px-3 py-1 rounded-full ${
                            pay.paymentStatus === PaymentStatus.PAID
                              ? 'bg-green-100 text-green-700'
                              : pay.paymentStatus === PaymentStatus.IN_REVIEW
                              ? 'bg-orange-100 text-orange-700'
                              : pay.paymentStatus === PaymentStatus.PARTIAL
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {pay.paymentStatus}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-brand-800">
                        <span>
                          <strong>Servicio:</strong> {pay.serviceTitle}
                        </span>
                        <span>
                          <strong>Método:</strong> {pay.paymentMethod} (
                          {pay.bankName || 'Directo'})
                        </span>
                        <span>
                          <strong>Pagador:</strong> {pay.payerName || pay.clientName}
                        </span>
                        {pay.referenceNumber && (
                          <span className="font-mono">
                            <strong>Ref:</strong> {pay.referenceNumber}
                          </span>
                        )}
                        <span>
                          <strong>Tel:</strong> {pay.clientPhone}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="text-left sm:text-right">
                        <p className="text-[9px] font-black uppercase text-brand-400">
                          Pagado / Total
                        </p>
                        <p className="font-mono font-black text-base text-brand-900">
                          {formatCurrency(pay.paidAmount)} /{' '}
                          <span className="text-brand-400">
                            {formatCurrency(pay.totalAmount)}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {pay.proofUrl && (
                          <button
                            onClick={() => setProofPreviewUrl(pay.proofUrl!)}
                            className="px-3 py-2.5 bg-amber-50 text-amber-800 rounded-xl text-[9px] font-black uppercase flex items-center gap-1.5 hover:bg-amber-100"
                          >
                            <ZoomIn className="w-3.5 h-3.5" /> Comprobante
                          </button>
                        )}
                        <button
                          onClick={() =>
                            onUpdatePayment(pay.id, pay.appointmentId, {
                              paymentStatus: PaymentStatus.PAID,
                              paidAmount: pay.totalAmount
                            })
                          }
                          className="px-3.5 py-2.5 bg-green-600 text-white rounded-xl text-[9px] font-black uppercase hover:bg-green-700 transition-colors"
                        >
                          Marcar Pagado
                        </button>
                        <button
                          onClick={() =>
                            onUpdatePayment(pay.id, pay.appointmentId, {
                              paymentStatus: PaymentStatus.PARTIAL,
                              paidAmount: Math.round(pay.totalAmount * 0.5)
                            })
                          }
                          className="px-3.5 py-2.5 bg-blue-50 text-blue-700 rounded-xl text-[9px] font-black uppercase hover:bg-blue-100 transition-colors"
                        >
                          Seña 50%
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: CLIENTAS Y FICHAS */}
        {activeTab === 'clients' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-5">
            <div className="bg-white p-6 rounded-[2rem] border border-brand-200 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="font-serif text-2xl text-brand-900">
                  Fichas de Clientas
                </h3>
                <p className="text-xs text-brand-400 mt-1">
                  Preferencias de forma, historial de visitas y notas técnicas guardadas en
                  Supabase.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-brand-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar por nombre o tel..."
                    className="w-full bg-brand-50 border border-brand-200 pl-10 pr-4 py-3 rounded-xl text-xs font-semibold outline-none focus:border-brand-900"
                  />
                </div>
                <button
                  onClick={() =>
                    setEditingClient({
                      fullName: '',
                      phone: '',
                      email: '',
                      nailShape: 'Almendra',
                      preferredPayment: PaymentMethod.TRANSFER,
                      totalVisits: 0,
                      totalSpent: 0
                    })
                  }
                  className="flex items-center justify-center gap-2 px-5 py-3 bg-brand-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-black transition-all shadow-lg"
                >
                  <Plus className="w-4 h-4" /> Nueva Ficha
                </button>
              </div>
            </div>

            {filteredClients.length === 0 ? (
              <div className="bg-white p-16 rounded-[2.5rem] border border-brand-200 text-center text-brand-400">
                <Users className="w-10 h-10 mx-auto mb-3 text-brand-200" />
                <p className="font-serif italic">
                  {clientSearch
                    ? 'No hay clientas que coincidan con tu búsqueda'
                    : 'Aún no hay fichas registradas'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredClients.map((client) => {
                  const favSrvTitle =
                    (client.preferredService && catalog[client.preferredService]?.title) ||
                    client.preferredService ||
                    'Sin preferencia';
                  const waDigits = client.phone.replace(/\D/g, '');
                  return (
                    <div
                      key={client.id}
                      className="bg-white p-6 rounded-[2rem] border border-brand-200 shadow-sm space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h4 className="font-serif text-2xl text-brand-900">
                              {client.fullName}
                            </h4>
                            <p className="text-xs font-mono text-brand-400 mt-0.5 flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-gold-600" /> {client.phone}
                            </p>
                          </div>
                          <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-brand-50 text-brand-800 border border-brand-200">
                            {client.totalVisits || 0} visitas
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 text-xs bg-brand-50 p-3.5 rounded-2xl">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-brand-400 block">
                              Forma Favorita
                            </span>
                            <span className="font-bold text-brand-900">
                              {client.nailShape || 'Sin definir'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-brand-400 block">
                              Total Invertido
                            </span>
                            <span className="font-mono tabular-nums font-bold text-brand-900">
                              {formatCurrency(client.totalSpent || 0)}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-brand-400 block">
                              Servicio Base
                            </span>
                            <span className="font-semibold text-brand-800 truncate block">
                              {favSrvTitle}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-brand-400 block">
                              Última Visita
                            </span>
                            <span className="font-semibold text-brand-800">
                              {client.lastVisit || 'Pendiente'}
                            </span>
                          </div>
                        </div>

                        {client.allergiesNotes && (
                          <p className="text-xs text-brand-800 bg-amber-50/70 border border-amber-200 px-3.5 py-2.5 rounded-xl italic">
                            Nota técnica: "{client.allergiesNotes}"
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-brand-100">
                        <button
                          onClick={() => setEditingClient(client)}
                          className="flex-1 py-2.5 px-4 bg-brand-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-black transition-colors flex items-center justify-center gap-1.5"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Editar Ficha
                        </button>
                        {waDigits && (
                          <a
                            href={`https://api.whatsapp.com/send?phone=${waDigits}`}
                            target="_blank"
                            rel="noreferrer"
                            className="py-2.5 px-4 bg-[#25D366] text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB: EGRESOS */}
        {activeTab === 'expenses' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-5">
            <div className="flex justify-between items-center bg-white p-6 rounded-[2rem] border border-brand-200 shadow-md">
              <h3 className="font-serif text-2xl text-brand-900">Egresos</h3>
              <button
                onClick={() =>
                  setEditingExpense({
                    id: generateId(),
                    date: new Date().toISOString().split('T')[0],
                    category: 'Insumos',
                    amount: 0,
                    description: ''
                  })
                }
                className="flex items-center gap-2 px-6 py-4 bg-brand-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl"
              >
                <Plus className="w-4 h-4" /> Registrar Gasto
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {expenses.length === 0 ? (
                <p className="col-span-3 text-center py-20 text-brand-300">
                  No hay gastos registrados
                </p>
              ) : (
                expenses
                  .slice()
                  .reverse()
                  .map((e) => (
                    <div
                      key={e.id}
                      className="bg-white p-6 rounded-[2.5rem] border border-brand-200 shadow-sm"
                    >
                      <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-brand-50 rounded-xl text-red-600 font-mono font-black text-lg">
                          {formatCurrency(e.amount)}
                        </div>
                        <button
                          onClick={() => onDeleteExpense(e.id)}
                          className="text-brand-200 hover:text-red-500 transition-colors"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                      <h4 className="font-serif text-xl text-brand-900 mb-2">
                        {e.description}
                      </h4>
                      <p className="text-[9px] font-black uppercase text-brand-400">
                        {e.category} | {e.date}
                      </p>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}

        {/* TAB: SERVICIOS Y FOTOS EDITABLES */}
        {activeTab === 'services' && (
          <div className="space-y-8 animate-in slide-in-from-bottom-5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-[2rem] border border-brand-200 shadow-md">
              <div>
                <h3 className="font-serif text-2xl text-brand-900">
                  Catálogo Editable y Fotos Reales
                </h3>
                <p className="text-xs text-brand-400 mt-1">
                  Edita precios, descripciones, duración, visibilidad o sube nuevas fotos
                  directamente desde tu dispositivo.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                <button
                  onClick={onRestoreDefaultCatalog}
                  className="flex items-center gap-2 px-5 py-3.5 bg-brand-50 border border-brand-200 text-brand-900 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-brand-100 transition-all"
                >
                  <RotateCcw className="w-4 h-4" /> Restaurar Fotos Base
                </button>
                <button
                  onClick={() =>
                    setEditingService({
                      id: `SRV-${generateId()}`,
                      title: '',
                      price: 0,
                      description: '',
                      image: sortedServices[0]?.image || '',
                      durationMinutes: 90,
                      active: true,
                      sortOrder: sortedServices.length + 1
                    })
                  }
                  className="flex items-center gap-2 px-6 py-3.5 bg-brand-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-xl hover:bg-black transition-all"
                >
                  <Plus className="w-4 h-4" /> Nuevo Servicio
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {sortedServices.map((s) => (
                <div
                  key={s.id}
                  className={`bg-white rounded-[2.5rem] border border-brand-200 shadow-xl overflow-hidden flex flex-col group h-full hover:border-gold-500 transition-all ${
                    s.active === false ? 'opacity-60' : ''
                  }`}
                >
                  <div className="relative h-52 overflow-hidden bg-brand-100">
                    <img
                      src={s.image}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                      alt={s.title}
                    />
                    <div className="absolute top-4 left-4 flex gap-2">
                      <span
                        className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider shadow ${
                          s.active !== false
                            ? 'bg-green-600 text-white'
                            : 'bg-gray-700 text-white'
                        }`}
                      >
                        {s.active !== false ? 'Visible' : 'Oculto'}
                      </span>
                      <span className="px-3 py-1 rounded-full bg-white/90 text-brand-900 text-[9px] font-black uppercase shadow">
                        {s.durationMinutes || 90} min
                      </span>
                    </div>
                    <div className="absolute top-4 right-4 flex gap-2">
                      <button
                        onClick={() =>
                          onSaveService({ ...s, active: s.active === false })
                        }
                        className="p-2.5 bg-white/90 backdrop-blur-md rounded-full text-brand-900 shadow-xl hover:bg-brand-900 hover:text-white transition-all"
                        title={s.active !== false ? 'Ocultar servicio' : 'Mostrar servicio'}
                      >
                        {s.active !== false ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <EyeOff className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        onClick={() => setEditingService(s)}
                        className="p-2.5 bg-white/90 backdrop-blur-md rounded-full text-brand-900 shadow-xl hover:bg-brand-900 hover:text-white transition-all"
                        title="Editar servicio y foto"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex justify-between items-start gap-2 mb-2">
                      <h4 className="font-serif text-xl text-brand-900">{s.title}</h4>
                      <span className="text-[10px] font-mono text-brand-400">
                        #{s.sortOrder ?? '-'}
                      </span>
                    </div>
                    <p className="text-xs text-brand-800 line-clamp-3 mb-6 opacity-75 leading-relaxed flex-1">
                      {s.description}
                    </p>
                    <div className="flex items-center justify-between pt-4 border-t border-brand-50">
                      <p className="font-mono font-black text-lg text-brand-900">
                        {formatCurrency(s.price)}
                      </p>
                      <button
                        onClick={() => setEditingService(s)}
                        className="text-[10px] font-black uppercase tracking-widest text-gold-600 hover:text-brand-900"
                      >
                        Cambiar Foto / Editar
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: AJUSTES DEL STUDIO */}
        {activeTab === 'settings' && (
          <div className="max-w-2xl mx-auto space-y-8 animate-in slide-in-from-bottom-5">
            <div className="bg-white p-8 md:p-10 rounded-[2.5rem] border border-brand-200 shadow-xl space-y-8">
              <h3 className="font-serif text-3xl text-brand-900 text-center">
                Configuración del Studio
              </h3>

              <div className="space-y-5 pt-6 border-t border-brand-100">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    Intervalo de Turnos
                  </label>
                  <select
                    className="w-full bg-brand-50 border border-brand-200 p-4 rounded-2xl text-xs font-bold outline-none focus:border-brand-900"
                    value={localSettings.slotInterval}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        slotInterval: Number(e.target.value) as 60 | 90
                      })
                    }
                  >
                    <option value={60}>60 Minutos</option>
                    <option value={90}>90 Minutos</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    WhatsApp del Studio (con código de país)
                  </label>
                  <input
                    type="text"
                    className="w-full bg-brand-50 border border-brand-200 p-4 rounded-2xl font-mono text-sm outline-none focus:border-brand-900"
                    value={localSettings.businessPhone || ''}
                    onChange={(e) =>
                      setLocalSettings({ ...localSettings, businessPhone: e.target.value })
                    }
                    placeholder="595992698406"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                      Cuenta Banco Familiar
                    </label>
                    <input
                      type="text"
                      className="w-full bg-brand-50 border border-brand-200 p-4 rounded-2xl font-mono text-sm outline-none focus:border-brand-900"
                      value={localSettings.bankFamiliarAccount || ''}
                      onChange={(e) =>
                        setLocalSettings({
                          ...localSettings,
                          bankFamiliarAccount: e.target.value
                        })
                      }
                      placeholder="815643114"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                      Alias / C.I. Ueno Bank
                    </label>
                    <input
                      type="text"
                      className="w-full bg-brand-50 border border-brand-200 p-4 rounded-2xl font-mono text-sm outline-none focus:border-brand-900"
                      value={localSettings.bankUenoAlias || ''}
                      onChange={(e) =>
                        setLocalSettings({
                          ...localSettings,
                          bankUenoAlias: e.target.value
                        })
                      }
                      placeholder="4437206"
                    />
                  </div>
                </div>

                <button
                  onClick={() => onUpdateSettings(localSettings)}
                  className="w-full py-4 bg-brand-900 text-white rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-black transition-all shadow-xl"
                >
                  Guardar Ajustes en Supabase
                </button>

                <div className="p-6 bg-brand-50 rounded-2xl border border-brand-100">
                  <div className="flex items-center gap-3 mb-2">
                    <Info className="w-4 h-4 text-brand-900" />
                    <h4 className="text-[10px] font-black uppercase text-brand-900 tracking-widest">
                      Conexión Supabase
                    </h4>
                  </div>
                  <p className="text-xs text-brand-800 leading-relaxed">
                    Todos los pedidos, datos de pagos, servicios, fotos y ajustes se
                    sincronizan con el proyecto{' '}
                    <span className="font-mono font-bold">{dbStatus.projectRef}</span>.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL EDITAR / CREAR SERVICIO CON SUBIDA DE FOTO */}
      {editingService && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-brand-900/90 backdrop-blur-xl p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-[3rem] shadow-2xl p-6 md:p-10 space-y-6 my-auto animate-in zoom-in duration-300">
            <div className="flex justify-between items-center">
              <h3 className="font-serif text-3xl text-brand-900">
                {catalog[editingService.id] ? 'Editar Servicio' : 'Nuevo Servicio'}
              </h3>
              <button
                onClick={() => {
                  setEditingService(null);
                  setConfirmDeleteServiceId(null);
                }}
                className="p-2 text-brand-300 hover:text-brand-900 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Vista previa y carga de foto */}
              <div className="relative h-48 w-full rounded-2xl overflow-hidden bg-brand-50 border border-brand-200 flex items-center justify-center group">
                {editingService.image ? (
                  <img
                    src={editingService.image}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    alt="Preview"
                  />
                ) : (
                  <ImageIcon className="w-10 h-10 text-brand-200" />
                )}
                <label className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition-opacity">
                  <div className="flex flex-col items-center text-white bg-brand-900/80 px-5 py-3 rounded-2xl">
                    {isUploadingImage ? (
                      <span className="animate-pulse font-black uppercase text-[10px]">
                        Subiendo Imagen...
                      </span>
                    ) : (
                      <>
                        <Upload className="w-5 h-5 mb-1.5" />
                        <span className="font-black uppercase text-[10px]">
                          Subir Foto Real desde Dispositivo
                        </span>
                      </>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                    disabled={isUploadingImage}
                  />
                </label>
              </div>

              <div className="flex items-center gap-3">
                <label className="px-4 py-3 bg-brand-100 hover:bg-brand-200 text-brand-900 rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer flex items-center gap-2 shrink-0 transition-colors">
                  <Upload className="w-4 h-4" />
                  {isUploadingImage ? 'Subiendo...' : 'Cargar Archivo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageUpload}
                    disabled={isUploadingImage}
                  />
                </label>
                <input
                  type="url"
                  placeholder="O pega una URL de imagen (https://...)"
                  className="flex-1 bg-brand-50 border border-brand-200 p-3 rounded-xl text-xs font-mono"
                  value={
                    editingService.image.startsWith('data:')
                      ? ''
                      : editingService.image
                  }
                  onChange={(e) =>
                    setEditingService({ ...editingService, image: e.target.value })
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    Nombre del Servicio
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Soft Gel Diseño"
                    className="w-full bg-brand-50 border border-brand-200 p-3.5 rounded-xl font-bold"
                    value={editingService.title}
                    onChange={(e) =>
                      setEditingService({ ...editingService, title: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    Precio (Gs)
                  </label>
                  <input
                    type="number"
                    placeholder="100000"
                    className="w-full bg-brand-50 border border-brand-200 p-3.5 rounded-xl font-mono font-bold"
                    value={editingService.price}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        price: Number(e.target.value)
                      })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-center">
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    Duración (min)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl font-mono text-sm"
                    value={editingService.durationMinutes || 90}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        durationMinutes: Number(e.target.value)
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                    Orden
                  </label>
                  <input
                    type="number"
                    className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl font-mono text-sm"
                    value={editingService.sortOrder ?? 1}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        sortOrder: Number(e.target.value)
                      })
                    }
                  />
                </div>
                <label className="flex items-center gap-2 pt-4 cursor-pointer col-span-2 sm:col-span-1">
                  <input
                    type="checkbox"
                    checked={editingService.active !== false}
                    onChange={(e) =>
                      setEditingService({
                        ...editingService,
                        active: e.target.checked
                      })
                    }
                    className="w-4 h-4 accent-brand-900"
                  />
                  <span className="text-xs font-bold text-brand-900">
                    Visible en Web
                  </span>
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400 ml-1">
                  Descripción
                </label>
                <textarea
                  placeholder="Descripción del servicio..."
                  className="w-full bg-brand-50 border border-brand-200 p-4 rounded-xl h-24 text-sm resize-none"
                  value={editingService.description}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      description: e.target.value
                    })
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              {catalog[editingService.id] && (
                confirmDeleteServiceId === editingService.id ? (
                  <button
                    onClick={async () => {
                      await onDeleteService(editingService.id);
                      setConfirmDeleteServiceId(null);
                      setEditingService(null);
                    }}
                    className="px-4 py-4 bg-red-600 text-white rounded-2xl font-black uppercase text-[10px]"
                  >
                    Confirmar Borrar
                  </button>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteServiceId(editingService.id)}
                    className="px-4 py-4 bg-red-50 text-red-600 rounded-2xl font-black uppercase text-[10px] hover:bg-red-100"
                  >
                    Eliminar
                  </button>
                )
              )}
              <button
                onClick={() => {
                  setEditingService(null);
                  setConfirmDeleteServiceId(null);
                }}
                className="flex-1 py-4 bg-brand-50 rounded-2xl font-black uppercase text-xs"
              >
                Cerrar
              </button>
              <button
                disabled={!editingService.title.trim() || isUploadingImage}
                onClick={async () => {
                  await onSaveService(editingService);
                  setEditingService(null);
                  setConfirmDeleteServiceId(null);
                }}
                className="flex-1 py-4 bg-brand-900 text-white rounded-2xl font-black uppercase text-xs shadow-xl disabled:opacity-50"
              >
                Guardar en Supabase
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL GASTO */}
      {editingExpense && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-brand-900/90 backdrop-blur-xl p-4">
          <div className="bg-white w-full max-w-lg rounded-[3rem] shadow-2xl p-10 space-y-6 animate-in zoom-in">
            <h3 className="font-serif text-3xl text-brand-900">Registrar Gasto</h3>
            <div className="space-y-4">
              <input
                type="number"
                placeholder="Monto (Gs)"
                className="w-full bg-brand-50 border p-5 rounded-2xl font-mono text-xl"
                value={editingExpense.amount}
                onChange={(e) =>
                  setEditingExpense({
                    ...editingExpense,
                    amount: Number(e.target.value)
                  })
                }
              />
              <input
                type="text"
                placeholder="Descripción"
                className="w-full bg-brand-50 border p-5 rounded-2xl"
                value={editingExpense.description}
                onChange={(e) =>
                  setEditingExpense({
                    ...editingExpense,
                    description: e.target.value
                  })
                }
              />
              <select
                className="w-full bg-brand-50 border p-5 rounded-2xl font-bold text-sm"
                value={editingExpense.category || 'Insumos'}
                onChange={(e) =>
                  setEditingExpense({ ...editingExpense, category: e.target.value })
                }
              >
                <option value="Insumos">Insumos</option>
                <option value="Fijo">Fijo (Alquiler / Servicios)</option>
                <option value="Equipamiento">Equipamiento</option>
                <option value="Marketing">Marketing</option>
                <option value="Otros">Otros</option>
              </select>
              <input
                type="date"
                className="w-full bg-brand-50 border p-5 rounded-2xl"
                value={editingExpense.date}
                onChange={(e) =>
                  setEditingExpense({ ...editingExpense, date: e.target.value })
                }
              />
            </div>
            <div className="flex gap-4">
              <button
                onClick={() => setEditingExpense(null)}
                className="flex-1 py-4 bg-brand-50 rounded-2xl font-black uppercase text-xs"
              >
                Cerrar
              </button>
              <button
                onClick={() => {
                  if (editingExpense.description && editingExpense.amount) {
                    onAddExpense(editingExpense as Expense);
                    setEditingExpense(null);
                  }
                }}
                className="flex-1 py-4 bg-brand-900 text-white rounded-2xl font-black uppercase text-xs shadow-xl"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SQL SETUP */}
      {showSqlModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-brand-900/90 backdrop-blur-xl p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-3xl rounded-[2.5rem] shadow-2xl p-6 md:p-8 space-y-5 my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-2xl text-brand-900">
                  Script SQL para Supabase
                </h3>
                <p className="text-xs text-brand-400">
                  Ejecútalo una vez en el SQL Editor de tu proyecto{' '}
                  <span className="font-mono font-bold">{dbStatus.projectRef}</span>.
                </p>
              </div>
              <button
                onClick={() => setShowSqlModal(false)}
                className="p-2 text-brand-400 hover:text-brand-900"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <pre className="bg-brand-900 text-brand-100 p-5 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-[380px] leading-relaxed">
              {SUPABASE_SETUP_SQL}
            </pre>

            <div className="flex flex-wrap gap-3 justify-end">
              <a
                href={`https://supabase.com/dashboard/project/${dbStatus.projectRef}/sql/new`}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-3.5 bg-brand-50 border border-brand-200 text-brand-900 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-brand-100"
              >
                Abrir Supabase SQL Editor <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                onClick={handleCopySql}
                className="px-6 py-3.5 bg-gold-500 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-gold-600 shadow-lg"
              >
                {copiedSql ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedSql ? 'Copiado al Portapapeles' : 'Copiar SQL'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITAR / CREAR FICHA CLIENTA */}
      {editingClient && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-brand-900/90 backdrop-blur-xl p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-xl rounded-[2.5rem] shadow-2xl p-6 md:p-8 space-y-5 my-auto animate-in zoom-in duration-200">
            <div className="flex items-center justify-between border-b border-brand-100 pb-4">
              <h3 className="font-serif text-2xl text-brand-900">
                {editingClient.id ? 'Editar Ficha de Clienta' : 'Nueva Ficha de Clienta'}
              </h3>
              <button
                onClick={() => setEditingClient(null)}
                className="p-2 text-brand-400 hover:text-brand-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Nombre Completo *
                </label>
                <input
                  type="text"
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl font-bold text-sm"
                  value={editingClient.fullName || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, fullName: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  WhatsApp *
                </label>
                <input
                  type="tel"
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl font-bold text-sm"
                  value={editingClient.phone || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, phone: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Email
                </label>
                <input
                  type="email"
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm"
                  value={editingClient.email || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, email: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Cumpleaños
                </label>
                <input
                  type="date"
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm"
                  value={editingClient.birthDate || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, birthDate: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Forma de Uña
                </label>
                <select
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm font-semibold"
                  value={editingClient.nailShape || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, nailShape: e.target.value })
                  }
                >
                  <option value="">Seleccionar...</option>
                  {NAIL_SHAPES.map((shape) => (
                    <option key={shape} value={shape}>
                      {shape}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Pago Habitual
                </label>
                <select
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm font-semibold"
                  value={editingClient.preferredPayment || PaymentMethod.TRANSFER}
                  onChange={(e) =>
                    setEditingClient({
                      ...editingClient,
                      preferredPayment: e.target.value as PaymentMethod
                    })
                  }
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Servicio Preferido
                </label>
                <select
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm font-semibold"
                  value={editingClient.preferredService || ''}
                  onChange={(e) =>
                    setEditingClient({
                      ...editingClient,
                      preferredService: e.target.value
                    })
                  }
                >
                  <option value="">Seleccionar...</option>
                  {sortedServices.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-[10px] font-black uppercase text-brand-400">
                  Alergias, Sensibilidad o Notas de Diseño
                </label>
                <textarea
                  rows={3}
                  className="w-full bg-brand-50 border border-brand-200 p-3 rounded-xl text-sm resize-none"
                  value={editingClient.allergiesNotes || ''}
                  onChange={(e) =>
                    setEditingClient({ ...editingClient, allergiesNotes: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setEditingClient(null)}
                className="flex-1 py-3.5 bg-brand-50 rounded-2xl font-black uppercase text-xs"
              >
                Cerrar
              </button>
              <button
                disabled={
                  !editingClient.fullName?.trim() || !editingClient.phone?.trim()
                }
                onClick={async () => {
                  if (!onSaveClient || !editingClient.fullName || !editingClient.phone)
                    return;
                  const record: ClientProfile = {
                    id: editingClient.id || normalizePhoneId(editingClient.phone),
                    authUserId: editingClient.authUserId,
                    fullName: editingClient.fullName.trim(),
                    phone: editingClient.phone.trim(),
                    email: editingClient.email?.trim() || undefined,
                    birthDate: editingClient.birthDate || undefined,
                    preferredService: editingClient.preferredService || undefined,
                    preferredPayment:
                      editingClient.preferredPayment || PaymentMethod.TRANSFER,
                    nailShape: editingClient.nailShape || undefined,
                    allergiesNotes: editingClient.allergiesNotes?.trim() || undefined,
                    totalVisits: editingClient.totalVisits || 0,
                    totalSpent: editingClient.totalSpent || 0,
                    lastVisit: editingClient.lastVisit,
                    createdAt: editingClient.createdAt || Date.now(),
                    updatedAt: Date.now()
                  };
                  await onSaveClient(record);
                  setEditingClient(null);
                }}
                className="flex-1 py-3.5 bg-brand-900 text-white rounded-2xl font-black uppercase text-xs shadow-xl disabled:opacity-50"
              >
                Guardar Ficha
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW COMPROBANTE */}
      {proofPreviewUrl && (
        <div
          className="fixed inset-0 z-[150] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setProofPreviewUrl(null)}
        >
          <div
            className="relative max-w-xl w-full bg-white p-3 rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={proofPreviewUrl}
              referrerPolicy="no-referrer"
              alt="Comprobante de Pago"
              className="w-full max-h-[75vh] object-contain rounded-2xl"
            />
            <button
              onClick={() => setProofPreviewUrl(null)}
              className="absolute -top-4 -right-4 p-2.5 bg-brand-900 text-white rounded-full shadow-xl"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPanel;
