
import { Appointment, AppointmentStatus, Expense } from './types';
import { BUSINESS_PHONE } from './constants';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

export const generateId = (): string => {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
};

export const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('es-PY', {
    style: 'currency',
    currency: 'PYG',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount);
};

export const formatDate = (dateString: string): string => {
  if (!dateString) return '';
  const date = new Date(dateString + 'T00:00:00');
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  }).format(date);
};

export const generateTimeSlots = (interval: 60 | 90 = 90): string[] => {
  const slots: string[] = [];
  let currentHour = 8;
  let currentMinute = 0;

  while (currentHour < 21 || (currentHour === 21 && currentMinute === 0)) {
    const time = `${currentHour.toString().padStart(2, '0')}:${currentMinute.toString().padStart(2, '0')}`;
    slots.push(time);
    
    currentMinute += interval;
    if (currentMinute >= 60) {
      currentHour += Math.floor(currentMinute / 60);
      currentMinute %= 60;
    }
  }
  return slots;
};

/**
 * Sincroniza una cita con Google Sheets mediante un Webhook de Apps Script.
 * Se utiliza 'no-cors' para evitar errores de preflight y asegurar el envío a Google Macros.
 */
export const syncToGoogleSheets = async (webhookUrl: string, appointment: Appointment): Promise<boolean> => {
  if (!webhookUrl || !webhookUrl.startsWith('http')) return false;
  
  try {
    const payload = {
      id: appointment.id,
      clientName: appointment.clientName,
      phone: appointment.phone,
      service: appointment.service,
      date: appointment.date,
      time: appointment.time,
      amount: appointment.amount || 0,
      paymentMethod: appointment.paymentMethod,
      status: appointment.status,
      timestamp: new Date().toLocaleString('es-PY')
    };

    // Usar 'text/plain' con 'no-cors' es la forma más efectiva de enviar datos
    // a Google Apps Script sin disparar errores de seguridad del navegador.
    await fetch(webhookUrl, {
      method: 'POST',
      mode: 'no-cors',
      cache: 'no-cache',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    
    return true; 
  } catch (error) {
    console.error('Error syncing to Google Sheets:', error);
    return false;
  }
};

export const sanitizeWhatsAppPhone = (raw: string): string => {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('09') && digits.length >= 9) {
    return `595${digits.slice(1)}`;
  }
  return digits || BUSINESS_PHONE;
};

export const generateWhatsAppLink = (
  apt: Appointment,
  _isReminder: boolean = false,
  overrideStatus?: AppointmentStatus,
  businessPhone?: string
): string => {
  let text = "";
  const status = overrideStatus || apt.status;

  if (status === AppointmentStatus.CONFIRMED) {
    text = `✅ *¡TU PAGO HA SIDO CONFIRMADO!* ✅\n\nHola ${apt.clientName}! Hemos validado tu reserva #${apt.id}.\n\n💅 *Servicio:* ${apt.service}\n📅 *Fecha:* ${formatDate(apt.date)}\n⏰ *Hora:* ${apt.time} hs\n\n📍 *Lugar:* Avenida Colón, Ciudad del Este.\n\n¡Prepárate para brillar! 🌸`;
  } else if (status === AppointmentStatus.COMPLETED) {
    text = `🌸 *¡GRACIAS POR TU VISITA!* 🌸\n\nHola ${apt.clientName}! Tus uñas quedaron increíbles ✨. ¡Vuelve pronto!\n\nNo olvides calificarnos en nuestra web 💖`;
  } else if (status === AppointmentStatus.IN_REVIEW) {
    text = `🧐 *PAGO EN REVISIÓN* 🧐\n\nHola ${apt.clientName}! Estamos verificando el comprobante de tu reserva #${apt.id}. Te avisaremos en cuanto el sistema lo confirme ✨.`;
  } else {
    text = `👋 ¡Hola Diva! Acabo de reservar un turno.\n\n🆔 *Orden:* #${apt.id}\n👤 *Cliente:* ${apt.clientName}\n💅 *Servicio:* ${apt.service}\n📅 *Fecha:* ${apt.date}\n⏰ *Hora:* ${apt.time} hs\n💰 *Pago:* ${apt.paymentMethod}\n\nEspero tu respuesta ✨`;
  }

  const useClientPhone = status === AppointmentStatus.CONFIRMED || status === AppointmentStatus.COMPLETED || status === AppointmentStatus.IN_REVIEW;
  const phone = sanitizeWhatsAppPhone(useClientPhone ? apt.phone : (businessPhone || BUSINESS_PHONE));
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(text)}`;
};

export const compressImage = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const scaleSize = Math.min(1, MAX_WIDTH / img.width);
        canvas.width = Math.round(img.width * scaleSize);
        canvas.height = Math.round(img.height * scaleSize);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.75));
      };
    };
    reader.onerror = reject;
  });
};

export const exportToPDF = (
  incomeData: Appointment[],
  expenseData: Expense[],
  startDate: string,
  endDate: string,
  stats: { income: number; expenses: number; net: number }
) => {
  const doc = new jsPDF();
  doc.setFillColor(44, 36, 27);
  doc.rect(0, 0, 210, 40, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text('NAILS by Diva', 14, 25);
  doc.setFontSize(10);
  doc.text('REPORTE FINANCIERO', 14, 33);
  
  doc.setTextColor(44, 36, 27);
  doc.setFontSize(12);
  doc.text(`Periodo: ${startDate} al ${endDate}`, 14, 50);
  
  doc.setDrawColor(212, 175, 55);
  doc.rect(14, 55, 182, 35);
  doc.text(`INGRESOS: ${formatCurrency(stats.income)}`, 20, 65);
  doc.text(`EGRESOS: ${formatCurrency(stats.expenses)}`, 20, 75);
  doc.text(`NETO: ${formatCurrency(stats.net)}`, 20, 85);
  
  (doc as any).autoTable({
    startY: 100,
    head: [['Fecha', 'Cliente', 'Servicio', 'Monto']],
    body: incomeData.map(a => [a.date, a.clientName, a.service, formatCurrency(a.amount || 0)]),
    headStyles: { fillColor: [44, 36, 27] }
  });
  
  (doc as any).autoTable({
    startY: (doc as any).lastAutoTable.finalY + 15,
    head: [['Fecha', 'Concepto', 'Monto']],
    body: expenseData.map(e => [e.date, e.description, formatCurrency(e.amount)]),
    headStyles: { fillColor: [212, 175, 55] }
  });
  
  doc.save(`Auditoria_NailsDiva_${startDate}.pdf`);
};
