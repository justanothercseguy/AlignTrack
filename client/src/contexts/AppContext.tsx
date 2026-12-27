import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AlignerSet, WearSession, DailyWearSummary } from '../types';
import { getActiveWearSessionApi, getDailyWearSummaryApi, startWearSessionApi, stopWearSessionApi } from '../api/wearSessions';
import { updateWearTimeSettingsApi } from '../api/settings';
import { listAlignerSetsApi } from '../api/alignerSets';
import { listNotificationsApi } from '../api/notifications';
import { useAuth } from './AuthContext';
import toast from 'react-hot-toast';

interface AppContextType {
  activeSession: WearSession | null;
  dailySummary: DailyWearSummary | null;
  currentSet: AlignerSet | null;
  unreadCount: number;
  liveElapsedMinutes: number;
  todayWearMinutes: number;
  isStartingSession: boolean;
  isStoppingSession: boolean;
  startSession: (customStartTime?: string) => Promise<void>;
  stopSession: (customEndTime?: string, customStartTime?: string) => Promise<void>;
  updateDailyTarget: (hours: number) => Promise<void>;
  refreshAll: () => Promise<void>;
}

const ACTIVE_SESSION_KEY = 'aligntrack_active_session';

const cacheActiveSession = (userId: string, session: WearSession) => {
  localStorage.setItem(
    ACTIVE_SESSION_KEY,
    JSON.stringify({
      userId,
      _id: session._id,
      startTime: session.startTime,
      alignerSetId: session.alignerSetId,
    })
  );
};

// Several people may use the same device, so a cached timer only counts for the user who started it
const readCachedSession = (userId: string): { _id?: string; startTime: string } | null => {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACTIVE_SESSION_KEY) || 'null');
    if (parsed?.userId === userId) return parsed;
  } catch {
    // Unreadable cache is discarded below
  }
  localStorage.removeItem(ACTIVE_SESSION_KEY);
  return null;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, refreshUser } = useAuth();
  const [activeSession, setActiveSession] = useState<WearSession | null>(null);
  const [dailySummary, setDailySummary] = useState<DailyWearSummary | null>(null);
  const [summaryFetchedAt, setSummaryFetchedAt] = useState<number>(Date.now());
  const [currentSet, setCurrentSet] = useState<AlignerSet | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [liveElapsedMinutes, setLiveElapsedMinutes] = useState<number>(0);
  const [isStartingSession, setIsStartingSession] = useState<boolean>(false);
  const [isStoppingSession, setIsStoppingSession] = useState<boolean>(false);

  const currentUserId = useRef<string | undefined>(user?.id);
  currentUserId.current = user?.id;

  const refreshAll = useCallback(async () => {
    if (!user) return;
    try {
      const [activeRes, summaryRes, setsRes, notifsRes] = await Promise.all([
        getActiveWearSessionApi(),
        getDailyWearSummaryApi(),
        listAlignerSetsApi('current'),
        listNotificationsApi({ unreadOnly: true }),
      ]);

      // The user logged out or switched accounts while this was loading
      if (currentUserId.current !== user.id) return;

      if (activeRes) {
        setActiveSession(activeRes);
        if (user) cacheActiveSession(user.id, activeRes);
      } else {
        // Fallback: check if an active session was cached locally in case server restarted
        const cached = readCachedSession(user.id);
        const isRecent =
          cached && Date.now() - new Date(cached.startTime).getTime() < 24 * 60 * 60 * 1000;
        if (cached && isRecent) {
          setActiveSession({
            _id: cached._id || 'temp-local',
            userId: user.id,
            startTime: cached.startTime,
            timezone: user.timezone || 'Asia/Kolkata',
            source: 'timer',
            isActive: true,
          } as WearSession);
        } else {
          localStorage.removeItem(ACTIVE_SESSION_KEY);
          setActiveSession(null);
        }
      }

      setDailySummary(summaryRes);
      setSummaryFetchedAt(Date.now());
      setCurrentSet(setsRes.length > 0 ? setsRes[0] : null);
      setUnreadCount(notifsRes.unreadCount || 0);

      // Automatically fire native device notifications for any new unread alerts
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const shownKey = 'aligntrack_shown_notifs';
        const shownIds = new Set<string>(JSON.parse(sessionStorage.getItem(shownKey) || '[]'));

        if (notifsRes?.notifications && Array.isArray(notifsRes.notifications)) {
          for (const item of notifsRes.notifications) {
            if (!item.isRead && !shownIds.has(item._id)) {
              try {
                new window.Notification(item.title, {
                  body: item.message,
                  icon: '/icons/icon-192.svg',
                });
                shownIds.add(item._id);
              } catch (e) {
                console.warn('Auto notification trigger error:', e);
              }
            }
          }
          sessionStorage.setItem(shownKey, JSON.stringify(Array.from(shownIds)));
        }
      }

      const effectiveStart = activeRes?.startTime || readCachedSession(user.id)?.startTime;

      if (effectiveStart) {
        const mins = Math.max(0, Math.round((new Date().getTime() - new Date(effectiveStart).getTime()) / 60000));
        setLiveElapsedMinutes(mins);
      } else {
        setLiveElapsedMinutes(0);
      }
    } catch (err) {
      console.error('Error refreshing app state:', err);
    }
  }, [user]);

  // Never show one user's data to the next person who logs in on this device
  useEffect(() => {
    setActiveSession(null);
    setDailySummary(null);
    setCurrentSet(null);
    setUnreadCount(0);
    setLiveElapsedMinutes(0);
  }, [user?.id]);

  // Initial load
  useEffect(() => {
    if (user) {
      refreshAll();
    }
  }, [user, refreshAll]);

  // Live timer tick when active session exists
  useEffect(() => {
    if (!activeSession) {
      setLiveElapsedMinutes(0);
      return;
    }

    const updateMinutes = () => {
      const mins = Math.max(0, Math.round((new Date().getTime() - new Date(activeSession.startTime).getTime()) / 60000));
      setLiveElapsedMinutes(mins);
    };

    updateMinutes();
    const interval = setInterval(updateMinutes, 10000); // Update every 10s

    return () => clearInterval(interval);
  }, [activeSession]);

  const startSession = async (customStartTime?: string | any) => {
    try {
      setIsStartingSession(true);
      const safeStartTime = typeof customStartTime === 'string' ? customStartTime : undefined;
      const startTimeIso = safeStartTime || new Date().toISOString();
      const newSession = await startWearSessionApi({ startTime: startTimeIso });
      setActiveSession(newSession);
      if (user) cacheActiveSession(user.id, newSession);
      toast.success('Wear entry started! Keep smiling ✨');
      await refreshAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to start wear session');
    } finally {
      setIsStartingSession(false);
    }
  };

  const stopSession = async (customEndTime?: string | any, customStartTime?: string | any) => {
    try {
      setIsStoppingSession(true);
      const safeEndTime = typeof customEndTime === 'string' ? customEndTime : undefined;
      const safeStartTime = typeof customStartTime === 'string' ? customStartTime : undefined;
      const effectiveStart = safeStartTime || activeSession?.startTime;
      const res = await stopWearSessionApi({
        endTime: safeEndTime,
        startTime: effectiveStart,
      });
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      setActiveSession(null);
      setDailySummary(res.dailySummary);
      setSummaryFetchedAt(Date.now());
      toast.success('Aligner removed! Wear entry completed 🌸');
      await refreshAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to stop wear session');
    } finally {
      setIsStoppingSession(false);
    }
  };

  const updateDailyTarget = async (hours: number) => {
    try {
      await updateWearTimeSettingsApi({ targetHours: hours });
      toast.success(`Daily target updated to ${hours} hours! 🎯`);
      await refreshUser();
      await refreshAll();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update daily target');
    }
  };

  // The server's daily total already includes the running session up to the moment it was
  // fetched, so only add the minutes that have passed since then.
  const minutesSinceSummary = Math.max(0, Math.floor((Date.now() - summaryFetchedAt) / 60000));
  const todayWearMinutes =
    (dailySummary?.totalMinutes || 0) +
    (activeSession ? Math.min(minutesSinceSummary, liveElapsedMinutes) : 0);

  return (
    <AppContext.Provider
      value={{
        activeSession,
        dailySummary,
        currentSet,
        unreadCount,
        liveElapsedMinutes,
        todayWearMinutes,
        isStartingSession,
        isStoppingSession,
        startSession,
        stopSession,
        updateDailyTarget,
        refreshAll,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
