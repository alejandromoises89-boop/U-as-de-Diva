import React, { useState } from 'react';
import { supabase } from '../src/lib/supabase';
import { upsertClientInDb } from '../src/lib/database';
import { LogIn, UserPlus, Mail, Lock, Loader2 } from 'lucide-react';

interface AuthProps {
  onSuccess: () => void;
}

const Auth: React.FC<AuthProps> = ({ onSuccess }) => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (!supabase) {
        throw new Error('El sistema de base de datos no está configurado. Por favor, contacta al administrador.');
      }

      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              role: 'client'
            }
          }
        });
        if (error) throw error;

        if (data.user) {
          await supabase
            .from('profiles')
            .insert({
              id: data.user.id,
              full_name: fullName,
              role: 'client'
            })
            .then(() => undefined, () => undefined);

          await upsertClientInDb({
            id: `CLI-AUTH-${data.user.id.slice(0, 8)}`,
            authUserId: data.user.id,
            fullName: fullName.trim() || 'Cliente Diva',
            phone: '',
            email: email.trim(),
            totalVisits: 0,
            totalSpent: 0,
            createdAt: Date.now(),
            updatedAt: Date.now()
          });
        }
      }
      onSuccess();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto p-8 bg-white rounded-2xl shadow-xl border border-brand-200 animate-in fade-in zoom-in duration-300">
      <div className="text-center mb-8">
        <h2 className="font-serif text-3xl text-brand-900 mb-2">
          {isLogin ? 'Bienvenida Diva' : 'Únete al Club'}
        </h2>
        <p className="text-brand-800 text-sm">
          {isLogin ? 'Ingresa para gestionar tus citas' : 'Regístrate para una experiencia premium'}
        </p>
      </div>

      <form onSubmit={handleAuth} className="space-y-4">
        {!isLogin && (
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase tracking-wider text-brand-800">Nombre Completo</label>
            <div className="relative">
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-brand-200 focus:ring-2 focus:ring-gold-500 focus:border-transparent outline-none transition-all"
                placeholder="Tu nombre"
                required
              />
              <UserPlus className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-brand-300" />
            </div>
          </div>
        )}

        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase tracking-wider text-brand-800">Email</label>
          <div className="relative">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-brand-200 focus:ring-2 focus:ring-gold-500 focus:border-transparent outline-none transition-all"
              placeholder="tu@email.com"
              required
            />
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-brand-300" />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold uppercase tracking-wider text-brand-800">Contraseña</label>
          <div className="relative">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-brand-200 focus:ring-2 focus:ring-gold-500 focus:border-transparent outline-none transition-all"
              placeholder="••••••••"
              required
            />
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-brand-300" />
          </div>
        </div>

        {error && (
          <p className="text-red-500 text-xs mt-2 bg-red-50 p-2 rounded border border-red-100 italic">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-brand-900 text-white py-4 rounded-xl font-semibold shadow-lg hover:bg-black transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : isLogin ? (
            <>
              <LogIn className="w-5 h-5" /> Ingresar
            </>
          ) : (
            <>
              <UserPlus className="w-5 h-5" /> Registrarme
            </>
          )}
        </button>
      </form>

      <div className="mt-6 text-center">
        <button
          onClick={() => setIsLogin(!isLogin)}
          className="text-brand-800 text-sm hover:text-gold-600 transition-colors underline underline-offset-4"
        >
          {isLogin ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Ingresa'}
        </button>
      </div>
    </div>
  );
};

export default Auth;
