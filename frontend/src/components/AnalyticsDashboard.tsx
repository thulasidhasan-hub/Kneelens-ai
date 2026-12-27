"use client";

import { useEffect, useState } from "react";

interface CohortRow {
  kneelens_id: string;
  age: number;
  sex: string;
  medial_meniscus_mm: number;
  lateral_meniscus_mm: number;
  femur_width_mm: number;
  tibia_width_mm: number;
  recommended_implant: string;
  review_status: string;
}

interface AnalyticsData {
  totals: {
    patients: number;
    studies: number;
    analyses: number;
    approved: number;
  };
  averages: {
    medial_meniscus_mm: number;
    lateral_meniscus_mm: number;
    femur_width_mm: number;
    tibia_width_mm: number;
  };
  sex_distribution: Record<string, number>;
  age_distribution: Record<string, number>;
  implant_distribution: Record<string, number>;
  cohort_rows: CohortRow[];
}

export default function AnalyticsDashboard({
  apiUrl,
  token,
}: {
  apiUrl: string;
  token: string;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${apiUrl}/api/analytics/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          setError("Unable to load analytics (check role permissions).");
          return;
        }
        setData(await res.json());
      } catch {
        setError("Failed to connect to backend.");
      }
    };
    load();
  }, [apiUrl, token]);

  const exportCsv = () => {
    if (!data || data.cohort_rows.length === 0) return;
    const headers = [
      "KneeLens_ID",
      "Age",
      "Sex",
      "Medial_Meniscus_mm",
      "Lateral_Meniscus_mm",
      "Femur_Width_mm",
      "Tibia_Width_mm",
      "Recommended_Implant",
      "Review_Status",
    ];
    const lines = [
      headers.join(","),
      ...data.cohort_rows.map((r) =>
        [
          r.kneelens_id,
          r.age,
          r.sex,
          r.medial_meniscus_mm,
          r.lateral_meniscus_mm,
          r.femur_width_mm,
          r.tibia_width_mm,
          `"${r.recommended_implant}"`,
          r.review_status,
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "KneeLens_OA_Cohort_Analytics.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) {
    return (
      <div className="bg-slate-900 border border-rose-800 text-rose-300 rounded-xl p-5 text-sm">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-slate-900 border border-slate-800 text-slate-400 rounded-xl p-10 text-center text-sm">
        Loading OA Research Analytics...
      </div>
    );
  }

  const renderBars = (obj: Record<string, number>, barColor: string) => {
    const maxVal = Math.max(1, ...Object.values(obj));
    return (
      <div className="space-y-2.5 text-xs">
        {Object.entries(obj).map(([label, count]) => (
          <div key={label} className="space-y-1">
            <div className="flex justify-between text-slate-300">
              <span>{label}</span>
              <span className="font-mono text-slate-400">{count}</span>
            </div>
            <div className="w-full bg-slate-950 h-2.5 rounded-full overflow-hidden border border-slate-800">
              <div
                className={`h-full ${barColor} rounded-full`}
                style={{ width: `${(count / maxVal) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Total Pseudonymous Cases</span>
          <div className="text-2xl font-semibold text-sky-400 mt-1">{data.totals.patients}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">MRI DICOM Studies</span>
          <div className="text-2xl font-semibold text-indigo-400 mt-1">{data.totals.studies}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">AI Analyses Completed</span>
          <div className="text-2xl font-semibold text-amber-400 mt-1">{data.totals.analyses}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <span className="text-xs text-slate-400">Clinician Approved Plans</span>
          <div className="text-2xl font-semibold text-emerald-400 mt-1">{data.totals.approved}</div>
        </div>
      </div>

      {/* Cohort Mean Measurements */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-medium">Cohort Mean Anatomical Measurements</h2>
          <button
            onClick={exportCsv}
            disabled={data.cohort_rows.length === 0}
            className="text-xs bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white px-3 py-1.5 rounded-lg font-medium"
          >
            Export Pseudonymous Cohort (.CSV)
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-950 border border-slate-800 p-3 rounded-lg">
            <span className="text-slate-400 block">Avg Medial Meniscus</span>
            <span className="text-lg font-semibold text-amber-400">
              {data.averages.medial_meniscus_mm} mm
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3 rounded-lg">
            <span className="text-slate-400 block">Avg Lateral Meniscus</span>
            <span className="text-lg font-semibold text-amber-400">
              {data.averages.lateral_meniscus_mm} mm
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3 rounded-lg">
            <span className="text-slate-400 block">Avg Femoral Width</span>
            <span className="text-lg font-semibold text-sky-400">
              {data.averages.femur_width_mm} mm
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 p-3 rounded-lg">
            <span className="text-slate-400 block">Avg Tibial Width</span>
            <span className="text-lg font-semibold text-emerald-400">
              {data.averages.tibia_width_mm} mm
            </span>
          </div>
        </div>
      </section>

      {/* Distribution Charts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium mb-4">Age Distribution</h3>
          {renderBars(data.age_distribution, "bg-sky-500")}
        </section>
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium mb-4">Sex Distribution</h3>
          {renderBars(data.sex_distribution, "bg-indigo-500")}
        </section>
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium mb-4">Top Implant Size Distribution</h3>
          {Object.keys(data.implant_distribution).length === 0 ? (
            <p className="text-xs text-slate-500">No AI analyses run yet.</p>
          ) : (
            renderBars(data.implant_distribution, "bg-emerald-500")
          )}
        </section>
      </div>
    </div>
  );
}