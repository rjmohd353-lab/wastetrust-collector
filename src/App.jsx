import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase.js";
import QrScannerModal from "./components/QrScannerModal.jsx";
import {
  ensureUserProfile,
  handleGoogleRedirectResult,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  logoutUser,
} from "./services/authService.js";
import {
  subscribeHouseholds,
  subscribeCollectors,
  subscribeCollections,
  createCollectionRecord,
} from "./services/dataService.js";
import "./App.css";

const CATEGORIES = ["Wet waste", "Dry waste", "Sanitary", "Special-care"];
const COMPARTMENTS = [
  "Green Bin (Wet)",
  "Blue Bin (Dry)",
  "Sealed Caddy (Sanitary)",
  "Dedicated Caddy (Special-care)",
];

const AI_BACKEND_URL = (import.meta.env.VITE_AI_BACKEND_URL || "").replace(/\/$/, "");

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    handleGoogleRedirectResult().catch(() => {});
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setChecking(false);
      if (u) ensureUserProfile(u).catch(() => {});
    });
    return unsub;
  }, []);

  async function handleEmail(e) {
    e.preventDefault();
    setAuthError("");
    setBusy(true);
    try {
      if (mode === "signup") await signUpWithEmail(name, email, password);
      else await signInWithEmail(email, password);
    } catch (err) {
      setAuthError(err.message || "Login failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setAuthError("");
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err.message || "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <p>Opening WasteTrust Collector...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="brand-row">
            <div className="logo">W</div>
            <div>
              <strong>WasteTrust Collector</strong>
              <div style={{ fontSize: "10px", color: "#6e7f74" }}>4-STREAM MOBILE QR APP</div>
            </div>
          </div>
          <h1>{mode === "login" ? "Collector Sign In" : "Create Account"}</h1>
          <p>Sign in with your assigned account to sync pickups live with the WasteTrust Loop dashboard.</p>
          <button className="google-btn" type="button" onClick={handleGoogle} disabled={busy}>
            Continue with Google
          </button>
          <form onSubmit={handleEmail}>
            {mode === "signup" && (
              <label className="field">
                <span>Full name</span>
                <input required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {authError && <div className="error-box">{authError}</div>}
            <button className="primary-btn" type="submit" disabled={busy}>
              {busy ? "Please wait..." : mode === "login" ? "Sign In" : "Sign Up"}
            </button>
          </form>
          <p style={{ textAlign: "center", marginTop: "14px", marginBottom: 0 }}>
            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "signup" : "login")}
              style={{ border: 0, background: "none", color: "#176b4a", fontWeight: 700 }}
            >
              {mode === "login" ? "Need an account? Sign up" : "Already have an account? Sign in"}
            </button>
          </p>
        </div>
      </div>
    );
  }

  return <CollectorScreen user={user} />;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function isActiveCollector(c) {
  return String(c?.status || "").trim().toLowerCase() === "active";
}

function CollectorScreen({ user }) {
  const [households, setHouseholds] = useState([]);
  const [collectors, setCollectors] = useState([]);
  const [records, setRecords] = useState([]);
  const [showScanner, setShowScanner] = useState(false);
  const [qrInput, setQrInput] = useState("");
  const [matched, setMatched] = useState(null);
  const [collectorId, setCollectorId] = useState("");
  const [category, setCategory] = useState("Wet waste");
  const [compartment, setCompartment] = useState(COMPARTMENTS[0]);
  const [weight, setWeight] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  // AI Waste Disposal Verification states
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiError, setAiError] = useState("");
  const cameraInputRef = useRef(null);
  const uploadInputRef = useRef(null);

  const isSanitary = category === "Sanitary";

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const u1 = subscribeHouseholds(
      setHouseholds,
      (err) => console.error("Households error:", err)
    );
    const u2 = subscribeCollectors(
      (list) => {
        setCollectors(list);
        const firstActive = list.find(isActiveCollector);
        setCollectorId((prev) => prev || firstActive?.id || "");
      },
      (err) => {
        console.error("Collectors error:", err);
        setError(`Collectors load error: ${err?.message || "Check Firestore permissions."}`);
      }
    );
    const u3 = subscribeCollections(
      setRecords,
      (err) => console.error("Collections error:", err)
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  function matchQr(raw) {
    const clean = (raw || "").trim().toUpperCase();
    setQrInput(clean);
    setSuccess("");
    const found = households.find((h) => h.qrCodeId?.toUpperCase() === clean);
    if (found) {
      setMatched(found);
      setError("");
    } else {
      setMatched(null);
      setError(`No household found for QR: ${clean}`);
    }
  }

  function handleSelectCategory(cat) {
    setCategory(cat);
    const idx = CATEGORIES.indexOf(cat);
    if (idx >= 0) setCompartment(COMPARTMENTS[idx]);
    setError("");
    if (cat === "Sanitary") {
      clearPhoto();
    } else if (aiResult) {
      setAiResult(null);
    }
  }

  function handlePhotoSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiError("");
    setAiResult(null);

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAiError("Only JPEG, PNG, or WEBP photos are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAiError("Photo size must be under 5 MB.");
      return;
    }

    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  function clearPhoto() {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview("");
    setAiResult(null);
    setAiError("");
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (uploadInputRef.current) uploadInputRef.current.value = "";
  }

  async function handleAnalyzeWithAI() {
    if (isSanitary) return;
    if (!photoFile) {
      setAiError("Capture or upload a waste photo first.");
      return;
    }
    setAiError("");
    setAnalyzing(true);

    try {
      const imageBase64 = await fileToBase64(photoFile);
      const requestId = `${user.uid}_${Date.now()}`;

      if (!AI_BACKEND_URL) {
        setAiResult({
          decision: "NEEDS_REVIEW",
          confidence: 0,
          waste_detected: false,
          bin_detected: false,
          category_match: false,
          image_quality: "UNVERIFIED",
          evidence_quality: "INSUFFICIENT",
          reason: "AI backend URL not configured. Pickup will be queued for manual admin review.",
          warnings: ["VITE_AI_BACKEND_URL missing"],
          model: "manual-fallback",
        });
        return;
      }

      const res = await fetch(`${AI_BACKEND_URL}/api/verify-waste`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64,
          mimeType: photoFile.type,
          declaredCategory: category,
          compartment,
          requestId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "AI verification request failed.");
      }
      setAiResult(data);
    } catch (err) {
      setAiError(err.message || "AI service unavailable. Queued for manual review.");
      setAiResult({
        decision: "NEEDS_REVIEW",
        confidence: 0,
        waste_detected: false,
        bin_detected: false,
        category_match: false,
        image_quality: "UNCLEAR",
        evidence_quality: "INSUFFICIENT",
        reason: "No response from AI service. Admin manual review required.",
        warnings: ["AI_FALLBACK"],
        model: "fallback",
      });
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!matched) {
      setError("Scan or match a household QR code first.");
      return;
    }
    const col = collectors.find((c) => c.id === collectorId);
    if (!col) {
      setError("Select an active collector.");
      return;
    }
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) {
      setError("Enter a valid weight (kg).");
      return;
    }

    if (!isSanitary) {
      if (!aiResult) {
        setError("Upload a photo and run 'Analyze with AI' before confirming.");
        return;
      }
      if (aiResult.decision === "REJECTED") {
        setError("AI rejected this evidence. Retake a clear photo and analyze again.");
        return;
      }
    }

    setSaving(true);
    try {
      const aiPayload = isSanitary
        ? {
            aiVerificationStatus: "PRIVACY_EXEMPT",
            aiDecision: "APPROVED",
            aiConfidence: 1,
            aiReason: "Sealed sanitary pouch exempted from photography per privacy policy.",
            aiWasteDetected: true,
            aiBinDetected: true,
            aiCategoryMatch: true,
            aiEvidenceQuality: "PRIVACY_EXEMPT",
            aiModel: "policy-rule",
            aiWarnings: [],
            manualReviewStatus: "NOT_REQUIRED",
          }
        : {
            aiVerificationStatus:
              aiResult.decision === "APPROVED" ? "AI_APPROVED" : "NEEDS_REVIEW",
            aiDecision: aiResult.decision,
            aiConfidence: aiResult.confidence ?? 0,
            aiReason: aiResult.reason || "",
            aiWasteDetected: Boolean(aiResult.waste_detected),
            aiBinDetected: Boolean(aiResult.bin_detected),
            aiCategoryMatch: Boolean(aiResult.category_match),
            aiEvidenceQuality: aiResult.evidence_quality || "INSUFFICIENT",
            aiModel: aiResult.model || "unknown",
            aiWarnings: aiResult.warnings || [],
            manualReviewStatus:
              aiResult.decision === "APPROVED" ? "NOT_REQUIRED" : "PENDING_ADMIN",
          };

      await createCollectionRecord(user, matched, col, {
        category,
        compartment,
        weight: w,
        date: new Date().toISOString().slice(0, 10),
        notes,
        aiVerification: aiPayload,
      });

      const statusText = isSanitary
        ? "Privacy-Exempt (No Photo Taken)"
        : aiResult.decision === "APPROVED"
        ? "AI Approved (Pending Facility)"
        : "Needs Admin Review";

      setSuccess(`Saved! ${matched.name} · ${w} kg (${category}) · ${statusText}`);
      setQrInput("");
      setMatched(null);
      setWeight("");
      setNotes("");
      clearPhoto();
    } catch (err) {
      setError(err.message || "Could not save pickup.");
    } finally {
      setSaving(false);
    }
  }

  const activeCollectors = collectors.filter(isActiveCollector);
  const today = new Date().toISOString().slice(0, 10);
  const todayRecords = records.filter((r) => r.pickupDate === today);

  const aiBadgeStyle =
    aiResult?.decision === "APPROVED"
      ? { background: "#e7f7ef", border: "1px solid #1f8a5b", color: "#145a3a" }
      : aiResult?.decision === "REJECTED"
      ? { background: "#fdecec", border: "1px solid #d14343", color: "#8b1e1e" }
      : { background: "#fff6e0", border: "1px solid #d99b1e", color: "#7a5200" };

  return (
    <div>
      <header className="topbar">
        <div>
          <strong>WasteTrust Collector</strong>
          <small>
            {user.email} · {isOnline ? "🟢 Live Firestore" : "🟠 Offline Mode"}
          </small>
        </div>
        <button type="button" className="logout-btn" onClick={logoutUser}>
          Sign out
        </button>
      </header>

      <main className="container">
        <div
          style={{
            fontSize: "11px",
            color: "#176b4a",
            background: "#eaf4ed",
            border: "1px solid #cfe5d5",
            borderRadius: "10px",
            padding: "8px 12px",
            marginBottom: "12px",
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          4-Stream Software MVP · QR + Manual Weight + Groq AI
        </div>

        <button type="button" className="scan-btn" onClick={() => setShowScanner(true)}>
          📷 Scan Household QR
        </button>

        <div className="match-row">
          <input
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Or enter QR ID (WTQR-...)"
          />
          <button type="button" onClick={() => matchQr(qrInput)}>
            Match
          </button>
        </div>

        <form className="form-card" onSubmit={handleSave}>
          {matched ? (
            <div className="matched-box">
              <span>✓ IDENTIFIED · {matched.qrCodeId}</span>
              <strong>{matched.name}</strong>
              <small>
                {matched.area} · {matched.address}
              </small>
            </div>
          ) : (
            <div className="empty-box">Scan or match a household QR code to begin.</div>
          )}

          <div>
            <span className="label">Collector ({activeCollectors.length} active)</span>
            <select value={collectorId} onChange={(e) => setCollectorId(e.target.value)} required>
              <option value="">Select active collector...</option>
              {activeCollectors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.code ? `(${c.code})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="label">Waste Stream (4-Stream SWM 2026)</span>
            <div className="cat-grid">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`cat-btn ${category === cat ? "active" : ""}`}
                  onClick={() => handleSelectCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label">Collection Compartment</span>
            <select value={compartment} onChange={(e) => setCompartment(e.target.value)}>
              {COMPARTMENTS.map((comp) => (
                <option key={comp} value={comp}>
                  {comp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="label">Weight (kg, manual entry)</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="e.g. 2.50"
            />
          </div>

          {/* AI Waste Disposal Verification Section */}
          <div
            style={{
              padding: "12px",
              borderRadius: "12px",
              background: isSanitary ? "#f0f7f2" : "#f6faf8",
              border: isSanitary ? "1px solid #9bd1ae" : "1px solid #d5e5dc",
              display: "grid",
              gap: "10px",
            }}
          >
            <div>
              <strong style={{ fontSize: "14px", color: "#123d30" }}>
                {isSanitary
                  ? "🔒 Privacy Rule Active (No Photo)"
                  : "🤖 AI Waste Disposal Verification (Groq)"}
              </strong>
              <div style={{ fontSize: "11px", color: "#5f7268", marginTop: "2px" }}>
                {isSanitary
                  ? "Sealed sanitary pouches are never photographed. Camera and upload are disabled for this stream."
                  : "Take a clear photo of the waste and designated bin. Avoid faces or personal details."}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <button
                type="button"
                className="cat-btn"
                disabled={isSanitary}
                style={isSanitary ? { opacity: 0.45, cursor: "not-allowed" } : {}}
                onClick={() => cameraInputRef.current?.click()}
              >
                📸 Capture Photo
              </button>
              <button
                type="button"
                className="cat-btn"
                disabled={isSanitary}
                style={isSanitary ? { opacity: 0.45, cursor: "not-allowed" } : {}}
                onClick={() => uploadInputRef.current?.click()}
              >
                🖼️ Upload Image
              </button>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handlePhotoSelected}
              style={{ display: "none" }}
            />
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoSelected}
              style={{ display: "none" }}
            />

            {!isSanitary && photoPreview && (
              <div style={{ display: "grid", gap: "8px" }}>
                <img
                  src={photoPreview}
                  alt="Waste evidence preview"
                  style={{
                    width: "100%",
                    maxHeight: "220px",
                    objectFit: "cover",
                    borderRadius: "10px",
                    border: "1px solid #d5e5dc",
                  }}
                />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "8px" }}>
                  <button
                    type="button"
                    className="cat-btn"
                    onClick={clearPhoto}
                    disabled={analyzing}
                  >
                    Remove / Retake
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ padding: "10px", margin: 0 }}
                    onClick={handleAnalyzeWithAI}
                    disabled={analyzing}
                  >
                    {analyzing ? "Analyzing with Groq AI..." : "✨ Analyze with AI"}
                  </button>
                </div>
              </div>
            )}

            {aiError && (
              <div className="error-box" style={{ margin: 0 }}>
                {aiError}
              </div>
            )}

            {aiResult && (
              <div
                style={{
                  ...aiBadgeStyle,
                  padding: "10px",
                  borderRadius: "10px",
                  fontSize: "12px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                  <span>
                    {aiResult.decision === "APPROVED"
                      ? "✓ AI Review Passed"
                      : aiResult.decision === "REJECTED"
                      ? "✕ Evidence Rejected"
                      : "⚠ Manual Review Required"}
                  </span>
                  <span>{Math.round((aiResult.confidence || 0) * 100)}% conf.</span>
                </div>
                <p style={{ margin: "6px 0 0", lineHeight: 1.4 }}>{aiResult.reason}</p>
                {aiResult.warnings?.length > 0 && (
                  <small style={{ display: "block", marginTop: "4px", opacity: 0.9 }}>
                    Warnings: {aiResult.warnings.join(", ")}
                  </small>
                )}
              </div>
            )}
          </div>

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note..."
          />

          {/* Inline Error & Success right next to Confirm Pickup */}
          {error && <div className="error-box" style={{ marginBottom: 0 }}>{error}</div>}
          {success && <div className="success-box" style={{ marginBottom: 0 }}>{success}</div>}

          <button className="primary-btn" type="submit" disabled={saving}>
            {saving ? "Saving..." : "✓ Confirm Pickup"}
          </button>
          <p className="hint-text">
            QR verifies household identity. Weight is manually entered (ProofDock hardware planned for pilot).
          </p>
        </form>

        <section className="history-card">
          <strong>Today's Pickups ({todayRecords.length})</strong>
          {todayRecords.length === 0 ? (
            <small style={{ color: "#7e8e84" }}>No pickups recorded today yet.</small>
          ) : (
            todayRecords.slice(0, 6).map((r) => (
              <div className="history-row" key={r.id}>
                <span>
                  <strong>{r.householdName}</strong> · {r.category}
                </span>
                <strong>{Number(r.collectedWeightKg).toFixed(2)} kg</strong>
              </div>
            ))
          )}
        </section>
      </main>

      {showScanner && (
        <QrScannerModal
          onScanSuccess={(code) => {
            setShowScanner(false);
            matchQr(code);
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}