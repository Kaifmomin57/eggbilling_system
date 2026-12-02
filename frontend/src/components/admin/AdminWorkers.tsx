"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import { Worker } from "@/lib/mock-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer, ConfirmModal, FormField } from "@/components/ui/drawer";
import {
  Plus,
  Phone,
  Pencil,
  Trash2,
  Users2,
  ShieldCheck,
  CalendarCheck,
  Wallet,
  CheckCircle2,
  Clock,
  XCircle,
  Banknote,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  CheckCheck,
} from "lucide-react";
import { toast } from "sonner";

type WorkerTabMode = "workers" | "attendance" | "advances";
type AttendanceStatus = "PRESENT" | "HALF_DAY" | "ABSENT";

interface AttendanceRecord {
  id: string;
  worker_id: string;
  worker_name: string;
  date: string;
  status: AttendanceStatus;
  notes?: string | null;
}

interface AdvanceRecord {
  id: string;
  worker_id: string;
  worker_name: string;
  amount: number;
  mode: "CASH" | "ONLINE";
  date: string;
  notes?: string | null;
  created_at?: string | null;
}

type WorkerFormData = {
  name: string;
  phone: string;
  pin: string;
  role: "DELIVERY" | "MANAGER";
  isActive: boolean;
};

const emptyForm: WorkerFormData = {
  name: "",
  phone: "",
  pin: "",
  role: "DELIVERY",
  isActive: true,
};

const ADVANCE_PRESETS = [200, 500, 1000, 2000, 5000];

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatReadableDate(iso: string): string {
  const today = todayISO();
  if (iso === today) return "Aaj (Today)";
  if (iso === shiftDate(today, -1)) return "Kal (Yesterday)";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function validate(form: WorkerFormData, isEdit: boolean): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!form.name.trim() || form.name.trim().length < 2) errs.name = "Name must be at least 2 characters";
  if (!/^\d{10}$/.test(form.phone.trim())) errs.phone = "Phone must be exactly 10 digits";
  if (!isEdit && (form.pin.length < 4 || form.pin.length > 6)) errs.pin = "PIN must be 4–6 digits";
  if (isEdit && form.pin && (form.pin.length < 4 || form.pin.length > 6)) errs.pin = "PIN must be 4–6 digits";
  return errs;
}

export function AdminWorkers() {
  const { workers, addWorker, updateWorker, deleteWorker } = useStore();

  const [tab, setTab] = useState<WorkerTabMode>("workers");

  // Worker add/edit drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<WorkerFormData>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Attendance state
  const [attendanceDate, setAttendanceDate] = useState<string>(todayISO());
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [bulkMarking, setBulkMarking] = useState(false);

  // Advance payment state
  const [advances, setAdvances] = useState<AdvanceRecord[]>([]);
  const [advancesLoading, setAdvancesLoading] = useState(false);
  const [selectedAdvWorkerFilter, setSelectedAdvWorkerFilter] = useState<string>("ALL");
  const [advanceDrawerOpen, setAdvanceDrawerOpen] = useState(false);
  const [advWorkerId, setAdvWorkerId] = useState("");
  const [advAmount, setAdvAmount] = useState("");
  const [advMode, setAdvMode] = useState<"CASH" | "ONLINE">("CASH");
  const [advDate, setAdvDate] = useState<string>(todayISO());
  const [advNotes, setAdvNotes] = useState("");
  const [advSaving, setAdvSaving] = useState(false);
  const [confirmDeleteAdvId, setConfirmDeleteAdvId] = useState<string | null>(null);

  const visibleWorkers = useMemo(() => workers.filter((w) => !w.isDeleted), [workers]);

  const loadAttendance = useCallback(async (date: string) => {
    setAttendanceLoading(true);
    try {
      const data = await api.getWorkerAttendance(date);
      setAttendanceList(Array.isArray(data) ? data : []);
    } catch {
      // ignore if offline
    } finally {
      setAttendanceLoading(false);
    }
  }, []);

  const loadAdvances = useCallback(async () => {
    setAdvancesLoading(true);
    try {
      const data = await api.getWorkerAdvances();
      setAdvances(Array.isArray(data) ? data : []);
    } catch {
      // ignore
    } finally {
      setAdvancesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAttendance(attendanceDate);
  }, [attendanceDate, loadAttendance]);

  useEffect(() => {
    loadAdvances();
  }, [loadAdvances]);

  const attendanceMap = useMemo(() => {
    const map: Record<string, AttendanceRecord> = {};
    attendanceList.forEach((a) => {
      map[a.worker_id] = a;
    });
    return map;
  }, [attendanceList]);

  const advanceTotalsByWorker = useMemo(() => {
    const map: Record<string, number> = {};
    advances.forEach((a) => {
      map[a.worker_id] = (map[a.worker_id] || 0) + a.amount;
    });
    return map;
  }, [advances]);

  const totalAdvancesAll = useMemo(
    () => advances.reduce((s, a) => s + a.amount, 0),
    [advances]
  );

  const filteredAdvances = useMemo(() => {
    if (selectedAdvWorkerFilter === "ALL") return advances;
    return advances.filter((a) => a.worker_id === selectedAdvWorkerFilter);
  }, [advances, selectedAdvWorkerFilter]);

  const presentCount = visibleWorkers.filter((w) => attendanceMap[w.id]?.status === "PRESENT").length;
  const halfDayCount = visibleWorkers.filter((w) => attendanceMap[w.id]?.status === "HALF_DAY").length;
  const absentCount = visibleWorkers.filter((w) => attendanceMap[w.id]?.status === "ABSENT").length;
  const unmarkedCount = Math.max(0, visibleWorkers.length - presentCount - halfDayCount - absentCount);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (w: Worker) => {
    setEditingId(w.id);
    setForm({ name: w.name, phone: w.phone, pin: "", role: w.role, isActive: w.isActive });
    setErrors({});
    setDrawerOpen(true);
  };

  const openGiveAdvance = (workerId?: string) => {
    setAdvWorkerId(workerId || (selectedAdvWorkerFilter !== "ALL" ? selectedAdvWorkerFilter : visibleWorkers[0]?.id) || "");
    setAdvAmount("");
    setAdvMode("CASH");
    setAdvDate(todayISO());
    setAdvNotes("");
    setAdvanceDrawerOpen(true);
  };

  const handleSave = () => {
    const errs = validate(form, !!editingId);
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    if (editingId) {
      updateWorker(editingId, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        role: form.role,
        isActive: form.isActive,
        ...(form.pin ? { pin: form.pin } : {}),
      });
      toast.success("Worker updated!");
    } else {
      addWorker({
        name: form.name.trim(),
        phone: form.phone.trim(),
        pin: form.pin,
        role: form.role,
        isActive: true,
        joinedDate: new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      });
      toast.success("Worker added successfully!");
    }
    setDrawerOpen(false);
  };

  const handleDelete = (id: string) => {
    deleteWorker(id);
    setConfirmDeleteId(null);
    toast.success("Worker removed. All their bills & trips are preserved.");
  };

  // Optimistic instant attendance marking
  const handleMarkAttendance = async (workerId: string, workerName: string, status: AttendanceStatus) => {
    const previous = attendanceList;
    const optimistic: AttendanceRecord = {
      id: attendanceMap[workerId]?.id || `temp-${workerId}`,
      worker_id: workerId,
      worker_name: workerName,
      date: attendanceDate,
      status,
    };
    setAttendanceList((prev) => [...prev.filter((a) => a.worker_id !== workerId), optimistic]);

    try {
      const saved = await api.markWorkerAttendance({
        worker_id: workerId,
        date: attendanceDate,
        status,
      });
      setAttendanceList((prev) => [...prev.filter((a) => a.worker_id !== workerId), saved]);
    } catch (err: unknown) {
      setAttendanceList(previous);
      toast.error(err instanceof Error ? err.message : "Attendance save nahi hui");
    }
  };

  // 1-tap Mark All Present
  const handleMarkAllPresent = async () => {
    if (visibleWorkers.length === 0) return;
    setBulkMarking(true);
    const previous = attendanceList;
    const optimisticAll: AttendanceRecord[] = visibleWorkers.map((w) => ({
      id: attendanceMap[w.id]?.id || `temp-${w.id}`,
      worker_id: w.id,
      worker_name: w.name,
      date: attendanceDate,
      status: "PRESENT",
    }));
    setAttendanceList(optimisticAll);

    try {
      const results = await Promise.all(
        visibleWorkers.map((w) =>
          api.markWorkerAttendance({
            worker_id: w.id,
            date: attendanceDate,
            status: "PRESENT",
          })
        )
      );
      setAttendanceList(results);
      toast.success(`Sabhi ${visibleWorkers.length} workers Present mark ho gaye!`);
    } catch (err: unknown) {
      setAttendanceList(previous);
      toast.error(err instanceof Error ? err.message : "Bulk attendance fail hui");
    } finally {
      setBulkMarking(false);
    }
  };

  const handleAddAdvance = async () => {
    const amt = parseInt(advAmount, 10);
    if (!advWorkerId) {
      toast.error("Worker select karein");
      return;
    }
    if (isNaN(amt) || amt <= 0) {
      toast.error("Valid advance amount daalein");
      return;
    }
    setAdvSaving(true);
    try {
      const created = await api.addWorkerAdvance({
        worker_id: advWorkerId,
        amount: amt,
        mode: advMode,
        date: advDate,
        notes: advNotes.trim() || undefined,
      });
      setAdvances((prev) => [created, ...prev]);
      toast.success(`${formatINR(amt)} advance payment saved!`);
      setAdvanceDrawerOpen(false);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Advance save nahi hua");
    } finally {
      setAdvSaving(false);
    }
  };

  const handleDeleteAdvance = async (advId: string) => {
    try {
      await api.deleteWorkerAdvance(advId);
      setAdvances((prev) => prev.filter((a) => a.id !== advId));
      setConfirmDeleteAdvId(null);
      toast.success("Advance entry removed");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Delete nahi hua");
    }
  };

  const field = (key: keyof WorkerFormData, val: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: val }));

  const selectedAdvWorkerName =
    visibleWorkers.find((w) => w.id === selectedAdvWorkerFilter)?.name || "All Workers";

  return (
    <div className="space-y-5 pb-24 md:pb-8 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-brand-dark tracking-tight">
            Delivery Workers
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Staff, daily attendance &amp; advance payment — {visibleWorkers.filter((w) => w.isActive).length} active
          </p>
        </div>
        {tab === "advances" ? (
          <Button variant="primary" onClick={() => openGiveAdvance()} className="w-full sm:w-auto font-bold text-xs h-11">
            <Plus className="h-4 w-4 mr-1.5" />
            <span>Give Advance</span>
          </Button>
        ) : (
          <Button variant="primary" onClick={openAdd} className="w-full sm:w-auto font-bold text-xs h-11">
            <Plus className="h-4 w-4 mr-1.5" />
            <span>Add Worker</span>
          </Button>
        )}
      </div>

      {/* Sub-Tabs — clean 3-column grid, zero horizontal scroll */}
      <div className="grid grid-cols-3 gap-1.5 bg-white p-1.5 rounded-2xl border border-border shadow-2xs">
        <button
          type="button"
          onClick={() => setTab("workers")}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all ${
            tab === "workers"
              ? "bg-brand-teal text-white shadow-xs"
              : "text-brand-muted hover:text-brand-dark hover:bg-brand-cream/60"
          }`}
        >
          <Users2 className="h-4 w-4 shrink-0" />
          <span className="truncate">Staff ({visibleWorkers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("attendance")}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all ${
            tab === "attendance"
              ? "bg-brand-teal text-white shadow-xs"
              : "text-brand-muted hover:text-brand-dark hover:bg-brand-cream/60"
          }`}
        >
          <CalendarCheck className="h-4 w-4 shrink-0" />
          <span className="truncate">Attendance</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("advances")}
          className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all ${
            tab === "advances"
              ? "bg-brand-teal text-white shadow-xs"
              : "text-brand-muted hover:text-brand-dark hover:bg-brand-cream/60"
          }`}
        >
          <Wallet className="h-4 w-4 shrink-0" />
          <span className="truncate">Advance</span>
        </button>
      </div>

      {/* Mobile Floating Add Button */}
      <button
        type="button"
        onClick={() => (tab === "advances" ? openGiveAdvance() : openAdd())}
        aria-label={tab === "advances" ? "Give Advance" : "Add Worker"}
        className="md:hidden fixed bottom-5 right-5 z-30 flex items-center gap-1.5 rounded-full bg-brand-teal text-white px-4 h-12 shadow-lg font-extrabold text-xs active:scale-95 transition-transform"
      >
        <Plus className="h-5 w-5" />
        <span>{tab === "advances" ? "Give Advance" : "Add Worker"}</span>
      </button>

      {/* ═══════════════════════════════════════════════════════════
          TAB 1: WORKERS LIST
      ═══════════════════════════════════════════════════════════ */}
      {tab === "workers" && (
        <>
          {/* Quick KPI Strip */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <Card className="p-3.5 bg-white border border-border text-center shadow-xs">
              <p className="text-xl sm:text-2xl font-black text-brand-dark tabular-nums">{visibleWorkers.length}</p>
              <p className="text-[11px] text-brand-muted mt-0.5 font-semibold">Total Staff</p>
            </Card>
            <Card
              onClick={() => setTab("attendance")}
              className="p-3.5 bg-white border border-border text-center shadow-xs cursor-pointer hover:border-emerald-300 transition-colors"
            >
              <p className="text-xl sm:text-2xl font-black text-[#184d28] tabular-nums">{presentCount}/{visibleWorkers.length}</p>
              <p className="text-[11px] text-brand-muted mt-0.5 font-semibold">Present Today</p>
            </Card>
            <Card
              onClick={() => setTab("advances")}
              className="p-3.5 bg-white border border-border text-center shadow-xs cursor-pointer hover:border-amber-300 transition-colors"
            >
              <p className="text-lg sm:text-2xl font-black text-amber-700 tabular-nums">{formatINR(totalAdvancesAll)}</p>
              <p className="text-[11px] text-brand-muted mt-0.5 font-semibold">Total Advance</p>
            </Card>
          </div>

          {/* Spacious Worker Cards (Mobile + Tablet/Desktop clean list) */}
          <div className="space-y-3">
            {visibleWorkers.map((w) => {
              const workerAdv = advanceTotalsByWorker[w.id] || 0;
              const todayAtt = attendanceDate === todayISO() ? attendanceMap[w.id]?.status : undefined;
              return (
                <Card key={w.id} className="p-4 sm:p-5 bg-white border border-border shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-2xl bg-brand-ice/70 flex items-center justify-center text-brand-teal font-black text-base shrink-0">
                        {w.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-extrabold text-brand-dark text-base truncate">{w.name}</h3>
                          <Badge variant={w.role === "MANAGER" ? "secondary" : "ice"} className="font-bold text-[10px]">
                            {w.role === "MANAGER" ? (
                              <><ShieldCheck className="h-3 w-3 mr-1" />Manager</>
                            ) : (
                              <><Users2 className="h-3 w-3 mr-1" />Delivery</>
                            )}
                          </Badge>
                        </div>
                        <a
                          href={`tel:${w.phone}`}
                          className="inline-flex items-center gap-1 text-xs text-brand-teal font-semibold mt-0.5 hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {w.phone}
                        </a>
                      </div>
                    </div>

                    <Badge variant={w.isActive ? "mint" : "outline"} className="text-[10px] font-bold shrink-0">
                      {w.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  {/* Quick Status & Actions Strip */}
                  <div className="pt-3 border-t border-border/70 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {todayAtt && (
                        <span
                          className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg ${
                            todayAtt === "PRESENT"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : todayAtt === "HALF_DAY"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          Today: {todayAtt === "PRESENT" ? "Present ✓" : todayAtt === "HALF_DAY" ? "Half Day" : "Absent"}
                        </span>
                      )}
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-brand-cream border border-border text-brand-dark tabular-nums">
                        Advance: <strong className={workerAdv > 0 ? "text-amber-700" : "text-brand-muted"}>{formatINR(workerAdv)}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openGiveAdvance(w.id)}
                        className="h-9 px-3 text-xs font-bold text-brand-teal border-brand-teal/30"
                      >
                        <Wallet className="h-3.5 w-3.5 mr-1" />
                        Give ₹
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(w)}
                        className="h-9 px-3 text-xs font-bold"
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(w.id)}
                        className="h-9 px-2.5 text-xs text-red-500 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}

            {visibleWorkers.length === 0 && (
              <div className="p-10 text-center text-xs text-brand-muted bg-white rounded-2xl border border-dashed border-border">
                No workers added yet. Click &quot;Add Worker&quot; to get started.
              </div>
            )}
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 2: DAILY ATTENDANCE (1-Tap + Mark All Present)
      ═══════════════════════════════════════════════════════════ */}
      {tab === "attendance" && (
        <div className="space-y-4">
          {/* Date Navigator + Mark All Present */}
          <Card className="p-4 bg-white border border-border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setAttendanceDate((d) => shiftDate(d, -1))}
                className="h-10 w-10 flex items-center justify-center rounded-xl border border-border bg-brand-cream/60 hover:bg-brand-ice/40 text-brand-dark active:scale-95"
                aria-label="Previous Day"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="flex flex-col items-center">
                <span className="text-sm font-black text-brand-dark">
                  {formatReadableDate(attendanceDate)}
                </span>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => e.target.value && setAttendanceDate(e.target.value)}
                  className="text-[11px] text-brand-teal font-bold bg-transparent focus:outline-none cursor-pointer mt-0.5"
                />
              </div>

              <button
                type="button"
                onClick={() => setAttendanceDate((d) => shiftDate(d, 1))}
                className="h-10 w-10 flex items-center justify-center rounded-xl border border-border bg-brand-cream/60 hover:bg-brand-ice/40 text-brand-dark active:scale-95"
                aria-label="Next Day"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {visibleWorkers.length > 0 && (
              <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">{presentCount} Present</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800">{halfDayCount} Half</span>
                  <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800">{absentCount} Absent</span>
                  {unmarkedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">{unmarkedCount} Pending</span>
                  )}
                </div>

                <Button
                  size="sm"
                  variant="mint"
                  disabled={bulkMarking}
                  onClick={handleMarkAllPresent}
                  className="h-9 px-3.5 text-xs font-extrabold w-full sm:w-auto"
                >
                  <CheckCheck className="h-4 w-4 mr-1.5" />
                  {bulkMarking ? "Marking..." : "Sabhi Present Mark Karein"}
                </Button>
              </div>
            )}
          </Card>

          {attendanceLoading && attendanceList.length === 0 ? (
            <Card className="p-8 text-center text-xs text-brand-muted bg-white">Loading attendance...</Card>
          ) : (
            <div className="space-y-3">
              {visibleWorkers.map((w) => {
                const currentStatus = attendanceMap[w.id]?.status;
                const borderColor =
                  currentStatus === "PRESENT"
                    ? "border-l-4 border-l-emerald-500"
                    : currentStatus === "HALF_DAY"
                    ? "border-l-4 border-l-amber-500"
                    : currentStatus === "ABSENT"
                    ? "border-l-4 border-l-rose-500"
                    : "border-l-4 border-l-gray-200";

                return (
                  <Card key={w.id} className={`p-4 bg-white border border-border shadow-xs space-y-3 ${borderColor}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-brand-ice/60 flex items-center justify-center text-brand-teal font-black text-sm shrink-0">
                          {w.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-extrabold text-sm text-brand-dark truncate">{w.name}</h3>
                          <p className="text-[11px] text-brand-muted">{w.phone}</p>
                        </div>
                      </div>

                      <span className="text-[11px] font-bold text-brand-muted shrink-0">
                        {currentStatus === "PRESENT"
                          ? "✅ Present"
                          : currentStatus === "HALF_DAY"
                          ? "🕒 Half Day"
                          : currentStatus === "ABSENT"
                          ? "❌ Absent"
                          : "Not Marked"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkAttendance(w.id, w.name, "PRESENT")}
                        className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold border transition-all active:scale-95 ${
                          currentStatus === "PRESENT"
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                            : "bg-brand-cream/40 text-brand-dark border-border hover:bg-emerald-50"
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Present</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMarkAttendance(w.id, w.name, "HALF_DAY")}
                        className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold border transition-all active:scale-95 ${
                          currentStatus === "HALF_DAY"
                            ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                            : "bg-brand-cream/40 text-brand-dark border-border hover:bg-amber-50"
                        }`}
                      >
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>Half Day</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMarkAttendance(w.id, w.name, "ABSENT")}
                        className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold border transition-all active:scale-95 ${
                          currentStatus === "ABSENT"
                            ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                            : "bg-brand-cream/40 text-brand-dark border-border hover:bg-rose-50"
                        }`}
                      >
                        <XCircle className="h-4 w-4 shrink-0" />
                        <span>Absent</span>
                      </button>
                    </div>
                  </Card>
                );
              })}

              {visibleWorkers.length === 0 && (
                <Card className="p-8 text-center text-xs text-brand-muted bg-white border-dashed">
                  Pehle Workers add karein, phir yahan attendance mark kar sakte ho.
                </Card>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 3: ADVANCE PAYMENTS (Filterable + Quick Presets)
      ═══════════════════════════════════════════════════════════ */}
      {tab === "advances" && (
        <div className="space-y-4">
          {/* Summary Card */}
          <Card className="p-4 sm:p-5 bg-white border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Total Advance Diya Gaya
              </span>
              <p className="text-3xl font-black text-brand-teal tabular-nums mt-0.5">
                {formatINR(totalAdvancesAll)}
              </p>
              <span className="text-xs text-brand-muted">{advances.length} total entries</span>
            </div>
            <Button variant="primary" onClick={() => openGiveAdvance()} className="w-full sm:w-auto font-bold text-xs h-11">
              <Plus className="h-4 w-4 mr-1.5" />
              <span>Give Advance Payment</span>
            </Button>
          </Card>

          {/* Worker Filter & Quick Give Cards */}
          {visibleWorkers.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <p className="text-xs font-extrabold uppercase tracking-wider text-brand-muted">
                  Worker Hisaab (Tap to filter)
                </p>
                {selectedAdvWorkerFilter !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setSelectedAdvWorkerFilter("ALL")}
                    className="text-xs font-bold text-brand-teal hover:underline"
                  >
                    Show All
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleWorkers.map((w) => {
                  const total = advanceTotalsByWorker[w.id] || 0;
                  const isSelected = selectedAdvWorkerFilter === w.id;
                  return (
                    <Card
                      key={w.id}
                      onClick={() => setSelectedAdvWorkerFilter(isSelected ? "ALL" : w.id)}
                      className={`p-3.5 cursor-pointer transition-all flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-brand-ice/40 border-2 border-brand-teal"
                          : "bg-white border border-border hover:border-brand-ocean/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-sm text-brand-dark truncate">{w.name}</p>
                        <p className="text-xs text-brand-muted mt-0.5">
                          Total: <strong className="text-amber-700 tabular-nums">{formatINR(total)}</strong>
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGiveAdvance(w.id);
                        }}
                        className="h-9 px-3 text-xs font-bold text-brand-teal border-brand-teal/30 shrink-0"
                      >
                        + Give ₹
                      </Button>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {/* Advance History */}
          <Card className="bg-white border border-border overflow-hidden">
            <div className="px-4 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-brand-dark">
                {selectedAdvWorkerFilter === "ALL"
                  ? "All Advance History"
                  : `${selectedAdvWorkerName} — Advance History`}
              </h3>
              <span className="text-xs font-bold text-brand-muted">{filteredAdvances.length} records</span>
            </div>

            {advancesLoading ? (
              <div className="p-8 text-center text-xs text-brand-muted">Loading advances...</div>
            ) : filteredAdvances.length === 0 ? (
              <div className="p-10 text-center text-xs text-brand-muted">
                Abhi tak koi advance payment record nahi hai.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {filteredAdvances.map((adv) => (
                  <div key={adv.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-brand-dark">{adv.worker_name}</span>
                        <Badge variant={adv.mode === "CASH" ? "mint" : "ice"} className="text-[10px]">
                          {adv.mode === "CASH" ? (
                            <><Banknote className="h-3 w-3 mr-1" />Cash</>
                          ) : (
                            <><CreditCard className="h-3 w-3 mr-1" />Online</>
                          )}
                        </Badge>
                      </div>
                      <p className="text-xs text-brand-muted mt-0.5">
                        {formatReadableDate(adv.date)}
                        {adv.notes ? ` · ${adv.notes}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-base text-amber-700 tabular-nums">
                        {formatINR(adv.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAdvId(adv.id)}
                        className="p-2 rounded-lg hover:bg-red-50 text-brand-muted hover:text-red-500 transition-colors"
                        title="Delete Advance"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Add/Edit Worker Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editingId ? "Edit Worker" : "Add New Worker"}
        subtitle={editingId ? "Update worker details below" : "Fill in details to register a new delivery worker"}
        footer={
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setDrawerOpen(false)} className="flex-1 font-bold text-sm">
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSave} className="flex-1 font-bold text-sm">
              {editingId ? "Save Changes" : "Add Worker"}
            </Button>
          </div>
        }
      >
        <FormField label="Full Name" required error={errors.name}>
          <Input
            placeholder="e.g. Raju Kumar"
            value={form.name}
            onChange={(e) => field("name", e.target.value)}
            className={errors.name ? "border-red-400 focus:ring-red-400" : ""}
          />
        </FormField>

        <FormField label="Phone Number" required error={errors.phone} hint="10-digit mobile number">
          <Input
            placeholder="9876543210"
            value={form.phone}
            onChange={(e) => field("phone", e.target.value.replace(/\D/g, "").slice(0, 10))}
            className={errors.phone ? "border-red-400 focus:ring-red-400" : ""}
          />
        </FormField>

        <FormField
          label={editingId ? "New PIN (optional)" : "PIN"}
          required={!editingId}
          error={errors.pin}
          hint={editingId ? "Leave blank to keep existing PIN" : "4–6 digit PIN for worker login"}
        >
          <Input
            type="password"
            placeholder="••••"
            value={form.pin}
            onChange={(e) => field("pin", e.target.value.replace(/\D/g, "").slice(0, 6))}
            className={errors.pin ? "border-red-400 focus:ring-red-400" : ""}
          />
        </FormField>

        <FormField label="Role" required>
          <div className="flex gap-2">
            {(["DELIVERY", "MANAGER"] as const).map((r) => (
              <button
                key={r}
                onClick={() => field("role", r)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  form.role === r
                    ? "bg-brand-teal text-white border-brand-teal"
                    : "border-border text-brand-muted hover:border-brand-ocean hover:text-brand-dark bg-white"
                }`}
              >
                {r === "DELIVERY" ? "🚛 Delivery" : "🛡️ Manager"}
              </button>
            ))}
          </div>
        </FormField>

        {editingId && (
          <FormField label="Status">
            <div className="flex gap-2">
              {[
                { val: true, label: "✅ Active" },
                { val: false, label: "⛔ Inactive" },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  onClick={() => field("isActive", opt.val)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                    form.isActive === opt.val
                      ? opt.val
                        ? "bg-brand-mint/40 text-[#184d28] border-brand-mint"
                        : "bg-red-50 text-red-600 border-red-200"
                      : "border-border text-brand-muted bg-white hover:bg-brand-cream"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </FormField>
        )}
      </Drawer>

      {/* Give Advance Payment Drawer with Quick Presets */}
      <Drawer
        open={advanceDrawerOpen}
        onClose={() => setAdvanceDrawerOpen(false)}
        title="Worker Advance Payment"
        subtitle="Quick preset tap karein ya custom amount daalein"
        footer={
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setAdvanceDrawerOpen(false)} className="flex-1 font-bold text-sm">
              Cancel
            </Button>
            <Button variant="primary" disabled={advSaving} onClick={handleAddAdvance} className="flex-1 font-bold text-sm">
              {advSaving ? "Saving..." : "Save Advance"}
            </Button>
          </div>
        }
      >
        <FormField label="Select Worker" required>
          <select
            value={advWorkerId}
            onChange={(e) => setAdvWorkerId(e.target.value)}
            className="w-full h-11 rounded-xl border border-border bg-white px-3 text-sm font-semibold text-brand-dark"
          >
            {visibleWorkers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.phone})
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Advance Amount (₹)" required>
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {ADVANCE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAdvAmount(String(preset))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
                    advAmount === String(preset)
                      ? "bg-brand-teal text-white border-brand-teal"
                      : "bg-brand-cream/70 text-brand-dark border-border hover:bg-brand-ice/40"
                  }`}
                >
                  ₹{preset}
                </button>
              ))}
            </div>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              placeholder="e.g. 500"
              value={advAmount}
              onChange={(e) => setAdvAmount(e.target.value.replace(/\D/g, ""))}
              className="text-lg font-black tabular-nums h-12"
            />
          </div>
        </FormField>

        <FormField label="Payment Mode">
          <div className="flex gap-2">
            {(["CASH", "ONLINE"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAdvMode(m)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                  advMode === m
                    ? "bg-brand-teal text-white border-brand-teal"
                    : "border-border text-brand-muted bg-white hover:bg-brand-cream"
                }`}
              >
                {m === "CASH" ? "💵 Cash" : "📱 Online / UPI"}
              </button>
            ))}
          </div>
        </FormField>

        <FormField label="Date" required>
          <Input
            type="date"
            value={advDate}
            onChange={(e) => setAdvDate(e.target.value)}
          />
        </FormField>

        <FormField label="Notes (optional)">
          <Input
            placeholder="e.g. Ghar kharch / Petrol / Salary advance"
            value={advNotes}
            onChange={(e) => setAdvNotes(e.target.value)}
          />
        </FormField>
      </Drawer>

      {/* Confirm Delete Worker */}
      <ConfirmModal
        open={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={() => confirmDeleteId && handleDelete(confirmDeleteId)}
        title="Remove Worker?"
        description="Is worker ki saari purani trips aur bills safe rahengi. Worker sirf inactive ho jayega — permanently delete nahi hoga."
        confirmLabel="Haan, Remove Karo"
        confirmVariant="danger"
      />

      {/* Confirm Delete Advance */}
      <ConfirmModal
        open={!!confirmDeleteAdvId}
        onClose={() => setConfirmDeleteAdvId(null)}
        onConfirm={() => confirmDeleteAdvId && handleDeleteAdvance(confirmDeleteAdvId)}
        title="Delete Advance Entry?"
        description="Kya aap yeh advance payment record delete karna chahte ho?"
        confirmLabel="Haan, Delete Karo"
        confirmVariant="danger"
      />
    </div>
  );
}
