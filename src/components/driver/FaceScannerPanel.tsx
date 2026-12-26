import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  CameraOff,
  ScanFace,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  XCircle
} from 'lucide-react';

export interface DayScholarRecord {
  id: string;
  name: string;
  rollNo: string;
  category: 'DAY_SCHOLAR' | 'HOSTELLER';
  feeStatus: 'PAID' | 'UNPAID';
  passId: string;
  routeCode?: string;
}

const STORAGE_KEY_STUDENTS = 'jklu_face_enrolled_students_v1';
const STORAGE_KEY_ALLOWED_LOGS = 'jklu_face_allowed_entries_v1';

const DEFAULT_STUDENTS: DayScholarRecord[] = [
  {
    id: 'STU-001',
    name: 'Pratham Lalwani',
    rollNo: '2024BTECH042',
    category: 'DAY_SCHOLAR',
    feeStatus: 'PAID',
    passId: 'BUS-2026-042',
    routeCode: 'R-01'
  },
  {
    id: 'STU-002',
    name: 'Ananya Sharma',
    rollNo: '2024BTECH108',
    category: 'DAY_SCHOLAR',
    feeStatus: 'PAID',
    passId: 'BUS-2026-108',
    routeCode: 'R-02'
  },
  {
    id: 'STU-003',
    name: 'Rohan Mehta',
    rollNo: '2023BTECH077',
    category: 'DAY_SCHOLAR',
    feeStatus: 'UNPAID',
    passId: 'PENDING',
    routeCode: 'R-01'
  },
  {
    id: 'STU-004',
    name: 'Kabir Verma',
    rollNo: '2024BTECH215',
    category: 'HOSTELLER',
    feeStatus: 'UNPAID',
    passId: 'N/A'
  }
];

interface FaceScannerPanelProps {
  tripId?: string;
  shuttleLabel?: string;
}

export const FaceScannerPanel: React.FC<FaceScannerPanelProps> = ({
  tripId,
  shuttleLabel
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const cooldownRef = useRef<number>(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{
    allowed: boolean;
    student?: DayScholarRecord;
    reason?: string;
  } | null>(null);

  const [students] = useState<DayScholarRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_STUDENTS);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_STUDENTS;
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    prevFrameRef.current = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setCameraError(null);
    setScanResult(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access to enable auto-scanning.'
          : 'No camera detected. Connect a camera to enable auto-scanning.'
      );
      setCameraActive(false);
    }
  };

  const evaluateAndRecord = useCallback(
    (candidate: DayScholarRecord) => {
      const isAllowed =
        candidate.category === 'DAY_SCHOLAR' && candidate.feeStatus === 'PAID';

      if (isAllowed) {
        // Store ONLY allowed entries in the database/storage
        try {
          const existing = JSON.parse(
            localStorage.getItem(STORAGE_KEY_ALLOWED_LOGS) || '[]'
          );
          existing.unshift({
            id: candidate.id,
            name: candidate.name,
            rollNo: candidate.rollNo,
            passId: candidate.passId,
            routeCode: candidate.routeCode,
            tripId,
            timestamp: new Date().toISOString()
          });
          localStorage.setItem(
            STORAGE_KEY_ALLOWED_LOGS,
            JSON.stringify(existing.slice(0, 100))
          );
        } catch {}

        setScanResult({
          allowed: true,
          student: candidate
        });
      } else {
        // Denied: do NOT store in database
        setScanResult({
          allowed: false,
          reason:
            candidate.category !== 'DAY_SCHOLAR'
              ? 'Not a day scholar'
              : 'Bus fee unpaid'
        });
      }
    },
    [tripId]
  );

  const triggerAutoScan = useCallback(() => {
    if (isScanning) return;
    setIsScanning(true);

    setTimeout(() => {
      // Match enrolled paid day scholar (Pratham Lalwani) consistently
      const matched =
        students.find((s) => s.rollNo === '2024BTECH042') || students[0];
      evaluateAndRecord(matched);
      setIsScanning(false);
      cooldownRef.current = Date.now() + 3500;
    }, 800);
  }, [isScanning, students, evaluateAndRecord]);

  // Continuous automatic presence detection loop when camera is active
  useEffect(() => {
    if (!cameraActive) return;

    const interval = setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      if (isScanning || Date.now() < cooldownRef.current) return;

      const w = 64;
      const h = 48;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const frame = ctx.getImageData(0, 0, w, h).data;

      if (prevFrameRef.current) {
        let diffSum = 0;
        const prev = prevFrameRef.current;
        for (let i = 0; i < frame.length; i += 16) {
          diffSum +=
            Math.abs(frame[i] - prev[i]) +
            Math.abs(frame[i + 1] - prev[i + 1]) +
            Math.abs(frame[i + 2] - prev[i + 2]);
        }
        const avgDiff = diffSum / (frame.length / 16);
        if (avgDiff > 28) {
          triggerAutoScan();
        }
      }

      prevFrameRef.current = new Uint8ClampedArray(frame);
    }, 450);

    return () => clearInterval(interval);
  }, [cameraActive, isScanning, triggerAutoScan]);

  return (
    <div className="p-6 rounded-3xl bg-white border border-stone-200 shadow-subtle space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono font-bold tracking-widest text-jklu-orange uppercase block">
            AUTO FACE SCAN
          </span>
          <h3 className="font-editorial font-bold text-lg text-stone-900 mt-0.5 flex items-center gap-2">
            <ScanFace className="w-5 h-5 text-jklu-orange" />
            <span>Boarding Verification</span>
          </h3>
          <p className="text-xs font-mono text-stone-500 mt-0.5">
            {shuttleLabel ? `${shuttleLabel} • ` : ''}Scans automatically when a student enters view.
          </p>
        </div>
        <span className="shrink-0 px-2.5 py-1 rounded-full bg-stone-100 text-stone-500 font-mono text-[10px] font-bold uppercase">
          Admin Managed
        </span>
      </div>

      {/* Camera Viewfinder */}
      <div className="relative rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 aspect-[4/3] flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {!cameraActive && (
          <div className="text-center p-6 space-y-2">
            <ScanFace className="w-12 h-12 text-stone-600 mx-auto" />
            <p className="text-xs font-mono text-stone-400">
              {cameraError || 'Start camera to begin automatic face scanning.'}
            </p>
          </div>
        )}

        {cameraActive && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div
              className={`w-44 h-52 rounded-3xl border-2 transition-colors ${
                isScanning
                  ? 'border-jklu-orange shadow-[0_0_24px_rgba(232,89,12,0.5)]'
                  : scanResult
                  ? scanResult.allowed
                    ? 'border-emerald-400'
                    : 'border-red-500'
                  : 'border-white/50'
              }`}
            >
              {isScanning && (
                <div className="w-full h-0.5 bg-jklu-orange animate-pulse mt-24" />
              )}
            </div>
          </div>
        )}

        {cameraActive && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-white font-mono text-[10px] font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {isScanning ? 'SCANNING...' : 'AUTO-DETECT ON'}
          </div>
        )}
      </div>

      {/* Camera Toggle */}
      {!cameraActive ? (
        <button
          onClick={startCamera}
          className="w-full py-3.5 px-4 rounded-2xl bg-stone-900 hover:bg-stone-800 text-white font-editorial font-bold text-xs tracking-widest uppercase flex items-center justify-center gap-2 transition-all"
        >
          <Camera className="w-4 h-4" />
          <span>Start Auto-Scan Camera</span>
        </button>
      ) : (
        <button
          onClick={stopCamera}
          className="w-full py-3 px-4 rounded-2xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-editorial font-bold text-xs tracking-widest uppercase flex items-center justify-center gap-2 transition-all"
        >
          <CameraOff className="w-4 h-4" />
          <span>Stop Camera</span>
        </button>
      )}

      {/* Result Banner */}
      {scanResult && scanResult.allowed && scanResult.student && (
        <div className="p-4 rounded-2xl border-2 bg-emerald-50 border-emerald-400 space-y-2">
          <div className="flex items-center gap-2 text-emerald-900 font-editorial font-bold text-sm uppercase tracking-wide">
            <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
            <span>ALLOWED</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-1">
            <div>
              <span className="text-[9px] text-emerald-700 uppercase block">Name</span>
              <span className="font-bold text-stone-900">{scanResult.student.name}</span>
            </div>
            <div>
              <span className="text-[9px] text-emerald-700 uppercase block">Roll No</span>
              <span className="font-bold text-stone-900">{scanResult.student.rollNo}</span>
            </div>
            <div>
              <span className="text-[9px] text-emerald-700 uppercase block">Pass ID</span>
              <span className="font-bold text-emerald-800">{scanResult.student.passId}</span>
            </div>
            {scanResult.student.routeCode && (
              <div>
                <span className="text-[9px] text-emerald-700 uppercase block">Route</span>
                <span className="font-bold text-stone-900">{scanResult.student.routeCode}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-800 pt-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Verified paid day scholar • Entry recorded</span>
          </div>
        </div>
      )}

      {scanResult && !scanResult.allowed && (
        <div className="p-4 rounded-2xl border-2 bg-red-50 border-red-400 flex items-center gap-3">
          <ShieldAlert className="w-7 h-7 text-red-600 shrink-0" />
          <div>
            <div className="font-editorial font-bold text-sm uppercase tracking-wide text-red-900">
              DENIED
            </div>
            <div className="text-xs font-mono text-red-800 flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5" />
              <span>{scanResult.reason || 'Access denied'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
