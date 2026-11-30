import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Lock, AlertTriangle, CheckCircle2, ShieldCheck, Calendar } from 'lucide-react';

export const CloseMonthModal = ({
  isOpen,
  onClose,
  sport = 'tenis',
  monthYear,
  formattedMonth,
  coachesBreakdown = [],
  isAlreadyClosed = false,
  hasPendingChanges = false,
  onConfirmClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const sportLabel = sport === 'padel' ? 'Pádel' : 'Tenis';
  const sportEmoji = sport === 'padel' ? '🏸' : '🎾';

  const handleConfirm = async () => {
    try {
      setLoading(true);
      setError('');
      await onConfirmClose();
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        onClose();
      }, 1200);
    } catch (err) {
      setError(err.message || 'Error al guardar el cierre mensual.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        !isAlreadyClosed
          ? `Cerrar Mes de ${sportLabel} y Guardar Histórico`
          : hasPendingChanges
          ? `Actualizar Cierre de ${sportLabel}`
          : `Mes de ${sportLabel} Ya Cerrado`
      }
      subtitle={
        !isAlreadyClosed
          ? `Confirmar el cierre oficial de ${sportLabel} para ${formattedMonth} (${monthYear})`
          : hasPendingChanges
          ? `Se detectaron cambios en ${sportLabel} para ${formattedMonth}. Pulsa para actualizar el histórico guardado.`
          : `El histórico de ${sportLabel} para ${formattedMonth} está al día con los datos actuales.`
      }
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {success ? (
          <div className="py-6 text-center space-y-2">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-slate-800">
              ¡Cierre de {sportLabel} Guardado con Éxito!
            </h3>
            <p className="text-xs text-slate-500">
              El cierre de {sportLabel} para {formattedMonth} ha quedado registrado con éxito en el histórico sin afectar a otros deportes.
            </p>
          </div>
        ) : (
          <>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Deporte:</span>
                <span className="font-bold text-slate-800 flex items-center gap-1">
                  <span>{sportEmoji}</span>
                  <span>Escuela de {sportLabel}</span>
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Mes:
                </span>
                <span className="font-bold text-slate-800 capitalize">{formattedMonth}</span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200/60 pt-2">
                <span className="text-slate-500 font-medium">Estado del cierre:</span>
                <span className={`font-bold px-2 py-0.5 rounded-md ${
                  isAlreadyClosed
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}>
                  {isAlreadyClosed ? 'Cierre Guardado' : 'Pendiente de Cierre'}
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 space-y-1.5 bg-amber-50/80 border border-amber-200/80 p-3 rounded-xl">
              <div className="flex items-start gap-1.5 text-amber-900 font-bold">
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>¿Qué ocurre al cerrar el mes?</span>
              </div>
              <p className="m-0 text-amber-800 leading-relaxed">
                Se guardará una instantánea del estado de <strong>{sportLabel}</strong> en {formattedMonth} en el histórico oficial. Los cierres de Tenis y Pádel son completamente independientes y no se verán afectados entre sí.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="secondary" onClick={onClose} disabled={loading} size="sm">
                Cancelar
              </Button>
              <Button
                variant="primary"
                onClick={handleConfirm}
                loading={loading}
                icon={Lock}
                size="sm"
                className="bg-slate-900 hover:bg-slate-800 text-white"
              >
                {!isAlreadyClosed
                  ? `Confirmar y Cerrar ${sportLabel}`
                  : hasPendingChanges
                  ? `Actualizar Cierre de ${sportLabel}`
                  : 'Volver a Guardar'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
