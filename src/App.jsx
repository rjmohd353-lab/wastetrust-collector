import { useEffect, useState } from "react";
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
              <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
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

function CollectorScreen({ user }) {
  const [households, setHouseholds] = useState([]);
  const [collectors, setCollectors] = useState([]);
  const [records, setRecords] = useState([]);
  const [showScanner, setShowScanner] = useState(false);
  const [qrInput, setQrInput] = useState("");
  const [matched, setMatched] = useState(null);
  const [collectorId, setCollectorId] = useState("");
  const [category, setCategory] = useState("Wet waste");
  const [weight, setWeight] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const u1 = subscribeHouseholds(setHouseholds, () => {});
    const u2 = subscribeCollectors((list) => {
      setCollectors(list);
      setCollectorId((prev) => prev || list.find((c) => c.status === "Active")?.id || "");
    }, () => {});
    const u3 = subscribeCollections(setRecords, () => {});
    return () => { u1(); u2(); u3(); };
  }, []);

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

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!matched) { setError("Pehle household QR scan ya match karo."); return; }
    const col = collectors.find((c) => c.id === collectorId);
    if (!col) { setError("Active collector select karo."); return; }
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) { setError("Valid weight (kg) daalo."); return; }

    setSaving(true);
    try {
      await createCollectionRecord(user, matched, col, {
        category,
        weight: w,
        date: new Date().toISOString().slice(0, 10),
        notes,
      });
      setSuccess(`Saved! ${matched.name} · ${w} kg (${category})`);
      setQrInput("");
      setMatched(null);
      setWeight("");
      setNotes("");
    } catch (err) {
      setError(err.message || "Could not save pickup.");
    } finally {
      setSaving(false);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const todayRecords = records.filter((r) => r.pickupDate === today);

  return (
    <div>
      <header className="topbar">
        <div>
          <strong>WasteTrust Collector</strong>
          <small>{user.email} · Live Firestore</small>
        </div>
        <button className="logout-btn" onClick={logoutUser}>Sign out</button>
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
          <button type="button" onClick={() => matchQr(qrInput)}>Match</button>
        </div>

        {error && <div className="error-box">{error}</div>}
        {success && <div className="success-box">{success}</div>}

        <form className="form-card" onSubmit={handleSave}>
          {matched ? (
            <div className="matched-box">
              <span>✓ IDENTIFIED · {matched.qrCodeId}</span>
              <strong>{matched.name}</strong>
              <small>{matched.area} · {matched.address}</small>
            </div>
          ) : (
            <div className="empty-box">QR scan ya match karke household select karo.</div>
          )}

          <div>
            <span className="label">Collector</span>
            <select value={collectorId} onChange={(e) => setCollectorId(e.target.value)} required>
              <option value="">Select active collector...</option>
              {collectors.filter((c) => c.status === "Active").map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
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
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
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

          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note..."
          />

          <button className="primary-btn" type="submit" disabled={saving}>
            {saving ? "Saving..." : "✓ Confirm Pickup"}
          </button>
          <p className="hint-text">QR checks household identity only. Weight is manually entered.</p>
        </form>

        <section className="history-card">
          <strong>Today's Pickups ({todayRecords.length})</strong>
          {todayRecords.length === 0 ? (
            <small style={{ color: "#7e8e84" }}>Aaj abhi koi pickup record nahi hua.</small>
          ) : (
            todayRecords.slice(0, 6).map((r) => (
              <div className="history-row" key={r.id}>
                <span><strong>{r.householdName}</strong> · {r.category}</span>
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
