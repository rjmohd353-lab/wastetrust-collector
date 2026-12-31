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

const CATEGORIES = ["Wet waste", "Dry waste", "E-waste", "Other"];
const COMPARTMENTS = [
  "Green Bin (Wet)",
  "Blue Bin (Dry)",
  "Red/Black Bin (E-waste)",
  "General Compartment (Other)",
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
              <div style={{ fontSize: "10px", color: "#6e7f74" }}>MOBILE QR APP</div>
            </div>
          </div>
          <h1>{mode === "login" ? "Collector Sign In" : "Create Account"}</h1>
          <p>Sign in with the same account to sync pickups live with the dashboard.</p>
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

  // AI Waste Disposal Verification states
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [aiError, setAiError] = useState("");
  const cameraInputRef = useRef(null);
  const uploadInputRef = useRef(null);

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
    if (aiResult) setAiResult(null);
  }

  function handlePhotoSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiError("");
    setAiResult(null);

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAiError("Sirf JPEG, PNG, ya WEBP photo allowed hai.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAiError("Photo size 5 MB se kam hona chahiye.");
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
    if (!photoFile) {
      setAiError("Pehle waste ki photo capture ya upload karo.");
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
          reason: "AI backend URL configured nahi hai. Pickup admin manual review ke liye queue hoga.",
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
      setAiError(err.message || "AI service unavailable. Sent for manual review.");
      setAiResult({
        decision: "NEEDS_REVIEW",
        confidence: 0,
        waste_detected: false,
        bin_detected: false,
        category_match: false,
        image_quality: "UNCLEAR",
        evidence_quality: "INSUFFICIENT",
        reason: "AI service se response nahi mila. Admin manual review required hai.",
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
      setError("Pehle household QR scan ya match karo.");
      return;
    }
    const col = collectors.find((c) => c.id === collectorId);
    if (!col) {
      setError("Active collector select karo.");
      return;
    }
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) {
      setError("Valid weight (kg) daalo.");
      return;
    }
    if (!aiResult) {
      setError("Pehle photo upload karke 'Analyze with AI' run karo.");
      return;
    }
    if (aiResult.decision === "REJECTED") {
      setError("AI ne evidence reject kiya hai. Valid photo retake karke dubara analyze karo.");
      return;
    }

    setSaving(true);
    try {
      await createCollectionRecord(user, matched, col, {
        category,
        compartment,
        weight: w,
        date: new Date().toISOString().slice(0, 10),
        notes,
        aiVerification: {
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
        },
      });
      setSuccess(
        `Saved! ${matched.name} · ${w} kg (${category}) · ${
          aiResult.decision === "APPROVED"
            ? "AI Approved (Pending Facility)"
            : "Needs Admin Review"
        }`
      );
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
          <small>{user.email} · Live Firestore</small>
        </div>
        <button className="logout-btn" onClick={logoutUser}>
          Sign out
        </button>
      </header>

      <main className="container">
        <button className="scan-btn" onClick={() => setShowScanner(true)}>
          📷 Scan Household QR
        </button>

        <div className="match-row">
          <input
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Ya QR ID type karo (WTQR-...)"
          />
          <button type="button" onClick={() => matchQr(qrInput)}>
            Match
          </button>
        </div>

        {error && <div className="error-box">{error}</div>}
        {success && <div className="success-box">{success}</div>}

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
            <div className="empty-box">QR scan ya match karke household select karo.</div>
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
            <span className="label">Category</span>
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
              placeholder="e.g. 3.5"
            />
          </div>

          {/* AI Waste Disposal Verification Section */}
          <div
            style={{
              padding: "12px",
              borderRadius: "12px",
              background: "#f6faf8",
              border: "1px solid #d5e5dc",
              display: "grid",
              gap: "10px",
            }}
          >
            <div>
              <strong style={{ fontSize: "14px", color: "#123d30" }}>
                🤖 AI Waste Disposal Verification (Groq)
              </strong>
              <div style={{ fontSize: "11px", color: "#5f7268", marginTop: "2px" }}>
                Waste aur designated bin ki clear photo lo. Privacy: faces/personal info avoid karo.
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <button
                type="button"
                className="cat-btn"
                onClick={() => cameraInputRef.current?.click()}
              >
                📸 Capture Photo
              </button>
              <button
                type="button"
                className="cat-btn"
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

            {photoPreview && (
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

          <button className="primary-btn" type="submit" disabled={saving}>
            {saving ? "Saving..." : "✓ Confirm Pickup"}
          </button>
          <p className="hint-text">
            QR checks household identity. AI checks visual evidence. Final status depends on facility reconciliation.
          </p>
        </form>

        <section className="history-card">
          <strong>Today's Pickups ({todayRecords.length})</strong>
          {todayRecords.length === 0 ? (
            <small style={{ color: "#7e8e84" }}>Aaj abhi koi pickup record nahi hua.</small>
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