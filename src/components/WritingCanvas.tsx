import { useCallback, useEffect, useRef, useState } from "react";
import { Eraser, Undo2 } from "lucide-react";

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  points: Point[];
  width: number;
}

interface WritingCanvasProps {
  character: string;
  guideType: "box" | "ruled";
  memoryMode?: boolean;
  revealedInMemory?: boolean;
  onStrokeCountChange?: (count: number) => void;
}

export function WritingCanvas({
  character,
  guideType,
  memoryMode = false,
  revealedInMemory = false,
  onStrokeCountChange,
}: WritingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);
  const [showGuide, setShowGuide] = useState(true);
  const [penSize, setPenSize] = useState<"fine" | "brush">("brush");

  const strokeWidth = penSize === "brush" ? 7 : 3.5;
  const effectiveShowGuide = memoryMode ? revealedInMemory : showGuide;

  // Reset canvas strokes when switching character or toggling memory mode
  useEffect(() => {
    setStrokes([]);
    currentStrokeRef.current = null;
    isDrawingRef.current = false;
  }, [character, memoryMode]);

  useEffect(() => {
    onStrokeCountChange?.(strokes.length);
  }, [strokes.length, onStrokeCountChange]);

  const redraw = useCallback(
    (allStrokes: Stroke[], activeStroke: Stroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;

      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Background paper tint
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);

      // Draw structural guides
      ctx.save();
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 1;

      if (guideType === "box") {
        // Tianzige / Genkō yōshi calligraphy grid
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(width / 2, 16);
        ctx.lineTo(width / 2, height - 16);
        ctx.moveTo(16, height / 2);
        ctx.lineTo(width - 16, height - 16);
        ctx.stroke();

        ctx.strokeStyle = "#F1F5F9";
        ctx.beginPath();
        ctx.moveTo(16, 16);
        ctx.lineTo(width - 16, height - 16);
        ctx.moveTo(width - 16, 16);
        ctx.lineTo(16, height - 16);
        ctx.stroke();
      } else {
        // Ruled cap-height, x-height, baseline, and descender guide
        const capY = height * 0.24;
        const midY = height * 0.46;
        const baseY = height * 0.76;
        const descY = height * 0.89;

        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(20, capY);
        ctx.lineTo(width - 20, capY);
        ctx.moveTo(20, midY);
        ctx.lineTo(width - 20, midY);
        ctx.moveTo(20, descY);
        ctx.lineTo(width - 20, descY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeStyle = "#CBD5E1";
        ctx.beginPath();
        ctx.moveTo(20, baseY);
        ctx.lineTo(width - 20, baseY);
        ctx.stroke();
      }
      ctx.restore();

      // Faint tracing template character
      if (effectiveShowGuide) {
        ctx.save();
        ctx.fillStyle = memoryMode
          ? "rgba(29, 78, 216, 0.24)"
          : "rgba(148, 163, 184, 0.24)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const fontSize = Math.min(width, height) * 0.62;
        ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", "Noto Sans", system-ui, sans-serif`;
        ctx.fillText(character, width / 2, height * 0.52);
        ctx.restore();
      }

      // Draw user ink strokes
      const drawStroke = (stroke: Stroke) => {
        if (stroke.points.length === 0) return;
        ctx.save();
        ctx.strokeStyle = "#0F172A";
        ctx.fillStyle = "#0F172A";
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = stroke.width;

        if (stroke.points.length === 1) {
          ctx.beginPath();
          ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          return;
        }

        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length - 1; i++) {
          const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
          const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
        }
        const last = stroke.points[stroke.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
        ctx.restore();
      };

      for (const s of allStrokes) {
        drawStroke(s);
      }
      if (activeStroke) {
        drawStroke(activeStroke);
      }
    },
    [character, guideType, effectiveShowGuide, memoryMode]
  );

  useEffect(() => {
    redraw(strokes, currentStrokeRef.current);
  }, [strokes, redraw]);

  useEffect(() => {
    const handleResize = () => redraw(strokes, currentStrokeRef.current);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [strokes, redraw]);

  const getRelativePoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getRelativePoint(e);
    const nextStroke: Stroke = { points: [pt], width: strokeWidth };
    currentStrokeRef.current = nextStroke;
    redraw(strokes, nextStroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    const pt = getRelativePoint(e);
    currentStrokeRef.current.points.push(pt);
    redraw(strokes, currentStrokeRef.current);
  };

  const finishStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const finished = currentStrokeRef.current;
    currentStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      setStrokes((prev) => [...prev, finished]);
    }
  };

  const handleUndo = () => {
    setStrokes((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setStrokes([]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {memoryMode ? (
            <span className="text-xs font-medium text-blue-700">
              {revealedInMemory
                ? "Comparing with model character"
                : "Memory test — guide hidden"}
            </span>
          ) : (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showGuide}
                onChange={(e) => setShowGuide(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>Show tracing guide</span>
            </label>
          )}

          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPenSize("fine")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                penSize === "fine"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Fine pen
            </button>
            <button
              type="button"
              onClick={() => setPenSize("brush")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                penSize === "brush"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Brush
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-slate-500 tabular-nums mr-1">
            {strokes.length} {strokes.length === 1 ? "stroke" : "strokes"}
          </span>
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-white">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          aria-label={`Writing practice pad for ${character}`}
          className="w-full h-[320px] sm:h-[360px] touch-none cursor-crosshair block"
        />
      </div>
    </div>
  );
}
