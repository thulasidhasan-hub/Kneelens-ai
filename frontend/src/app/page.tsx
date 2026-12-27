"use client";

import { useEffect, useState } from "react";
import Knee3DViewer from "@/components/Knee3DViewer";
import AnalyticsDashboard from "@/components/AnalyticsDashboard";

interface User {
  username: string;
  full_name: string;
  role: string;
}

interface AuditLog {
  id: number;
  username: string;
  role: string;
  action: string;
  resource: string;
  details: string;
  timestamp: string;
}

interface Patient {
  id: number;
  kneelens_id: string;
  hospital_ref_id: string | null;
  age: number;
  sex: string;
  clinical_notes: string | null;
}

interface Study {
  id: number;
  patient_id: number;
  filename: string;
  modality: string;
  pixel_spacing_x: number | null;
  pixel_spacing_y: number | null;
  calibration_valid: boolean;
}

interface ImplantCandidate {
  family: string;
  size: string;
  catalog_femur_mm: number;
  catalog_tibia_mm: number;
  femur_delta_mm: number;
  tibia_delta_mm: number;
}

interface Analysis {
  id: number;
  study_id: number;
  medial_meniscus_mm: number;
  lateral_meniscus_mm: number;
  femur_width_mm: number;
  tibia_width_mm: number;
  implant_candidates: ImplantCandidate[];
  review_status: string;
  reviewer_comments: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://kneelens-ai.onrender.com";

const DEMO_ACCOUNTS = [
  { label: "Ortho Doctor", u: "doctor", p: "doctor123" },
  { label: "MRI Technician", u: "technician", p: "tech123" },
  { label: "Radiologist", u: "radiologist", p: "radio123" },
  { label: "Researcher", u: "researcher", p: "research123" },
  { label: "Super Admin", u: "admin", p: "admin123" },
];

export default function Home() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [username, setUsername] = useState("doctor");
  const [password, setPassword] = useState("doctor123");
  const [loginError, setLoginError] = useState("");
  const [activeTab, setActiveTab] = useState<"workspace" | "analytics" | "audit">("workspace");

  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [studies, setStudies] = useState<Study[]>([]);
  const [analyses, setAnalyses] = useState<Record<number, Analysis | null>>({});
  const [comments, setComments] = useState<Record<number, string>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [hospitalRef, setHospitalRef] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState("Male");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [open3DStudyId, setOpen3DStudyId] = useState<number | null>(null);

  const authHeaders = (t: string | null) => ({
    Authorization: `Bearer ${t}`,
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        setLoginError("Invalid username or password");
        return;
      }
      const data = await res.json();
      setToken(data.access_token);
      setUser(data.user);
      setActiveTab("workspace");
    } catch {
      setLoginError("Backend offline (Run uvicorn on port 8000)");
    }
  };

  const fetchPatients = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/api/patients`, { headers: authHeaders(token) });
    if (res.ok) setPatients(await res.json());
  };

  const fetchAuditLogs = async () => {
    if (!token) return;
    const res = await fetch(`${API_URL}/api/audit-logs`, { headers: authHeaders(token) });
    if (res.ok) setAuditLogs(await res.json());
  };

  const fetchStudies = async (patientId: number) => {
    if (!token) return;
    const res = await fetch(`${API_URL}/api/patients/${patientId}/studies`, {
      headers: authHeaders(token),
    });
    if (res.ok) {
      const list: Study[] = await res.json();
      setStudies(list);
      for (const s of list) {
        const aRes = await fetch(`${API_URL}/api/studies/${s.id}/analysis`, {
          headers: authHeaders(token),
        });
        if (aRes.ok) {
          const data = await aRes.json();
          setAnalyses((prev) => ({ ...prev, [s.id]: data }));
          if (data?.reviewer_comments) {
            setComments((prev) => ({ ...prev, [data.id]: data.reviewer_comments }));
          }
        }
      }
    }
  };

  useEffect(() => {
    if (token) fetchPatients();
  }, [token]);

  useEffect(() => {
    if (token && activeTab === "audit") fetchAuditLogs();
  }, [token, activeTab]);

  if (!token || !user) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-semibold">KneeLens AI</h1>
            <p className="text-xs text-slate-400 mt-1">
              Role-Based Access Control (RBAC) · Stage 1 Prototype
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-3 text-sm">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
            />
            {loginError && <p className="text-xs text-rose-400">{loginError}</p>}
            <button
              type="submit"
              className="w-full bg-sky-600 hover:bg-sky-500 text-white font-medium py-2 rounded-lg"
            >
              Sign In
            </button>
          </form>

          <div className="border-t border-slate-800 pt-4">
            <p className="text-xs text-slate-400 mb-2">Quick-fill demo roles:</p>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.u}
                  type="button"
                  onClick={() => {
                    setUsername(acc.u);
                    setPassword(acc.p);
                  }}
                  className="text-xs px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    );
  }

  const canCreatePatient = ["Super Admin", "Technician", "Orthopaedic Doctor"].includes(user.role);
  const canUploadDicom = ["Super Admin", "Technician", "Radiologist", "Orthopaedic Doctor"].includes(user.role);
  const canRunAi = ["Super Admin", "Orthopaedic Doctor", "Radiologist"].includes(user.role);
  const canApprove = ["Super Admin", "Orthopaedic Doctor"].includes(user.role);
  const canViewAnalytics = ["Super Admin", "Orthopaedic Doctor", "Radiologist", "Researcher"].includes(user.role);
  const canViewAudit = ["Super Admin", "Orthopaedic Doctor"].includes(user.role);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!age) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/patients`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders(token) },
        body: JSON.stringify({
          hospital_ref_id: hospitalRef || null,
          age: Number(age),
          sex,
          clinical_notes: notes,
          consent_given: true,
        }),
      });
      if (res.ok) {
        const created: Patient = await res.json();
        setHospitalRef("");
        setAge("");
        setNotes("");
        await fetchPatients();
        setSelectedPatient(created);
        fetchStudies(created.id);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDicomUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedPatient || !e.target.files?.[0]) return;
    setUploading(true);
    const formData = new FormData();
    formData.append("file", e.target.files[0]);
    try {
      const res = await fetch(`${API_URL}/api/patients/${selectedPatient.id}/upload-dicom`, {
        method: "POST",
        headers: authHeaders(token),
        body: formData,
      });
      if (res.ok) await fetchStudies(selectedPatient.id);
      else alert((await res.json()).detail || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleRunAnalysis = async (studyId: number) => {
    setAnalyzingId(studyId);
    try {
      const res = await fetch(`${API_URL}/api/studies/${studyId}/analyze`, {
        method: "POST",
        headers: authHeaders(token),
      });
      if (res.ok) {
        const data: Analysis = await res.json();
        setAnalyses((prev) => ({ ...prev, [studyId]: data }));
      } else alert((await res.json()).detail || "Analysis failed");
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleReview = async (studyId: number, analysisId: number, reviewStatus: string) => {
    const res = await fetch(`${API_URL}/api/analyses/${analysisId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders(token) },
      body: JSON.stringify({
        review_status: reviewStatus,
        reviewer_comments: comments[analysisId] || "",
      }),
    });
    if (res.ok) {
      const updated: Analysis = await res.json();
      setAnalyses((prev) => ({ ...prev, [studyId]: updated }));
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-slate-800 pb-4 gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">KneeLens AI</h1>
            <p className="text-xs text-slate-400">
              Signed in as <span className="text-sky-400 font-medium">{user.full_name}</span> ({user.role})
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              onClick={() => setActiveTab("workspace")}
              className={`px-3 py-1.5 rounded-lg ${
                activeTab === "workspace" ? "bg-sky-600 text-white" : "bg-slate-900 text-slate-300"
              }`}
            >
              Clinical Workspace
            </button>
            {canViewAnalytics && (
              <button
                onClick={() => setActiveTab("analytics")}
                className={`px-3 py-1.5 rounded-lg ${
                  activeTab === "analytics" ? "bg-sky-600 text-white" : "bg-slate-900 text-slate-300"
                }`}
              >
                OA Analytics
              </button>
            )}
            {canViewAudit && (
              <button
                onClick={() => setActiveTab("audit")}
                className={`px-3 py-1.5 rounded-lg ${
                  activeTab === "audit" ? "bg-sky-600 text-white" : "bg-slate-900 text-slate-300"
                }`}
              >
                Audit Trail
              </button>
            )}
            <button
              onClick={() => {
                setToken(null);
                setUser(null);
                setSelectedPatient(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-700 text-slate-200"
            >
              Logout
            </button>
          </div>
        </header>

        {activeTab === "analytics" ? (
          <AnalyticsDashboard apiUrl={API_URL} token={token} />
        ) : activeTab === "audit" ? (
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h2 className="text-base font-medium mb-4">Security &amp; Clinical Audit Trail</h2>
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2">Time (UTC)</th>
                    <th className="py-2">User</th>
                    <th className="py-2">Role</th>
                    <th className="py-2">Action</th>
                    <th className="py-2">Resource</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id} className="border-b border-slate-800/60">
                      <td className="py-2 text-slate-400">{l.timestamp.slice(0, 19).replace("T", " ")}</td>
                      <td className="py-2 font-mono text-sky-400">{l.username}</td>
                      <td className="py-2">{l.role}</td>
                      <td className="py-2 font-medium text-emerald-400">{l.action}</td>
                      <td className="py-2">{l.resource}</td>
                      <td className="py-2 text-slate-400">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="space-y-6">
              {canCreatePatient && (
                <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                  <h2 className="text-base font-medium mb-4">Register New Case</h2>
                  <form onSubmit={handleSubmit} className="space-y-3 text-sm">
                    <input
                      type="text"
                      value={hospitalRef}
                      onChange={(e) => setHospitalRef(e.target.value)}
                      placeholder="Hospital Ref ID (Optional)"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="number"
                        required
                        min={1}
                        max={120}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        placeholder="Age *"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                      />
                      <select
                        value={sex}
                        onChange={(e) => setSex(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Clinical notes..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-sky-600 hover:bg-sky-500 text-white font-medium py-2 rounded-lg"
                    >
                      {loading ? "Saving..." : "Create Pseudonymous Case"}
                    </button>
                  </form>
                </section>
              )}

              <section className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h2 className="text-base font-medium mb-3">Registered Cases ({patients.length})</h2>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {patients.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSelectedPatient(p);
                        fetchStudies(p.id);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition ${
                        selectedPatient?.id === p.id
                          ? "bg-sky-950/60 border-sky-500"
                          : "bg-slate-950 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="font-mono text-sm font-semibold text-sky-400">{p.kneelens_id}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Age {p.age} · {p.sex}
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <section className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
              {!selectedPatient ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-500 py-20">
                  Select a patient case on the left to view imaging &amp; AI analysis.
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <h2 className="text-lg font-semibold text-sky-400 font-mono">
                        {selectedPatient.kneelens_id}
                      </h2>
                      <p className="text-xs text-slate-400">
                        Age: {selectedPatient.age} · Sex: {selectedPatient.sex}
                      </p>
                    </div>
                    {canUploadDicom && (
                      <label className="cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-4 py-2 rounded-lg text-center">
                        {uploading ? "Uploading..." : "+ Upload DICOM (.dcm)"}
                        <input
                          type="file"
                          accept=".dcm"
                          onChange={handleDicomUpload}
                          className="hidden"
                          disabled={uploading}
                        />
                      </label>
                    )}
                  </div>

                  {studies.map((s) => {
                    const analysis = analyses[s.id];
                    return (
                      <div key={s.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-5">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                          <div className="grid grid-cols-2 gap-2">
                            <img
                              src={`${API_URL}/api/studies/${s.id}/preview`}
                              alt="Original MRI"
                              className="w-full rounded-lg border border-slate-700 bg-black"
                            />
                            <img
                              src={`${API_URL}/api/studies/${s.id}/overlay`}
                              alt="AI Overlay"
                              className="w-full rounded-lg border border-sky-700 bg-black"
                            />
                          </div>
                          <div className="space-y-2 text-xs">
                            <div className="text-sm font-medium">{s.filename}</div>
                            <div className="bg-slate-900 p-2 rounded">
                              Pixel Spacing: {s.pixel_spacing_x} × {s.pixel_spacing_y} mm
                            </div>
                            {canRunAi && (
                              <button
                                onClick={() => handleRunAnalysis(s.id)}
                                disabled={!s.calibration_valid || analyzingId === s.id}
                                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2 rounded-lg"
                              >
                                {analyzingId === s.id ? "Running AI..." : "Run AI Analysis"}
                              </button>
                            )}
                          </div>
                        </div>

                        {analysis && (
                          <div className="border-t border-slate-800 pt-4 space-y-4 text-xs">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <div className="bg-slate-900 p-2.5 rounded">
                                <span className="text-slate-400 block">Medial Meniscus</span>
                                <span className="text-sm font-semibold text-amber-400">{analysis.medial_meniscus_mm} mm</span>
                              </div>
                              <div className="bg-slate-900 p-2.5 rounded">
                                <span className="text-slate-400 block">Lateral Meniscus</span>
                                <span className="text-sm font-semibold text-amber-400">{analysis.lateral_meniscus_mm} mm</span>
                              </div>
                              <div className="bg-slate-900 p-2.5 rounded">
                                <span className="text-slate-400 block">Femur Width</span>
                                <span className="text-sm font-semibold text-sky-400">{analysis.femur_width_mm} mm</span>
                              </div>
                              <div className="bg-slate-900 p-2.5 rounded">
                                <span className="text-slate-400 block">Tibia Width</span>
                                <span className="text-sm font-semibold text-emerald-400">{analysis.tibia_width_mm} mm</span>
                              </div>
                            </div>

                            <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="font-medium">Review Status:</span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300">
                                  {analysis.review_status}
                                </span>
                              </div>
                              {canApprove && (
                                <>
                                  <input
                                    type="text"
                                    value={comments[analysis.id] || ""}
                                    onChange={(e) =>
                                      setComments((prev) => ({ ...prev, [analysis.id]: e.target.value }))
                                    }
                                    placeholder="Doctor review comments..."
                                    className="w-full bg-slate-950 border border-slate-700 rounded px-3 py-1.5"
                                  />
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      onClick={() => handleReview(s.id, analysis.id, "Approved")}
                                      className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded"
                                    >
                                      Approve Plan
                                    </button>
                                    <button
                                      onClick={() => handleReview(s.id, analysis.id, "Rejected")}
                                      className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded"
                                    >
                                      Reject
                                    </button>
                                    <a
                                      href={`${API_URL}/api/analyses/${analysis.id}/report.pdf`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="ml-auto bg-sky-600 hover:bg-sky-500 text-white px-3 py-1.5 rounded"
                                    >
                                      Download PDF
                                    </a>
                                  </div>
                                </>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => setOpen3DStudyId(open3DStudyId === s.id ? null : s.id)}
                              className="w-full bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 py-2 rounded-lg font-medium"
                            >
                              {open3DStudyId === s.id
                                ? "Hide 3D Knee Workspace"
                                : "Open Interactive 3D Knee Workspace"}
                            </button>

                            {open3DStudyId === s.id && (
                              <Knee3DViewer
                                femurWidthMm={analysis.femur_width_mm}
                                tibiaWidthMm={analysis.tibia_width_mm}
                                medialMeniscusMm={analysis.medial_meniscus_mm}
                                lateralMeniscusMm={analysis.lateral_meniscus_mm}
                                recommendedImplant={analysis.implant_candidates?.[0]?.size}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}