import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { format } from 'date-fns';
import { supabase } from '../config/supabaseClient';
import { useAuth } from './AuthContext';
import { verifyProfitabilityPin } from '../utils/profitabilitySecurity';

const SchoolContext = createContext(null);

export const SchoolProvider = ({ children }) => {
  const { adminId } = useAuth();

  // Active Sport: 'tenis' | 'padel' (null can trigger initial selection view)
  const [sport, setSport] = useState('tenis');

  // Active Coach ID in tabs (or 'all' for overview)
  const [activeCoachId, setActiveCoachId] = useState(null);

  // Selected Month for billing and temporary leaves (format: 'YYYY-MM', e.g. '2026-10')
  const [selectedMonth, setSelectedMonth] = useState(() => format(new Date(), 'yyyy-MM'));

  // Main view tab: 'cuadrante' | 'facturacion'
  const [activeView, setActiveView] = useState('cuadrante');

  // Saturday visible in grid (ahora siempre visible por defecto)
  const [showSaturday, setShowSaturday] = useState(true);

  // Visibilidad del directorio de alumnos (abrir / cerrar para ver sábados)
  const [isStudentsSidebarOpen, setIsStudentsSidebarOpen] = useState(true);

  // Modo Reorganizar Clases (Arrastrar y soltar clases de un día u hora a otra)
  const [isReorganizing, setIsReorganizing] = useState(false);

  // Profitability overlay in schedule cards & financial views
  const [showProfitability, setShowProfitability] = useState(false);
  const [isProfitabilityModalOpen, setIsProfitabilityModalOpen] = useState(false);
  const [profitabilityCallback, setProfitabilityCallback] = useState(null);

  const openProfitabilityModal = useCallback((callback = null) => {
    setProfitabilityCallback(() => (typeof callback === 'function' ? callback : null));
    setIsProfitabilityModalOpen(true);
  }, []);

  const closeProfitabilityModal = useCallback(() => {
    setIsProfitabilityModalOpen(false);
    setProfitabilityCallback(null);
  }, []);

  const lockProfitability = useCallback(() => {
    setShowProfitability(false);
  }, []);

  const toggleProfitability = useCallback(() => {
    if (showProfitability) {
      setShowProfitability(false);
    } else {
      setIsProfitabilityModalOpen(true);
    }
  }, [showProfitability]);

  const unlockProfitability = useCallback(async (enteredPin) => {
    const isValid = await verifyProfitabilityPin(enteredPin);
    if (isValid) {
      setShowProfitability(true);
      setIsProfitabilityModalOpen(false);
      if (profitabilityCallback) {
        profitabilityCallback();
        setProfitabilityCallback(null);
      }
      return { success: true };
    }
    return { success: false, error: 'Contraseña incorrecta' };
  }, [profitabilityCallback]);

  // Trigger for refreshing all queries
  const [refreshKey, setRefreshKey] = useState(0);
  const [isSeeding, setIsSeeding] = useState(false);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  // Closed months tracking (from monthly_closures, separated by sport: 'tenis' and 'padel')
  const [closedMonthsBySport, setClosedMonthsBySport] = useState({
    tenis: new Set(),
    padel: new Set(),
  });
  const [closedMonths, setClosedMonths] = useState(new Set());

  const fetchClosedMonths = useCallback(async () => {
    if (!adminId) {
      setClosedMonthsBySport({ tenis: new Set(), padel: new Set() });
      setClosedMonths(new Set());
      return;
    }
    try {
      const [{ data: closuresData, error: closureErr }, { data: coachesData, error: coachErr }] =
        await Promise.all([
          supabase
            .from('monthly_closures')
            .select('month_year, coach_id')
            .eq('admin_id', adminId),
          supabase
            .from('coaches')
            .select('id, sport')
            .eq('admin_id', adminId),
        ]);

      if (!closureErr && closuresData) {
        const coachSportMap = (coachesData || []).reduce((acc, c) => {
          acc[c.id] = c.sport || 'tenis';
          return acc;
        }, {});

        const tenisSet = new Set();
        const padelSet = new Set();
        const allSet = new Set();

        closuresData.forEach((row) => {
          if (!row.month_year) return;
          allSet.add(row.month_year);
          const rowSport = coachSportMap[row.coach_id] || 'tenis';
          if (rowSport === 'padel') {
            padelSet.add(row.month_year);
          } else {
            tenisSet.add(row.month_year);
          }
        });

        setClosedMonthsBySport({ tenis: tenisSet, padel: padelSet });
        setClosedMonths(allSet);
      }
    } catch (err) {
      console.error('Error fetching closed months:', err);
    }
  }, [adminId]);

  useEffect(() => {
    fetchClosedMonths();
  }, [fetchClosedMonths, refreshKey]);

  // isMonthClosed checks sport-specific closure if targetSport or active sport is provided
  const isMonthClosed = useCallback(
    (monthYear, targetSport = null) => {
      const effectiveSport = targetSport || sport;
      if (effectiveSport && closedMonthsBySport[effectiveSport]) {
        return closedMonthsBySport[effectiveSport].has(monthYear);
      }
      return closedMonths.has(monthYear);
    },
    [closedMonthsBySport, closedMonths, sport]
  );

  const isCurrentMonthClosed = isMonthClosed(selectedMonth, sport);

  // Set of months that are closed in DB, but currently unlocked for editing in this session
  // Scoped by sport: "${sport}_${monthYear}"
  const [unlockedMonths, setUnlockedMonths] = useState(new Set());

  const unlockMonthForEditing = useCallback(
    (monthYear, targetSport = null) => {
      const effectiveSport = targetSport || sport;
      setUnlockedMonths((prev) => new Set([...prev, `${effectiveSport}_${monthYear}`]));
    },
    [sport]
  );

  const lockMonthEditing = useCallback(
    (monthYear, targetSport = null) => {
      const effectiveSport = targetSport || sport;
      setUnlockedMonths((prev) => {
        const next = new Set(prev);
        next.delete(`${effectiveSport}_${monthYear}`);
        return next;
      });
    },
    [sport]
  );

  const isCurrentMonthUnlocked = unlockedMonths.has(`${sport}_${selectedMonth}`);

  // Closed month action guard modal
  const [closedMonthModal, setClosedMonthModal] = useState({
    isOpen: false,
    actionName: '',
    onConfirm: null,
  });

  const closeClosedMonthModal = useCallback(() => {
    setClosedMonthModal((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  }, []);

  const checkClosedMonthAction = useCallback(
    (actionFn, actionName = 'modificar este mes') => {
      return new Promise((resolve, reject) => {
        const isClosedForSport = Boolean(closedMonthsBySport[sport]?.has(selectedMonth));
        const isUnlockedForSport = unlockedMonths.has(`${sport}_${selectedMonth}`);

        // 1. Si el mes no está cerrado para este deporte o ya está desbloqueado, proceder directamente
        if (!isClosedForSport || isUnlockedForSport) {
          try {
            const res = actionFn();
            return resolve(res);
          } catch (err) {
            return reject(err);
          }
        }

        // 2. Si está cerrado y no desbloqueado, solicitar confirmación
        setClosedMonthModal({
          isOpen: true,
          actionName,
          onConfirm: async () => {
            try {
              // Desbloquear este mes para que los cambios siguientes en este deporte no vuelvan a preguntar hasta cerrarlo
              setUnlockedMonths((prev) => new Set([...prev, `${sport}_${selectedMonth}`]));
              setClosedMonthModal((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
              const res = await actionFn();
              resolve(res);
            } catch (err) {
              reject(err);
            }
          },
        });
      });
    },
    [closedMonthsBySport, sport, selectedMonth, unlockedMonths]
  );

  // Supabase Realtime: Sincronización instantánea en vivo en toda la web sin necesidad de recargar la página
  useEffect(() => {
    if (!adminId) return;

    const channel = supabase
      .channel('school_realtime_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'students' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'class_slots' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'class_enrollments' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'coaches' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tariffs' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'monthly_registry' },
        () => triggerRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'monthly_closures' },
        () => triggerRefresh()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [adminId, triggerRefresh]);

  const seedSchoolData = useCallback(async () => {
    try {
      setIsSeeding(true);
      const { data, error } = await supabase.rpc('seed_openarena_initial_data');
      if (error) {
        console.error('Error executing seed_openarena_initial_data:', error);
        throw error;
      }
      triggerRefresh();
      return { success: true, data };
    } catch (err) {
      console.error('Seed RPC failed:', err);
      throw err;
    } finally {
      setIsSeeding(false);
    }
  }, [triggerRefresh]);

  return (
    <SchoolContext.Provider
      value={{
        sport,
        setSport,
        activeCoachId,
        setActiveCoachId,
        selectedMonth,
        setSelectedMonth,
        activeView,
        setActiveView,
        showSaturday,
        setShowSaturday,
        isStudentsSidebarOpen,
        setIsStudentsSidebarOpen,
        isReorganizing,
        setIsReorganizing,
        showProfitability,
        setShowProfitability,
        isProfitabilityModalOpen,
        openProfitabilityModal,
        closeProfitabilityModal,
        lockProfitability,
        toggleProfitability,
        unlockProfitability,
        refreshKey,
        triggerRefresh,
        seedSchoolData,
        isSeeding,
        closedMonths,
        closedMonthsBySport,
        isMonthClosed,
        isCurrentMonthClosed,
        unlockedMonths,
        unlockMonthForEditing,
        lockMonthEditing,
        isCurrentMonthUnlocked,
        closedMonthModal,
        closeClosedMonthModal,
        checkClosedMonthAction,
      }}
    >
      {children}
    </SchoolContext.Provider>
  );

};

export const useSchool = () => {
  const context = useContext(SchoolContext);
  if (!context) {
    throw new Error('useSchool debe ser utilizado dentro de un SchoolProvider');
  }
  return context;
};
