import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../config/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useSchool } from '../context/SchoolContext';
import { saveMonthSnapshot, deleteMonthSnapshot } from '../utils/closureSnapshot';

const generateUUID = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const useMonthlyClosures = () => {
  const { adminId } = useAuth();
  const { refreshKey, triggerRefresh, sport: activeSchoolSport } = useSchool();
  const [closures, setClosures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchClosures = useCallback(async () => {
    if (!adminId) {
      setClosures([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const [{ data: closureRows, error: closureErr }, { data: coachRows, error: coachErr }] =
        await Promise.all([
          supabase
            .from('monthly_closures')
            .select('id, admin_id, month_year, coach_id, total_revenue, coach_cost, net_profit')
            .eq('admin_id', adminId)
            .order('month_year', { ascending: false }),
          supabase
            .from('coaches')
            .select('id, sport')
            .eq('admin_id', adminId),
        ]);

      if (closureErr) throw closureErr;
      if (coachErr) throw coachErr;

      const coachSportMap = (coachRows || []).reduce((acc, c) => {
        acc[c.id] = c.sport || 'tenis';
        return acc;
      }, {});

      // Asignar el deporte a cada fila de cierre según el monitor al que pertenece
      const enriched = (closureRows || []).map((row) => ({
        ...row,
        sport: coachSportMap[row.coach_id] || 'tenis',
      }));

      setClosures(enriched);
    } catch (err) {
      console.error('Error fetching monthly closures:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [adminId]);

  useEffect(() => {
    fetchClosures();
  }, [fetchClosures, refreshKey]);

  // Comprobar si un mes concreto está cerrado para un deporte determinado
  const isMonthClosed = useCallback(
    (monthYear, targetSport = null) => {
      const effectiveSport = targetSport || activeSchoolSport;
      return closures.some((c) => {
        if (c.month_year !== monthYear) return false;
        if (effectiveSport) return c.sport === effectiveSport;
        return true;
      });
    },
    [closures, activeSchoolSport]
  );

  // Obtener cierres de un mes específico para un deporte determinado
  const getClosuresForMonth = useCallback(
    (monthYear, targetSport = null) => {
      const effectiveSport = targetSport || activeSchoolSport;
      return closures.filter((c) => {
        if (c.month_year !== monthYear) return false;
        if (effectiveSport) return c.sport === effectiveSport;
        return true;
      });
    },
    [closures, activeSchoolSport]
  );

  // Cerrar mes y congelar cifras para todos los monitores del deporte activo
  const closeMonth = async (
    monthYear,
    coachesData,
    studentRows = [],
    extraSnapshotData = {},
    targetSport = null
  ) => {
    if (!adminId) throw new Error('Usuario no autenticado');
    if (!monthYear) throw new Error('Mes no especificado');
    if (!coachesData || coachesData.length === 0) {
      throw new Error('No hay datos de monitores para cerrar este mes.');
    }

    const effectiveSport = targetSport || activeSchoolSport || 'tenis';

    try {
      setLoading(true);
      setError(null);

      // Comprobar cierres y monitores existentes para este mes
      const [{ data: existingRows, error: fetchErr }, { data: coachRows }] = await Promise.all([
        supabase
          .from('monthly_closures')
          .select('id, coach_id')
          .eq('admin_id', adminId)
          .eq('month_year', monthYear),
        supabase
          .from('coaches')
          .select('id, sport')
          .eq('admin_id', adminId),
      ]);

      if (fetchErr) throw fetchErr;

      const coachSportMap = (coachRows || []).reduce((acc, c) => {
        acc[c.id] = c.sport || 'tenis';
        return acc;
      }, {});

      const existingByCoach = (existingRows || []).reduce((acc, row) => {
        if (row.coach_id) acc[row.coach_id] = row.id;
        return acc;
      }, {});

      // IMPORTANTE: Eliminar SOLO cierres obsoletos de monitores pertenecientes a ESTE deporte
      // Jamás tocar ni borrar los cierres del otro deporte para este mes
      const currentCoachIds = new Set(
        coachesData.map((item) => item.coach?.id || item.coach_id).filter(Boolean)
      );
      const obsoleteRowIds = (existingRows || [])
        .filter((row) => {
          const rowSport = coachSportMap[row.coach_id] || 'tenis';
          return rowSport === effectiveSport && !currentCoachIds.has(row.coach_id);
        })
        .map((row) => row.id);

      if (obsoleteRowIds.length > 0) {
        await supabase
          .from('monthly_closures')
          .delete()
          .in('id', obsoleteRowIds);
      }

      const rowsToUpsert = coachesData.map((item) => {
        const coachId = item.coach?.id || item.coach_id;
        const totalRevenue = Number((item.gross_revenue ?? item.total_revenue ?? 0).toFixed(2));
        const coachCost = Number((item.coach_cost ?? 0).toFixed(2));
        const netProfit = Number((item.net_margin ?? item.net_profit ?? 0).toFixed(2));

        return {
          id: existingByCoach[coachId] || generateUUID(),
          admin_id: adminId,
          month_year: monthYear,
          coach_id: coachId,
          total_revenue: totalRevenue,
          coach_cost: coachCost,
          net_profit: netProfit,
        };
      });

      const { data, error: upsertErr } = await supabase
        .from('monthly_closures')
        .upsert(rowsToUpsert, { onConflict: 'id' })
        .select();

      if (upsertErr) throw upsertErr;

      // Guardar instantánea congelada de alumnos en monthly_registry si procede
      if (studentRows && studentRows.length > 0) {
        try {
          const { data: existingRegs } = await supabase
            .from('monthly_registry')
            .select('id, student_id')
            .eq('admin_id', adminId)
            .eq('month_year', monthYear);

          const existingRegMap = (existingRegs || []).reduce((acc, row) => {
            acc[row.student_id] = row.id;
            return acc;
          }, {});

          const studentEntriesToUpsert = studentRows.map((r) => {
            const sid = r.student?.id || r.student_id;
            return {
              id: existingRegMap[sid] || generateUUID(),
              admin_id: adminId,
              student_id: sid,
              month_year: monthYear,
              status: r.status || 'pagado',
              amount_expected: Number(r.price) || 0,
              notes: r.notes || null,
            };
          });

          await supabase
            .from('monthly_registry')
            .upsert(studentEntriesToUpsert, { onConflict: 'id' });
        } catch (snapErr) {
          console.warn('Aviso guardando snapshot de alumnos del cierre:', snapErr);
        }
      }

      // Guardar instantánea completa e inmutable por deporte en almacenamiento local
      saveMonthSnapshot(adminId, effectiveSport, monthYear, {
        monthYear,
        sport: effectiveSport,
        slots: extraSnapshotData.slots || [],
        enrollments: extraSnapshotData.enrollments || [],
        studentRows,
        coachesBreakdown: coachesData,
        totals: extraSnapshotData.totals || {},
      });

      await fetchClosures();
      if (triggerRefresh) triggerRefresh();
      return data;
    } catch (err) {
      console.error('Error closing month:', err);
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Reabrir mes (elimina únicamente el cierre congelado del deporte indicado)
  const reopenMonth = async (monthYear, targetSport = null) => {
    if (!adminId) throw new Error('Usuario no autenticado');
    if (!monthYear) throw new Error('Mes no especificado');

    const effectiveSport = targetSport || activeSchoolSport || 'tenis';

    try {
      setLoading(true);
      setError(null);

      // Identificar solo las filas de monthly_closures pertenecientes a monitores de effectiveSport
      const [{ data: existingRows }, { data: coachRows }] = await Promise.all([
        supabase
          .from('monthly_closures')
          .select('id, coach_id')
          .eq('admin_id', adminId)
          .eq('month_year', monthYear),
        supabase
          .from('coaches')
          .select('id, sport')
          .eq('admin_id', adminId),
      ]);

      const coachSportMap = (coachRows || []).reduce((acc, c) => {
        acc[c.id] = c.sport || 'tenis';
        return acc;
      }, {});

      const rowIdsToDelete = (existingRows || [])
        .filter((row) => (coachSportMap[row.coach_id] || 'tenis') === effectiveSport)
        .map((row) => row.id);

      if (rowIdsToDelete.length > 0) {
        const { error: delErr } = await supabase
          .from('monthly_closures')
          .delete()
          .in('id', rowIdsToDelete);

        if (delErr) throw delErr;
      }

      deleteMonthSnapshot(adminId, effectiveSport, monthYear);

      await fetchClosures();
      if (triggerRefresh) triggerRefresh();
      return true;
    } catch (err) {
      console.error('Error reopening month:', err);
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return {
    closures,
    loading,
    error,
    isMonthClosed,
    getClosuresForMonth,
    closeMonth,
    reopenMonth,
    refreshClosures: fetchClosures,
  };
};
