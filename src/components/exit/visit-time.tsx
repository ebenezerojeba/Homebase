"use client";

import { useMemo } from "react";
import { WEEKDAYS, lagosClock, type AvailabilityWindow } from "@/lib/exit-connect";

const ctl = "block h-11 w-full rounded-xl border border-cream-300 bg-white px-3 text-sm text-ink-900 focus:border-emerald-600 focus:outline-none focus:ring-3 focus:ring-emerald-600/15";
export interface VisitTime { date: string; time: string }

/** Lagos is UTC+1 all year, so the offset is fixed whatever the visitor's phone is set to. */
export const visitInstant = (v: VisitTime) => (v.date && v.time ? `${v.date}T${v.time}:00+01:00` : null);

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const nice = (t: string) => new Date(`2000-01-01T${t}:00Z`).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

/** Offers only the days and times the host listed. With none listed, any date and time can be picked. */
export function VisitTimePicker({ windows, value, onChange, now }: { windows: AvailabilityWindow[]; value: VisitTime; onChange: (v: VisitTime) => void; now: number }) {
  const days = useMemo(() => {
    const open = new Set(windows.map((w) => w.day));
    return Array.from({ length: 28 }, (_, i) => new Date(now + i * 86400_000)).flatMap((d) => {
      const { day } = lagosClock(d);
      return open.has(day) ? [{ date: new Date(d.getTime() + 3600_000).toISOString().slice(0, 10), day }] : [];
    });
  }, [windows, now]);
  if (!windows.length) {
    const min = new Date(now + 3600_000).toISOString().slice(0, 10);
    const max = new Date(now + 60 * 86400_000).toISOString().slice(0, 10);
    return (
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-ink-800">Date<input type="date" required min={min} max={max} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} className={`${ctl} mt-1`} /></label>
        <label className="text-sm font-medium text-ink-800">Time<input type="time" required step={900} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className={`${ctl} mt-1`} /></label>
      </div>
    );
  }
  const day = days.find((d) => d.date === value.date)?.day;
  const times = windows
    .filter((w) => w.day === day)
    .flatMap((w) => Array.from({ length: Math.floor((minutes(w.to) - minutes(w.from)) / 30) + 1 }, (_, i) => clock(minutes(w.from) + i * 30)))
    .filter((t) => new Date(`${value.date}T${t}:00+01:00`).getTime() > now + 2 * 3600_000);
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="text-sm font-medium text-ink-800">Day
        <select required value={value.date} onChange={(e) => onChange({ date: e.target.value, time: "" })} className={`${ctl} mt-1`}>
          <option value="">Choose a day</option>
          {days.map((d) => <option key={d.date} value={d.date}>{WEEKDAYS[d.day]!.slice(0, 3)}, {new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "UTC" })}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-ink-800">Time
        <select required disabled={!value.date} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className={`${ctl} mt-1 disabled:bg-cream-100`}>
          <option value="">{value.date && !times.length ? "No times left" : "Choose a time"}</option>
          {[...new Set(times)].sort().map((t) => <option key={t} value={t}>{nice(t)}</option>)}
        </select>
      </label>
    </div>
  );
}
