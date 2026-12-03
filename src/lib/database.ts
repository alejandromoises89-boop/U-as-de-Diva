import { supabase, SUPABASE_PROJECT_REF } from './supabase';
import {
  Appointment,
  AppointmentStatus,
  AppSettings,
  CatalogItem,
  ClientProfile,
  DatabaseStatus,
  Expense,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  Review
} from '../../types';
import {
  BANKING_DETAILS,
  BUSINESS_PHONE,
  CATALOG as DEFAULT_CATALOG,
  CATALOG_KEY,
  CLIENTS_KEY,
  EXPENSES_KEY,
  PAYMENTS_KEY,
  REVIEWS_KEY,
  SETTINGS_KEY,
  STORAGE_KEY
} from '../../constants';
import { compressImage } from '../../utils';

const TABLES_TO_CHECK = [
  'services',
  'clients',
  'appointments',
  'payments',
  'expenses',
  'reviews',
  'app_settings'
] as const;

const isMissingTableError = (error: any): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
};

const isMissingColumnError = (error: any): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && msg.includes('does not exist')) ||
    msg.includes('could not find the')
  );
};

const readLocal = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const writeLocal = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
};

const mapRowToAppointment = (row: any): Appointment => ({
  id: row.id,
  user_id: row.user_id || undefined,
  clientId: row.client_id || undefined,
  service_id: row.service_id || undefined,
  clientName: row.client_name || row.clientName || 'Cliente',
  clientEmail: row.client_email || undefined,
  date: row.date,
  time: row.time,
  service: row.service,
  paymentMethod: (row.payment_method as PaymentMethod) || PaymentMethod.TRANSFER,
  paymentStatus: (row.payment_status as PaymentStatus) || PaymentStatus.PENDING,
  paymentReference: row.payment_reference || undefined,
  payerName: row.payer_name || undefined,
  phone: row.phone || '',
  status: (row.status as AppointmentStatus) || AppointmentStatus.PENDING,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  amount: Number(row.amount || 0),
  amountPaid: Number(row.amount_paid || 0),
  paymentProof: row.payment_proof || undefined,
  nailShape: row.nail_shape || undefined,
  notes: row.notes || undefined
});

const mapAppointmentToRow = (apt: Appointment) => ({
  id: apt.id,
  user_id: apt.user_id || null,
  client_id: apt.clientId || null,
  service_id: apt.service_id || null,
  client_name: apt.clientName,
  client_email: apt.clientEmail || null,
  phone: apt.phone,
  date: apt.date,
  time: apt.time,
  service: apt.service,
  status: apt.status,
  amount: apt.amount || 0,
  amount_paid: apt.amountPaid || 0,
  payment_method: apt.paymentMethod,
  payment_status: apt.paymentStatus || PaymentStatus.PENDING,
  payment_reference: apt.paymentReference || null,
  payer_name: apt.payerName || null,
  payment_proof: apt.paymentProof || null,
  nail_shape: apt.nailShape || null,
  notes: apt.notes || null
});

export const normalizePhoneId = (phone: string): string => {
  const digits = (phone || '').replace(/\D/g, '');
  return digits ? `CLI-${digits}` : `CLI-${Date.now()}`;
};

const mapRowToClient = (row: any): ClientProfile => ({
  id: row.id,
  authUserId: row.auth_user_id || undefined,
  fullName: row.full_name || 'Cliente',
  phone: row.phone || '',
  email: row.email || undefined,
  birthDate: row.birth_date || undefined,
  preferredService: row.preferred_service || undefined,
  preferredPayment: (row.preferred_payment as PaymentMethod) || undefined,
  nailShape: row.nail_shape || undefined,
  allergiesNotes: row.allergies_notes || undefined,
  totalVisits: Number(row.total_visits || 0),
  totalSpent: Number(row.total_spent || 0),
  lastVisit: row.last_visit || undefined,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : Date.now()
});

const mapClientToRow = (c: ClientProfile) => ({
  id: c.id,
  auth_user_id: c.authUserId || null,
  full_name: c.fullName,
  phone: c.phone,
  email: c.email || null,
  birth_date: c.birthDate || null,
  preferred_service: c.preferredService || null,
  preferred_payment: c.preferredPayment || null,
  nail_shape: c.nailShape || null,
  allergies_notes: c.allergiesNotes || null,
  total_visits: c.totalVisits || 0,
  total_spent: c.totalSpent || 0,
  last_visit: c.lastVisit || null,
  updated_at: new Date().toISOString()
});

const mapRowToPayment = (row: any): PaymentRecord => ({
  id: row.id,
  appointmentId: row.appointment_id,
  clientId: row.client_id || undefined,
  clientName: row.client_name,
  clientPhone: row.client_phone,
  clientEmail: row.client_email || undefined,
  serviceId: row.service_id || undefined,
  serviceTitle: row.service_title,
  paymentMethod: (row.payment_method as PaymentMethod) || PaymentMethod.TRANSFER,
  paymentStatus: (row.payment_status as PaymentStatus) || PaymentStatus.PENDING,
  totalAmount: Number(row.total_amount || 0),
  paidAmount: Number(row.paid_amount || 0),
  currency: row.currency || 'PYG',
  payerName: row.payer_name || undefined,
  referenceNumber: row.reference_number || undefined,
  bankName: row.bank_name || undefined,
  proofUrl: row.proof_url || undefined,
  notes: row.notes || undefined,
  paidAt: row.paid_at || undefined,
  createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now()
});

const mapPaymentToRow = (pay: PaymentRecord) => ({
  id: pay.id,
  appointment_id: pay.appointmentId,
  client_id: pay.clientId || null,
  client_name: pay.clientName,
  client_phone: pay.clientPhone,
  client_email: pay.clientEmail || null,
  service_id: pay.serviceId || null,
  service_title: pay.serviceTitle,
  payment_method: pay.paymentMethod,
  payment_status: pay.paymentStatus,
  total_amount: pay.totalAmount,
  paid_amount: pay.paidAmount,
  currency: pay.currency || 'PYG',
  payer_name: pay.payerName || null,
  reference_number: pay.referenceNumber || null,
  bank_name: pay.bankName || null,
  proof_url: pay.proofUrl || null,
  notes: pay.notes || null,
  paid_at: pay.paidAt || null
});

const mapRowToService = (row: any): CatalogItem => {
  const fallback = DEFAULT_CATALOG[row.id];
  const rawImage = row.image || '';
  const isStaleLocalAsset =
    rawImage.includes('images.unsplash.com') || rawImage.startsWith('/src/assets/');
  const resolvedImage =
    rawImage && !isStaleLocalAsset ? rawImage : fallback?.image || rawImage;

  return {
    id: row.id,
    title: row.title,
    price: Number(row.price || 0),
    description: row.description || fallback?.description || '',
    image: resolvedImage,
    durationMinutes: row.duration_minutes
      ? Number(row.duration_minutes)
      : fallback?.durationMinutes || 90,
    active: row.active !== undefined ? Boolean(row.active) : true,
    sortOrder:
      row.sort_order !== undefined ? Number(row.sort_order) : fallback?.sortOrder || 99
  };
};

const mapServiceToRow = (item: CatalogItem) => ({
  id: item.id,
  title: item.title,
  price: Number(item.price || 0),
  description: item.description || '',
  image: item.image || '',
  duration_minutes: item.durationMinutes || 90,
  active: item.active !== false,
  sort_order: item.sortOrder ?? 99,
  updated_at: new Date().toISOString()
});

export const checkDatabaseHealth = async (): Promise<DatabaseStatus> => {
  const missingTables: string[] = [];
  const missingUpdates: string[] = [];
  let connected = true;
  let lastError: string | undefined;

  const tableChecks = await Promise.all(
    TABLES_TO_CHECK.map(async (table) => {
      try {
        const { error } = await supabase.from(table).select('id').limit(1);
        return { table, error };
      } catch (err: any) {
        return { table, error: { message: err?.message || 'Error de conexión' } };
      }
    })
  );

  for (const { table, error } of tableChecks) {
    if (error) {
      if (isMissingTableError(error)) {
        missingTables.push(table);
      } else {
        connected = false;
        lastError = error.message;
      }
    }
  }

  if (connected && missingTables.length === 0) {
    const [aptColsRes, payColsRes] = await Promise.all([
      supabase.from('appointments').select('id, client_id, nail_shape').limit(1),
      supabase.from('payments').select('id, client_id').limit(1)
    ]);

    if (aptColsRes.error && isMissingColumnError(aptColsRes.error)) {
      missingUpdates.push('citas (client_id, nail_shape e índice único)');
    }
    if (payColsRes.error && isMissingColumnError(payColsRes.error)) {
      missingUpdates.push('pagos (client_id)');
    }
  }

  return {
    connected,
    schemaReady: connected && missingTables.length === 0,
    checking: false,
    missingTables,
    missingUpdates,
    projectRef: SUPABASE_PROJECT_REF,
    lastChecked: Date.now(),
    error: lastError
  };
};

export const seedDefaultServicesInDb = async (): Promise<Record<string, CatalogItem>> => {
  const rows = Object.values(DEFAULT_CATALOG).map(mapServiceToRow);
  await supabase.from('services').upsert(rows, { onConflict: 'id' });
  writeLocal(CATALOG_KEY, DEFAULT_CATALOG);
  return { ...DEFAULT_CATALOG };
};

export const loadAllFromDatabase = async (): Promise<{
  status: DatabaseStatus;
  catalog: Record<string, CatalogItem>;
  clients: ClientProfile[];
  appointments: Appointment[];
  payments: PaymentRecord[];
  expenses: Expense[];
  reviews: Review[];
  settings: AppSettings;
}> => {
  const status = await checkDatabaseHealth();

  const defaultSettings: AppSettings = {
    slotInterval: 90,
    businessPhone: BUSINESS_PHONE,
    bankFamiliarAccount: BANKING_DETAILS.FAMILIAR.account,
    bankUenoAlias: BANKING_DETAILS.UENO.alias
  };

  if (!status.schemaReady) {
    return {
      status,
      catalog: readLocal<Record<string, CatalogItem>>(CATALOG_KEY, DEFAULT_CATALOG),
      clients: readLocal<ClientProfile[]>(CLIENTS_KEY, []),
      appointments: readLocal<Appointment[]>(STORAGE_KEY, []),
      payments: readLocal<PaymentRecord[]>(PAYMENTS_KEY, []),
      expenses: readLocal<Expense[]>(EXPENSES_KEY, []),
      reviews: readLocal<Review[]>(REVIEWS_KEY, []),
      settings: readLocal<AppSettings>(SETTINGS_KEY, defaultSettings)
    };
  }

  const [servicesRes, clientsRes, aptsRes, paysRes, expsRes, revsRes, settingsRes] = await Promise.all([
    supabase.from('services').select('*').order('sort_order', { ascending: true }),
    supabase.from('clients').select('*').order('updated_at', { ascending: false }),
    supabase.from('appointments').select('*').order('created_at', { ascending: false }),
    supabase.from('payments').select('*').order('created_at', { ascending: false }),
    supabase.from('expenses').select('*').order('date', { ascending: false }),
    supabase.from('reviews').select('*').order('date', { ascending: false }),
    supabase.from('app_settings').select('*').eq('id', 'default').maybeSingle()
  ]);

  let catalog: Record<string, CatalogItem> = {};
  if (servicesRes.data && servicesRes.data.length > 0) {
    servicesRes.data.forEach((row: any) => {
      const mapped = mapRowToService(row);
      catalog[mapped.id] = mapped;
    });
  } else {
    catalog = await seedDefaultServicesInDb();
  }

  const clients = (clientsRes.data || []).map(mapRowToClient);
  const appointments = (aptsRes.data || []).map(mapRowToAppointment);
  const payments = (paysRes.data || []).map(mapRowToPayment);
  const expenses: Expense[] = (expsRes.data || []).map((e: any) => ({
    id: e.id,
    description: e.description,
    amount: Number(e.amount || 0),
    date: e.date,
    category: e.category || 'Insumos',
    provider: e.provider || undefined,
    notes: e.notes || undefined
  }));
  const reviews: Review[] = (revsRes.data || []).map((r: any) => ({
    id: r.id,
    clientName: r.client_name || 'Cliente',
    rating: Number(r.rating || 5),
    comment: r.comment,
    date: r.date
  }));

  const sRow = settingsRes.data;
  const settings: AppSettings = sRow
    ? {
        slotInterval: (sRow.slot_interval === 60 ? 60 : 90) as 60 | 90,
        businessPhone: sRow.business_phone || BUSINESS_PHONE,
        bankFamiliarAccount: sRow.bank_familiar_account || BANKING_DETAILS.FAMILIAR.account,
        bankUenoAlias: sRow.bank_ueno_alias || BANKING_DETAILS.UENO.alias,
        paymentQr: sRow.payment_qr || undefined,
        paymentQrSecondary: sRow.payment_qr_secondary || undefined
      }
    : defaultSettings;

  writeLocal(CATALOG_KEY, catalog);
  writeLocal(CLIENTS_KEY, clients);
  writeLocal(STORAGE_KEY, appointments);
  writeLocal(PAYMENTS_KEY, payments);
  writeLocal(EXPENSES_KEY, expenses);
  writeLocal(REVIEWS_KEY, reviews);
  writeLocal(SETTINGS_KEY, settings);

  return { status, catalog, clients, appointments, payments, expenses, reviews, settings };
};

export const upsertClientInDb = async (client: ClientProfile) => {
  const prev = readLocal<ClientProfile[]>(CLIENTS_KEY, []);
  const exists = prev.some((c) => c.id === client.id);
  const next = exists
    ? prev.map((c) => (c.id === client.id ? { ...c, ...client } : c))
    : [client, ...prev];
  writeLocal(CLIENTS_KEY, next);

  const { error } = await supabase
    .from('clients')
    .upsert(mapClientToRow(client), { onConflict: 'id' });
  return { error };
};

export const createOrderWithPaymentInDb = async (
  appointment: Appointment,
  payment: PaymentRecord
): Promise<{
  savedToSupabase: boolean;
  conflict?: boolean;
  error?: string;
  clientFicha?: ClientProfile;
}> => {
  const prevApts = readLocal<Appointment[]>(STORAGE_KEY, []);

  // 1. Verificar disponibilidad en tiempo real en Supabase (todos los estados excepto CANCELADO bloquean el horario)
  const { data: remoteConflict, error: conflictCheckErr } = await supabase
    .from('appointments')
    .select('id, status')
    .eq('date', appointment.date)
    .eq('time', appointment.time)
    .neq('status', AppointmentStatus.CANCELLED)
    .limit(1);

  if (!conflictCheckErr && remoteConflict && remoteConflict.length > 0) {
    return {
      savedToSupabase: false,
      conflict: true,
      error:
        'Este horario ya fue reservado o confirmado. Por favor selecciona otro horario disponible.'
    };
  }

  // Si aún faltan tablas en Supabase, validar conflicto contra caché local
  if (conflictCheckErr && isMissingTableError(conflictCheckErr)) {
    const localConflict = prevApts.some(
      (a) =>
        a.date === appointment.date &&
        a.time === appointment.time &&
        a.status !== AppointmentStatus.CANCELLED
    );
    if (localConflict) {
      return {
        savedToSupabase: false,
        conflict: true,
        error:
          'Este horario ya está ocupado en la agenda. Por favor selecciona otro horario disponible.'
      };
    }
  }

  // 2. Preparar y asegurar Ficha de Clienta (clave foránea client_id)
  const clientId = normalizePhoneId(appointment.phone);
  const existingLocalClients = readLocal<ClientProfile[]>(CLIENTS_KEY, []);
  const existingLocal = existingLocalClients.find(
    (c) =>
      c.id === clientId ||
      (appointment.user_id && c.authUserId === appointment.user_id)
  );

  const { data: existingRemoteByPhone } = await supabase
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .maybeSingle();

  let existingRemote = existingRemoteByPhone;
  if (!existingRemote && appointment.user_id) {
    const { data: existingRemoteByAuth } = await supabase
      .from('clients')
      .select('*')
      .eq('auth_user_id', appointment.user_id)
      .maybeSingle();
    existingRemote = existingRemoteByAuth;
  }

  const baseClient = existingRemote ? mapRowToClient(existingRemote) : existingLocal;

  const clientFicha: ClientProfile = {
    id: clientId,
    authUserId: appointment.user_id || baseClient?.authUserId,
    fullName: appointment.clientName || baseClient?.fullName || 'Cliente',
    phone: appointment.phone,
    email: appointment.clientEmail || baseClient?.email,
    birthDate: baseClient?.birthDate,
    preferredService:
      appointment.service_id || appointment.service || baseClient?.preferredService,
    preferredPayment: appointment.paymentMethod || baseClient?.preferredPayment,
    nailShape: appointment.nailShape || baseClient?.nailShape,
    allergiesNotes: baseClient?.allergiesNotes,
    totalVisits: (baseClient?.totalVisits || 0) + 1,
    totalSpent: (baseClient?.totalSpent || 0) + (appointment.amount || 0),
    lastVisit: appointment.date,
    createdAt: baseClient?.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  // Upsert client ficha first so appointments.client_id foreign key always succeeds
  await supabase.from('clients').upsert(mapClientToRow(clientFicha), { onConflict: 'id' });

  const linkedAppointment: Appointment = { ...appointment, clientId };
  const linkedPayment: PaymentRecord = { ...payment, clientId };

  // 3. Insertar reserva con protección atómica contra doble reserva (código PostgreSQL 23505)
  const aptRow = mapAppointmentToRow(linkedAppointment);
  let { error: aptErr } = await supabase.from('appointments').insert(aptRow);

  // Compatibilidad automática si el usuario aún no ejecutó el ALTER TABLE para client_id / nail_shape
  if (aptErr && isMissingColumnError(aptErr)) {
    const { client_id: _c, nail_shape: _n, ...legacyAptRow } = aptRow;
    const retryRes = await supabase.from('appointments').insert(legacyAptRow);
    aptErr = retryRes.error;
  }

  if (aptErr) {
    const isDuplicateSlot =
      String(aptErr.code || '') === '23505' ||
      String(aptErr.message || '').toLowerCase().includes('appointments_unique_active_slot');

    if (isDuplicateSlot) {
      return {
        savedToSupabase: false,
        conflict: true,
        error:
          'Este horario acaba de ser reservado por otra clienta. Por favor elige otro horario libre.'
      };
    }

    // Fallback local si aún no se creó la tabla en Supabase
    writeLocal(STORAGE_KEY, [linkedAppointment, ...prevApts]);
    const prevPays = readLocal<PaymentRecord[]>(PAYMENTS_KEY, []);
    writeLocal(PAYMENTS_KEY, [linkedPayment, ...prevPays]);
    await upsertClientInDb(clientFicha);
    return { savedToSupabase: false, error: aptErr.message, clientFicha };
  }

  // Persistir caché local y ficha actualizada tras confirmar el slot en Supabase
  writeLocal(STORAGE_KEY, [linkedAppointment, ...prevApts]);
  const prevPays = readLocal<PaymentRecord[]>(PAYMENTS_KEY, []);
  writeLocal(PAYMENTS_KEY, [linkedPayment, ...prevPays]);
  writeLocal(
    CLIENTS_KEY,
    existingLocalClients.some((c) => c.id === clientFicha.id)
      ? existingLocalClients.map((c) => (c.id === clientFicha.id ? clientFicha : c))
      : [clientFicha, ...existingLocalClients]
  );

  const payRow = mapPaymentToRow(linkedPayment);
  let { error: payErr } = await supabase.from('payments').insert(payRow);
  if (payErr && isMissingColumnError(payErr)) {
    const { client_id: _c, ...legacyPayRow } = payRow;
    const retryPay = await supabase.from('payments').insert(legacyPayRow);
    payErr = retryPay.error;
  }

  if (payErr) {
    return { savedToSupabase: false, error: payErr.message, clientFicha };
  }

  return { savedToSupabase: true, clientFicha };
};

export const subscribeToBookingUpdates = (onChange: () => void): (() => void) => {
  const channel = supabase
    .channel('nails-diva-schedule-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'appointments' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'payments' },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

export const updateAppointmentStatusInDb = async (id: string, status: AppointmentStatus) => {
  const prev = readLocal<Appointment[]>(STORAGE_KEY, []);
  writeLocal(
    STORAGE_KEY,
    prev.map(a => (a.id === id ? { ...a, status } : a))
  );
  const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
  return { error };
};

export const updateAppointmentAmountInDb = async (id: string, amount: number) => {
  const prev = readLocal<Appointment[]>(STORAGE_KEY, []);
  writeLocal(
    STORAGE_KEY,
    prev.map(a => (a.id === id ? { ...a, amount } : a))
  );
  const { error } = await supabase.from('appointments').update({ amount }).eq('id', id);
  await supabase.from('payments').update({ total_amount: amount }).eq('appointment_id', id);
  return { error };
};

export const updateAppointmentNotesInDb = async (id: string, notes: string) => {
  const prev = readLocal<Appointment[]>(STORAGE_KEY, []);
  writeLocal(
    STORAGE_KEY,
    prev.map(a => (a.id === id ? { ...a, notes } : a))
  );
  const { error } = await supabase.from('appointments').update({ notes }).eq('id', id);
  return { error };
};

export const deleteAppointmentInDb = async (id: string) => {
  const prev = readLocal<Appointment[]>(STORAGE_KEY, []);
  writeLocal(
    STORAGE_KEY,
    prev.filter(a => a.id !== id)
  );
  const prevPays = readLocal<PaymentRecord[]>(PAYMENTS_KEY, []);
  writeLocal(
    PAYMENTS_KEY,
    prevPays.filter(p => p.appointmentId !== id)
  );
  await supabase.from('payments').delete().eq('appointment_id', id);
  const { error } = await supabase.from('appointments').delete().eq('id', id);
  return { error };
};

export const uploadImageAsset = async (
  file: File,
  folder: 'services' | 'proofs',
  itemId: string
): Promise<string> => {
  const compressedDataUrl = await compressImage(file);

  try {
    const res = await fetch(compressedDataUrl);
    const blob = await res.blob();
    const filePath = `${folder}/${itemId}-${Date.now()}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from('service-images')
      .upload(filePath, blob, {
        contentType: 'image/jpeg',
        upsert: true
      });

    if (!uploadError) {
      const { data } = supabase.storage.from('service-images').getPublicUrl(filePath);
      if (data?.publicUrl) {
        return data.publicUrl;
      }
    }
  } catch {
    // Fallback cleanly to compressed data URL
  }

  return compressedDataUrl;
};

export const savePaymentProofInDb = async (appointmentId: string, proofUrl: string) => {
  const prevApts = readLocal<Appointment[]>(STORAGE_KEY, []);
  writeLocal(
    STORAGE_KEY,
    prevApts.map(a =>
      a.id === appointmentId
        ? { ...a, paymentProof: proofUrl, paymentStatus: PaymentStatus.IN_REVIEW }
        : a
    )
  );
  const prevPays = readLocal<PaymentRecord[]>(PAYMENTS_KEY, []);
  writeLocal(
    PAYMENTS_KEY,
    prevPays.map(p =>
      p.appointmentId === appointmentId
        ? { ...p, proofUrl, paymentStatus: PaymentStatus.IN_REVIEW }
        : p
    )
  );

  await supabase
    .from('appointments')
    .update({
      payment_proof: proofUrl,
      payment_status: PaymentStatus.IN_REVIEW,
      status: AppointmentStatus.IN_REVIEW
    })
    .eq('id', appointmentId);

  const { error } = await supabase
    .from('payments')
    .update({
      proof_url: proofUrl,
      payment_status: PaymentStatus.IN_REVIEW
    })
    .eq('appointment_id', appointmentId);

  return { error };
};

export const updatePaymentRecordInDb = async (
  paymentId: string,
  appointmentId: string,
  patch: Partial<Pick<PaymentRecord, 'paymentStatus' | 'paidAmount' | 'referenceNumber' | 'notes'>>
) => {
  const paidAt =
    patch.paymentStatus === PaymentStatus.PAID ? new Date().toISOString() : undefined;

  const prevPays = readLocal<PaymentRecord[]>(PAYMENTS_KEY, []);
  writeLocal(
    PAYMENTS_KEY,
    prevPays.map(p =>
      p.id === paymentId ? { ...p, ...patch, ...(paidAt ? { paidAt } : {}) } : p
    )
  );

  const dbPatch: Record<string, any> = {};
  if (patch.paymentStatus !== undefined) dbPatch.payment_status = patch.paymentStatus;
  if (patch.paidAmount !== undefined) dbPatch.paid_amount = patch.paidAmount;
  if (patch.referenceNumber !== undefined) dbPatch.reference_number = patch.referenceNumber;
  if (patch.notes !== undefined) dbPatch.notes = patch.notes;
  if (paidAt) dbPatch.paid_at = paidAt;

  const { error } = await supabase.from('payments').update(dbPatch).eq('id', paymentId);

  if (appointmentId) {
    const aptPatch: Record<string, any> = {};
    if (patch.paymentStatus !== undefined) aptPatch.payment_status = patch.paymentStatus;
    if (patch.paidAmount !== undefined) aptPatch.amount_paid = patch.paidAmount;
    if (patch.paymentStatus === PaymentStatus.PAID) {
      aptPatch.status = AppointmentStatus.CONFIRMED;
    }
    if (Object.keys(aptPatch).length > 0) {
      await supabase.from('appointments').update(aptPatch).eq('id', appointmentId);
    }
  }

  return { error };
};

export const upsertServiceInDb = async (item: CatalogItem) => {
  const current = readLocal<Record<string, CatalogItem>>(CATALOG_KEY, DEFAULT_CATALOG);
  writeLocal(CATALOG_KEY, { ...current, [item.id]: item });
  const { error } = await supabase
    .from('services')
    .upsert(mapServiceToRow(item), { onConflict: 'id' });
  return { error };
};

export const deleteServiceInDb = async (id: string) => {
  const current = readLocal<Record<string, CatalogItem>>(CATALOG_KEY, DEFAULT_CATALOG);
  const next = { ...current };
  delete next[id];
  writeLocal(CATALOG_KEY, next);
  const { error } = await supabase.from('services').delete().eq('id', id);
  return { error };
};

export const addExpenseInDb = async (exp: Expense) => {
  const prev = readLocal<Expense[]>(EXPENSES_KEY, []);
  writeLocal(EXPENSES_KEY, [...prev, exp]);
  const { error } = await supabase.from('expenses').insert({
    id: exp.id,
    description: exp.description,
    amount: exp.amount,
    date: exp.date,
    category: exp.category || 'Insumos',
    provider: exp.provider || null,
    notes: exp.notes || null
  });
  return { error };
};

export const deleteExpenseInDb = async (id: string) => {
  const prev = readLocal<Expense[]>(EXPENSES_KEY, []);
  writeLocal(
    EXPENSES_KEY,
    prev.filter(e => e.id !== id)
  );
  const { error } = await supabase.from('expenses').delete().eq('id', id);
  return { error };
};

export const addReviewInDb = async (rev: Review) => {
  const prev = readLocal<Review[]>(REVIEWS_KEY, []);
  writeLocal(REVIEWS_KEY, [rev, ...prev]);
  const { error } = await supabase.from('reviews').insert({
    id: rev.id,
    client_name: rev.clientName,
    rating: rev.rating,
    comment: rev.comment,
    date: rev.date
  });
  return { error };
};

export const saveSettingsInDb = async (settings: AppSettings) => {
  writeLocal(SETTINGS_KEY, settings);
  const { error } = await supabase.from('app_settings').upsert(
    {
      id: 'default',
      slot_interval: settings.slotInterval,
      business_phone: settings.businessPhone || BUSINESS_PHONE,
      bank_familiar_account: settings.bankFamiliarAccount || BANKING_DETAILS.FAMILIAR.account,
      bank_ueno_alias: settings.bankUenoAlias || BANKING_DETAILS.UENO.alias,
      payment_qr: settings.paymentQr || null,
      payment_qr_secondary: settings.paymentQrSecondary || null,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'id' }
  );
  return { error };
};
