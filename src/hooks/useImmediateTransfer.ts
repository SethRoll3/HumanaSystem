import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { appointmentService } from '../services/appointmentService';
import { Appointment, UserProfile } from '../types';

interface UseImmediateTransferProps {
  currentUser: UserProfile;
  /** Callback cuando se marca la transferencia (para actualizar el estado local) */
  onTransferred?: (appointmentId: string, deadline: number, specialty: string) => void;
}

/**
 * Hook reutilizable para solicitar transferencia inmediata hacia recepción.
 * Usado tanto por el botón flotante del wizard como por AppointmentDetailsModal,
 * garantizando la exclusión mutua mediante el flag `immediateTransfer` en la cita.
 */
export function useImmediateTransfer({ currentUser, onTransferred }: UseImmediateTransferProps) {
  const [loading, setLoading] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [pendingTransfer, setPendingTransfer] = useState<{ appointment: Appointment; onConfirm: () => void } | null>(null);

  /** S1-S3: Pide la especialidad destino antes de avisar a recepción. */
  const triggerTransfer = useCallback(async (appointment: Appointment, onConfirm: () => void) => {
    if (appointment.immediateTransfer) {
      toast.info('Esta cita ya fue transferida.');
      return;
    }
    setPendingTransfer({ appointment, onConfirm });
    setShowTransferModal(true);
  }, []);

  const confirmTransfer = useCallback(async (specialty: string) => {
    if (!pendingTransfer) return;
    setLoading(true);
    try {
      const { deadline } = await appointmentService.markImmediateTransfer(
        pendingTransfer.appointment.id!,
        specialty,
      );
      toast.success('Recepción fue notificada. La consulta actual permanece abierta.');
      onTransferred?.(pendingTransfer.appointment.id!, deadline, specialty);
      pendingTransfer.onConfirm();
      setShowTransferModal(false);
      setPendingTransfer(null);
    } catch (e: any) {
      console.error('Error marking immediate transfer:', e);
      toast.error(e.message || 'Error al transferir la cita');
    } finally {
      setLoading(false);
    }
  }, [currentUser, onTransferred, pendingTransfer]);

  return {
    loading,
    triggerTransfer,
    showTransferModal,
    pendingTransferAppointment: pendingTransfer?.appointment || null,
    confirmTransfer,
    closeTransferModal: () => { if (!loading) { setShowTransferModal(false); setPendingTransfer(null); } },
  };
}
