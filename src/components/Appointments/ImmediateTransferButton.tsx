import * as React from 'react';
import { AlertTriangle, Loader2, CheckCircle, UserX } from 'lucide-react';

interface ImmediateTransferButtonProps {
  /** Si la cita ya fue transferida, el botón se muestra desactivado */
  transferred: boolean;
  /** Callback al hacer clic (dispara el flujo de transferencia) */
  onTransfer: () => void;
  /** Estado de carga mientras se procesa */
  loading?: boolean;
  /** Tamaño del botón */
  size?: 'sm' | 'md';
  /** Solo mostrar el icono (para el botón flotante) */
  iconOnly?: boolean;
}

/**
 * Botón reutilizable de "Transferencia Inmediata".
 * Se desactiva automáticamente cuando `transferred` es true (S1: exclusión mutua),
 * independientemente de desde dónde se haya disparado.
 */
export const ImmediateTransferButton: React.FC<ImmediateTransferButtonProps> = ({
  transferred,
  onTransfer,
  loading = false,
  size = 'md',
  iconOnly = false,
}) => {
  const sizeClasses = size === 'sm'
    ? 'px-3 py-1.5 text-xs gap-1.5'
    : 'px-5 py-3 text-sm gap-2';

  if (transferred) {
    return (
      <button
        type="button"
        disabled
        className={`flex items-center ${sizeClasses} rounded-xl font-bold bg-red-50 text-red-700 border-2 border-red-200 cursor-not-allowed`}
      >
        <CheckCircle className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
        {iconOnly ? null : 'Transferencia solicitada'}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onTransfer}
      disabled={loading}
      className={`flex items-center ${sizeClasses} rounded-xl font-bold bg-red-600 text-white hover:bg-red-700 transition-all hover:scale-105 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      {loading ? (
        <Loader2 className={`${size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5'} animate-spin`} />
      ) : iconOnly ? (
        <UserX className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
      ) : (
        <AlertTriangle className={size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5'} />
      )}
      {iconOnly ? null : 'Transferencia Inmediata'}
    </button>
  );
};
