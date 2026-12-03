import React, { useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, Monitor, X } from 'lucide-react';
import { usePWAInstall } from '../src/hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-2 rounded-xl bg-brand-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-black transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        title="Instalar en PC, Android o iPhone"
      >
        <Download className="w-3.5 h-3.5 text-gold-400" />
        <span>Instalar App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 md:p-8 shadow-2xl border border-brand-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-gold-600 uppercase tracking-wider">
                  Acceso Directo Sin Login
                </p>
                <h3 className="font-serif text-2xl text-brand-900 mt-1">
                  Instalar Nails by Diva
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-full text-brand-400 hover:bg-brand-50 hover:text-brand-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-4 text-sm text-brand-800 bg-brand-50 p-5 rounded-2xl border border-brand-200">
                <p className="font-semibold text-brand-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-gold-600" /> En iPhone / iPad (Safari):
                </p>
                <ol className="space-y-3 text-xs leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-brand-900">1.</span>
                    <span>
                      Toca el botón <Share className="inline w-4 h-4 text-brand-900 mx-0.5" />{' '}
                      <strong>Compartir</strong> en la barra inferior de Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-brand-900">2.</span>
                    <span>
                      Desliza hacia abajo y selecciona{' '}
                      <PlusSquare className="inline w-4 h-4 text-brand-900 mx-0.5" />{' '}
                      <strong>Agregar a pantalla de inicio</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-brand-900">3.</span>
                    <span>Toca <strong>Agregar</strong> y ábrela como app nativa.</span>
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-4 text-sm text-brand-800 bg-brand-50 p-5 rounded-2xl border border-brand-200">
                <div className="space-y-2">
                  <p className="font-semibold text-brand-900 flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-gold-600" /> En Android (Chrome):
                  </p>
                  <p className="text-xs leading-relaxed">
                    Abre el menú <strong>⋮</strong> en la esquina superior derecha y toca{' '}
                    <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                  </p>
                </div>
                <div className="border-t border-brand-200 pt-3 space-y-2">
                  <p className="font-semibold text-brand-900 flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-gold-600" /> En PC (Chrome / Edge):
                  </p>
                  <p className="text-xs leading-relaxed">
                    Haz clic en el ícono de <strong>Instalar</strong> en el extremo derecho de la
                    barra de direcciones, o en el menú del navegador selecciona{' '}
                    <strong>Guardar y compartir → Instalar página como app</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-3.5 rounded-2xl bg-brand-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-black transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallButton;
