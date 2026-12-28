import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";

export default function QrScannerModal({ onScanSuccess, onClose }) {
  const [error, setError] = useState("");
  const scannerRef = useRef(null);
  const regionId = "wt-qr-reader";

  useEffect(() => {
    const html5QrCode = new Html5Qrcode(regionId);
    scannerRef.current = html5QrCode;

    html5QrCode
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          html5QrCode
            .stop()
            .then(() => onScanSuccess(decodedText.trim()))
            .catch(() => onScanSuccess(decodedText.trim()));
        },
        () => {}
      )
      .catch(() => {
        setError(
          "Camera permission denied ya camera available nahi hai. Manual QR ID type/paste karke match kar sakte ho."
        );
      });

    return () => {
      if (scannerRef.current?.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, [onScanSuccess]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section className="modal-card">
        <div className="modal-head">
          <div>
            <span className="eyebrow">COLLECTOR QR SCANNER</span>
            <h2>Scan Household QR</h2>
            <p>Camera ko household ke QR code pe point karo.</p>
          </div>
          <button className="close-btn" onClick={onClose}>×</button>
        </div>
        <div id={regionId} className="qr-box" />
        {error && <div className="error-box">{error}</div>}
        <p className="hint-text">
          QR scan sirf household identity verify karta hai; weight manually enter hota hai.
        </p>
        <button type="button" className="secondary-btn" onClick={onClose}>
          Close camera
        </button>
      </section>
    </div>
  );
}
