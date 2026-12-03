import React, { useState, useMemo } from 'react';
import {
  User,
  Phone,
  Mail,
  Sparkles,
  Calendar,
  Save,
  LogIn,
  Search,
  CheckCircle,
  CreditCard,
  Clock
} from 'lucide-react';
import {
  Appointment,
  CatalogItem,
  ClientProfile,
  PaymentMethod,
  PaymentRecord
} from '../types';
import { NAIL_SHAPES, PAYMENT_METHODS } from '../constants';
import { formatCurrency } from '../utils';
import { normalizePhoneId } from '../src/lib/database';
import Auth from './Auth';
import { User as SupabaseUser } from '@supabase/supabase-js';

interface ClientPortalProps {
  user: SupabaseUser | null;
  clients: ClientProfile[];
  appointments: Appointment[];
  payments: PaymentRecord[];
  catalog: Record<string, CatalogItem>;
  onSaveClient: (client: ClientProfile) => Promise<void>;
  onGoToBooking: (serviceId?: string) => void;
}

const ClientPortal: React.FC<ClientPortalProps> = ({
  user,
  clients,
  appointments,
  payments,
  catalog,
  onSaveClient,
  onGoToBooking
}) => {
  const [phoneQuery, setPhoneQuery] = useState('');
  const [activeClientId, setActiveClientId] = useState<string | null>(null);
  const [showAuthBox, setShowAuthBox] = useState(false);
  const [saving, setSaving] = useState(false);

  const matchedClient = useMemo(() => {
    if (activeClientId) {
      const byId = clients.find((c) => c.id === activeClientId);
      if (byId) return byId;
    }
    if (user) {
      const byAuth = clients.find(
        (c) =>
          c.authUserId === user.id ||
          (user.email && c.email?.toLowerCase() === user.email.toLowerCase())
      );
      if (byAuth) return byAuth;
    }
    return null;
  }, [clients, activeClientId, user]);

  const [form, setForm] = useState<Partial<ClientProfile>>({});

  React.useEffect(() => {
    if (matchedClient) {
      setForm(matchedClient);
    } else if (user) {
      setForm({
        id: `CLI-AUTH-${user.id.slice(0, 8)}`,
        authUserId: user.id,
        fullName: (user.user_metadata?.full_name as string) || '',
        email: user.email || '',
        phone: '',
        totalVisits: 0,
        totalSpent: 0
      });
    }
  }, [matchedClient, user]);

  const clientAppointments = useMemo(() => {
    const cleanPhone = (form.phone || matchedClient?.phone || '').replace(/\D/g, '');
    return appointments.filter((a) => {
      if (user && a.user_id === user.id) return true;
      if (cleanPhone && a.phone.replace(/\D/g, '') === cleanPhone) return true;
      return false;
    });
  }, [appointments, form.phone, matchedClient, user]);

  const handleLookupPhone = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneQuery.replace(/\D/g, '');
    if (digits.length < 6) return;
    const id = normalizePhoneId(digits);
    const existing = clients.find(
      (c) => c.id === id || c.phone.replace(/\D/g, '') === digits
    );
    if (existing) {
      setActiveClientId(existing.id);
      setForm(existing);
    } else {
      setActiveClientId(id);
      setForm({
        id,
        fullName: '',
        phone: phoneQuery.trim(),
        email: user?.email || '',
        nailShape: 'Almendra',
        preferredPayment: PaymentMethod.TRANSFER,
        totalVisits: 0,
        totalSpent: 0
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName?.trim() || !form.phone?.trim()) return;
    setSaving(true);
    try {
      const id = form.id || normalizePhoneId(form.phone);
      const record: ClientProfile = {
        id,
        authUserId: form.authUserId || user?.id,
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email?.trim() || undefined,
        birthDate: form.birthDate || undefined,
        preferredService: form.preferredService || undefined,
        preferredPayment: form.preferredPayment || PaymentMethod.TRANSFER,
        nailShape: form.nailShape || undefined,
        allergiesNotes: form.allergiesNotes?.trim() || undefined,
        totalVisits: form.totalVisits || clientAppointments.length || 0,
        totalSpent: form.totalSpent || 0,
        lastVisit: form.lastVisit,
        createdAt: form.createdAt || Date.now(),
        updatedAt: Date.now()
      };
      await onSaveClient(record);
      setActiveClientId(record.id);
    } finally {
      setSaving(false);
    }
  };

  const serviceOptions = useMemo(() => Object.values(catalog || {}), [catalog]);
  const hasActiveForm = Boolean(matchedClient || activeClientId || user);

  return (
    <div className="w-full max-w-5xl mx-auto px-2 sm:px-4 pb-20 space-y-8 animate-in fade-in duration-500">
      <div className="text-center space-y-2">
        <p className="text-xs font-semibold tracking-[0.28em] uppercase text-brand-800/75">
          Perfil Personalizado
        </p>
        <h2 className="font-serif text-3xl sm:text-4xl text-brand-900">
          Mi Ficha de Clienta
        </h2>
        <p className="text-sm text-brand-800 max-w-xl mx-auto">
          Consulta tus turnos, historial de pagos y guarda tus preferencias de uñas sin
          necesidad de contraseña, o inicia sesión para sincronizar tu cuenta.
        </p>
      </div>

      {/* Buscador rápido por WhatsApp o Login */}
      <div className="bg-white p-6 md:p-8 rounded-3xl border border-brand-200 shadow-sm space-y-5">
        <form
          onSubmit={handleLookupPhone}
          className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
        >
          <div className="flex-1 space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
              Buscar o Crear Ficha con tu WhatsApp
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-brand-300 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={phoneQuery}
                onChange={(e) => setPhoneQuery(e.target.value)}
                placeholder="Ej: 0981 123 456"
                className="w-full bg-brand-50 border border-brand-200 pl-11 pr-4 py-3.5 rounded-2xl outline-none focus:border-brand-900 font-semibold"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-6 py-3.5 bg-brand-900 text-white rounded-2xl text-xs font-bold uppercase tracking-wider hover:bg-black transition-colors flex items-center justify-center gap-2 min-h-[48px]"
          >
            <Search className="w-4 h-4 text-gold-400" /> Abrir Mi Ficha
          </button>
          {!user && (
            <button
              type="button"
              onClick={() => setShowAuthBox(!showAuthBox)}
              className="px-5 py-3.5 bg-brand-50 border border-brand-200 text-brand-900 rounded-2xl text-xs font-bold uppercase tracking-wider hover:bg-brand-100 transition-colors flex items-center justify-center gap-2 min-h-[48px]"
            >
              <LogIn className="w-4 h-4" /> {showAuthBox ? 'Ocultar Login' : 'Con Cuenta'}
            </button>
          )}
        </form>

        {showAuthBox && !user && (
          <div className="pt-4 border-t border-brand-100">
            <Auth onSuccess={() => setShowAuthBox(false)} />
          </div>
        )}
      </div>

      {hasActiveForm && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Formulario de Ficha Personal */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 bg-white p-6 md:p-8 rounded-3xl border border-brand-200 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between border-b border-brand-100 pb-4">
              <div>
                <h3 className="font-serif text-2xl text-brand-900">Datos de la Ficha</h3>
                <p className="text-xs text-brand-400">
                  Guardado en Supabase · {form.totalVisits || 0} visitas registradas
                </p>
              </div>
              <span className="font-mono text-xs text-brand-400">{form.id}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Nombre Completo *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-brand-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={form.fullName || ''}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full bg-brand-50 border border-brand-200 pl-10 pr-4 py-3 rounded-xl outline-none focus:border-brand-900 font-semibold"
                    placeholder="Tu nombre"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  WhatsApp *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-brand-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full bg-brand-50 border border-brand-200 pl-10 pr-4 py-3 rounded-xl outline-none focus:border-brand-900 font-semibold"
                    placeholder="0981 123 456"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-brand-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-brand-50 border border-brand-200 pl-10 pr-4 py-3 rounded-xl outline-none focus:border-brand-900"
                    placeholder="correo@ejemplo.com"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Fecha de Cumpleaños
                </label>
                <input
                  type="date"
                  value={form.birthDate || ''}
                  onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                  className="w-full bg-brand-50 border border-brand-200 px-4 py-3 rounded-xl outline-none focus:border-brand-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Forma de Uña Favorita
                </label>
                <select
                  value={form.nailShape || ''}
                  onChange={(e) => setForm({ ...form, nailShape: e.target.value })}
                  className="w-full bg-brand-50 border border-brand-200 px-4 py-3 rounded-xl outline-none focus:border-brand-900 font-semibold"
                >
                  <option value="">Seleccionar forma...</option>
                  {NAIL_SHAPES.map((shape) => (
                    <option key={shape} value={shape}>
                      {shape}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Servicio Favorito
                </label>
                <select
                  value={form.preferredService || ''}
                  onChange={(e) =>
                    setForm({ ...form, preferredService: e.target.value })
                  }
                  className="w-full bg-brand-50 border border-brand-200 px-4 py-3 rounded-xl outline-none focus:border-brand-900 font-semibold"
                >
                  <option value="">Seleccionar servicio...</option>
                  {serviceOptions.map((srv) => (
                    <option key={srv.id} value={srv.id}>
                      {srv.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Forma de Pago Habitual
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setForm({ ...form, preferredPayment: pm })}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-colors min-h-[42px] ${
                        form.preferredPayment === pm
                          ? 'bg-brand-900 text-white border-brand-900'
                          : 'bg-brand-50 text-brand-800 border-brand-200'
                      }`}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-brand-400">
                  Alergias, Sensibilidad o Tonos Preferidos
                </label>
                <textarea
                  rows={3}
                  value={form.allergiesNotes || ''}
                  onChange={(e) => setForm({ ...form, allergiesNotes: e.target.value })}
                  placeholder="Ej: Cutícula sensible, tonos milky y francesita fina..."
                  className="w-full bg-brand-50 border border-brand-200 p-3.5 rounded-xl outline-none focus:border-brand-900 text-sm resize-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-4 bg-brand-900 text-white rounded-2xl text-xs font-bold uppercase tracking-wider hover:bg-black transition-colors flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-50"
              >
                <Save className="w-4 h-4 text-gold-400" />
                {saving ? 'Guardando...' : 'Guardar Mi Ficha'}
              </button>
              <button
                type="button"
                onClick={() => onGoToBooking(form.preferredService)}
                className="px-6 py-4 bg-gold-500 text-white rounded-2xl text-xs font-bold uppercase tracking-wider hover:bg-gold-600 transition-colors min-h-[48px]"
              >
                Reservar Turno
              </button>
            </div>
          </form>

          {/* Historial de Turnos y Pagos de la Clienta */}
          <div className="lg:col-span-5 bg-white p-6 md:p-8 rounded-3xl border border-brand-200 shadow-sm space-y-5">
            <h3 className="font-serif text-2xl text-brand-900 border-b border-brand-100 pb-4">
              Historial de Pedidos
            </h3>

            {clientAppointments.length === 0 ? (
              <div className="py-12 text-center space-y-3 text-brand-400">
                <Sparkles className="w-8 h-8 mx-auto text-gold-500" />
                <p className="text-sm">Aún no tienes turnos registrados con este número.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {clientAppointments.map((apt) => {
                  const pay = payments.find((p) => p.appointmentId === apt.id);
                  return (
                    <div
                      key={apt.id}
                      className="p-4 rounded-2xl bg-brand-50 border border-brand-200 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-lg text-brand-900">
                          {apt.service}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-sm text-brand-900">
                          {formatCurrency(apt.amount || 0)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-brand-800">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-gold-600" /> {apt.date}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-gold-600" /> {apt.time} hs
                        </span>
                        <span className="flex items-center gap-1">
                          <CreditCard className="w-3.5 h-3.5 text-gold-600" />{' '}
                          {apt.paymentMethod}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-brand-200/70 text-xs">
                        <span className="font-semibold text-brand-800 flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5 text-green-600" />
                          Turno: {apt.status}
                        </span>
                        <span className="font-semibold text-brand-800">
                          Pago: {pay?.paymentStatus || apt.paymentStatus || 'PENDIENTE'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ClientPortal;
