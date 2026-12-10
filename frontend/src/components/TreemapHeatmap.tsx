import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";

export interface TreemapItem {
  id: string;
  label: string;
  group: string;
  value: number; // Determines tile area
  changePct: number; // Determines tile color
  primaryText?: string; // e.g. formatted PnL
  subtitle?: string; // e.g. "50 qty · LTP ₹1,296"
  tooltipRows?: { label: string; value: string; tone?: "pos" | "neg" | "neutral" }[];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LayoutNode<T> {
  item: T;
  rect: Rect;
}

interface TreemapHeatmapProps {
  items: TreemapItem[];
  height?: number;
  emptyText?: string;
  hintText?: string;
  colorScale?: "day" | "overall";
}

/**
 * TradingView-inspired color ramp based on percentage change.
 */
function getTileColors(
  pct: number,
  colorScale: "day" | "overall" = "day"
): { bg: string; hoverBorder: string } {
  const [t1, t2, t3, t4] =
    colorScale === "overall" ? [0.5, 5, 12, 20] : [0.05, 1, 3, 6];

  if (pct >= t4) return { bg: "#089981", hoverBorder: "#6ee7b7" };
  if (pct >= t3) return { bg: "#0d7c5f", hoverBorder: "#6ee7b7" };
  if (pct >= t2) return { bg: "#135d47", hoverBorder: "#34d399" };
  if (pct > t1) return { bg: "#144235", hoverBorder: "#34d399" };
  if (pct <= -t4) return { bg: "#f23645", hoverBorder: "#fda4af" };
  if (pct <= -t3) return { bg: "#b92432", hoverBorder: "#fda4af" };
  if (pct <= -t2) return { bg: "#83202a", hoverBorder: "#fb7185" };
  if (pct < -t1) return { bg: "#571c24", hoverBorder: "#fb7185" };
  return { bg: "#2a2e39", hoverBorder: "#94a3b8" };
}

/**
 * Bruls-Huizing-van Wijk squarified treemap layout.
 */
function squarify<T extends { weight: number }>(items: T[], rect: Rect): LayoutNode<T>[] {
  if (items.length === 0 || rect.w <= 0 || rect.h <= 0) return [];

  const sorted = [...items].sort((a, b) => b.weight - a.weight);
  const totalWeight = sorted.reduce((s, d) => s + d.weight, 0);
  if (totalWeight <= 0) return [];

  const totalArea = rect.w * rect.h;
  const scaled = sorted.map((d) => ({
    item: d,
    area: Math.max(1e-6, (d.weight / totalWeight) * totalArea),
  }));

  const result: LayoutNode<T>[] = [];

  function worstRatio(rowAreas: number[], sideLen: number): number {
    if (rowAreas.length === 0 || sideLen <= 0) return Infinity;
    let sum = 0;
    let minA = Infinity;
    let maxA = 0;
    for (const a of rowAreas) {
      sum += a;
      if (a < minA) minA = a;
      if (a > maxA) maxA = a;
    }
    const s2 = sideLen * sideLen;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
  }

  function layoutRow(
    row: { item: T; area: number }[],
    box: Rect
  ): Rect {
    const rowSum = row.reduce((s, r) => s + r.area, 0);
    const horizontal = box.w >= box.h;
    if (horizontal) {
      const stripW = box.h > 0 ? rowSum / box.h : 0;
      let cy = box.y;
      for (const r of row) {
        const rh = stripW > 0 ? r.area / stripW : 0;
        result.push({
          item: r.item,
          rect: { x: box.x, y: cy, w: stripW, h: rh },
        });
        cy += rh;
      }
      return { x: box.x + stripW, y: box.y, w: Math.max(0, box.w - stripW), h: box.h };
    } else {
      const stripH = box.w > 0 ? rowSum / box.w : 0;
      let cx = box.x;
      for (const r of row) {
        const rw = stripH > 0 ? r.area / stripH : 0;
        result.push({
          item: r.item,
          rect: { x: cx, y: box.y, w: rw, h: stripH },
        });
        cx += rw;
      }
      return { x: box.x, y: box.y + stripH, w: box.w, h: Math.max(0, box.h - stripH) };
    }
  }

  let remaining = [...scaled];
  let currentBox = { ...rect };
  let currentRow: { item: T; area: number }[] = [];

  while (remaining.length > 0) {
    const shortSide = Math.min(currentBox.w, currentBox.h);
    const next = remaining[0];
    const currentAreas = currentRow.map((r) => r.area);
    const nextAreas = [...currentAreas, next.area];

    if (
      currentRow.length === 0 ||
      worstRatio(nextAreas, shortSide) <= worstRatio(currentAreas, shortSide)
    ) {
      currentRow.push(next);
      remaining.shift();
    } else {
      currentBox = layoutRow(currentRow, currentBox);
      currentRow = [];
    }
  }

  if (currentRow.length > 0) {
    layoutRow(currentRow, currentBox);
  }

  return result;
}

const LEGEND_STEPS_BY_SCALE = {
  day: [
    { label: "-6%", bg: "#f23645" },
    { label: "-3%", bg: "#b92432" },
    { label: "-1%", bg: "#83202a" },
    { label: "0%", bg: "#2a2e39" },
    { label: "+1%", bg: "#135d47" },
    { label: "+3%", bg: "#0d7c5f" },
    { label: "+6%", bg: "#089981" },
  ],
  overall: [
    { label: "-20%", bg: "#f23645" },
    { label: "-12%", bg: "#b92432" },
    { label: "-5%", bg: "#83202a" },
    { label: "0%", bg: "#2a2e39" },
    { label: "+5%", bg: "#135d47" },
    { label: "+12%", bg: "#0d7c5f" },
    { label: "+20%", bg: "#089981" },
  ],
} as const;

export function TreemapHeatmap({
  items,
  height = 500,
  emptyText = "No items to display.",
  hintText,
  colorScale = "day",
}: TreemapHeatmapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: height });
  const [zoomedGroup, setZoomedGroup] = useState<string | null>(null);
  const [hovered, setHovered] = useState<{
    item: TreemapItem;
    clientX: number;
    clientY: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSize({ w: rect.width, h: height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);

  // Reset zoom if zoomed group no longer exists
  useEffect(() => {
    if (zoomedGroup && !items.some((i) => i.group === zoomedGroup)) {
      setZoomedGroup(null);
    }
  }, [items, zoomedGroup]);

  const groups = useMemo(() => {
    const map = new Map<string, TreemapItem[]>();
    for (const item of items) {
      const g = item.group || "Other";
      const list = map.get(g) ?? [];
      list.push(item);
      map.set(g, list);
    }
    return Array.from(map.entries()).map(([name, groupItems]) => {
      const weight = groupItems.reduce((s, i) => s + Math.max(i.value, 1), 0);
      return { name, items: groupItems, weight };
    });
  }, [items]);

  const showGroupHeaders = groups.length > 1 && zoomedGroup === null;

  const layout = useMemo(() => {
    if (size.w <= 0 || size.h <= 0 || items.length === 0) {
      return { groupBoxes: [] as { name: string; rect: Rect; headerH: number }[], tiles: [] as LayoutNode<TreemapItem & { weight: number }>[] };
    }

    if (zoomedGroup !== null || groups.length <= 1) {
      const targetItems =
        zoomedGroup !== null
          ? items.filter((i) => i.group === zoomedGroup)
          : items;
      const weighted = targetItems.map((i) => ({ ...i, weight: Math.max(i.value, 1) }));
      const tiles = squarify(weighted, { x: 0, y: 0, w: size.w, h: size.h });
      return { groupBoxes: [], tiles };
    }

    // Hierarchical: squarify groups first, then items inside each group
    const groupLayouts = squarify(groups, { x: 0, y: 0, w: size.w, h: size.h });
    const groupBoxes: { name: string; rect: Rect; headerH: number }[] = [];
    const tiles: LayoutNode<TreemapItem & { weight: number }>[] = [];

    for (const gl of groupLayouts) {
      const { x, y, w, h } = gl.rect;
      const headerH = w >= 64 && h >= 44 ? 22 : 0;
      groupBoxes.push({ name: gl.item.name, rect: gl.rect, headerH });

      const innerRect: Rect = {
        x: x + 1,
        y: y + headerH,
        w: Math.max(0, w - 2),
        h: Math.max(0, h - headerH - 1),
      };
      const weighted = gl.item.items.map((i) => ({ ...i, weight: Math.max(i.value, 1) }));
      const childTiles = squarify(weighted, innerRect);
      tiles.push(...childTiles);
    }

    return { groupBoxes, tiles };
  }, [size, items, groups, zoomedGroup]);

  if (items.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500">{emptyText}</div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Top bar: breadcrumb when zoomed + color legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          {zoomedGroup ? (
            <button
              type="button"
              onClick={() => setZoomedGroup(null)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 font-medium text-slate-200 transition hover:bg-slate-700"
            >
              <ArrowLeft className="h-3 w-3" />
              All Groups
              <span className="text-slate-400">/ {zoomedGroup}</span>
            </button>
          ) : (
            <span className="text-slate-400">
              {showGroupHeaders
                ? "Click a group header to zoom in · Hover any tile for details"
                : hintText ?? "Sized by value · Colored by % change"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {LEGEND_STEPS_BY_SCALE[colorScale].map((step) => (
            <div key={step.label} className="flex flex-col items-center gap-0.5">
              <span
                className="h-2.5 w-6 rounded-[2px]"
                style={{ backgroundColor: step.bg }}
              />
              <span className="text-[9px] text-slate-400">{step.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Treemap Canvas */}
      <div
        ref={containerRef}
        style={{ height: `${height}px` }}
        className="relative w-full overflow-hidden rounded-lg border border-slate-800 bg-[#0b0e14] select-none"
        onMouseLeave={() => setHovered(null)}
      >
        {/* Group frames & headers */}
        {layout.groupBoxes.map((gb) => (
          <div
            key={gb.name}
            style={{
              left: `${gb.rect.x}px`,
              top: `${gb.rect.y}px`,
              width: `${gb.rect.w}px`,
              height: `${gb.rect.h}px`,
            }}
            className="pointer-events-none absolute border border-[#0b0e14] bg-[#111621]"
          >
            {gb.headerH > 0 && (
              <button
                type="button"
                onClick={() => setZoomedGroup(gb.name)}
                className="pointer-events-auto flex h-[22px] w-full items-center gap-0.5 truncate bg-[#131722] px-1.5 text-left text-[11px] font-semibold tracking-tight text-slate-200 transition hover:bg-[#1e2433] hover:text-white"
              >
                <span className="truncate">{gb.name}</span>
                <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
              </button>
            )}
          </div>
        ))}

        {/* Leaf tiles */}
        {layout.tiles.map(({ item, rect }) => {
          const { bg, hoverBorder } = getTileColors(item.changePct, colorScale);
          const isHovered = hovered?.item.id === item.id;
          const minDim = Math.min(rect.w, rect.h);

          // Determine adaptive typography based on tile dimensions
          const showSymbol = rect.w >= 34 && rect.h >= 20;
          const showPct = rect.w >= 46 && rect.h >= 38;
          const showPrimary = rect.w >= 95 && rect.h >= 68 && Boolean(item.primaryText);
          const showSubtitle = rect.w >= 135 && rect.h >= 96 && Boolean(item.subtitle);

          const symbolFontPx = Math.max(
            9,
            Math.min(22, Math.floor(minDim * 0.19), Math.floor(rect.w / Math.max(4, item.label.length * 0.72)))
          );
          const pctFontPx = Math.max(9, Math.min(15, Math.floor(symbolFontPx * 0.78)));

          const sign = item.changePct >= 0 ? "+" : "";

          return (
            <div
              key={item.id}
              style={{
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.w}px`,
                height: `${rect.h}px`,
                backgroundColor: bg,
                borderColor: isHovered ? hoverBorder : "#0b0e14",
                zIndex: isHovered ? 20 : 1,
              }}
              onMouseMove={(e) =>
                setHovered({
                  item,
                  clientX: e.clientX,
                  clientY: e.clientY,
                })
              }
              className="absolute flex flex-col items-center justify-center overflow-hidden border px-1 text-center transition-[filter,border-color] duration-100 hover:brightness-110"
            >
              {showSymbol && (
                <div
                  style={{ fontSize: `${symbolFontPx}px`, lineHeight: 1.12 }}
                  className="max-w-full truncate font-bold tracking-tight text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                >
                  {item.label}
                </div>
              )}
              {showPct && (
                <div
                  style={{ fontSize: `${pctFontPx}px`, lineHeight: 1.2 }}
                  className="mt-0.5 max-w-full truncate font-semibold text-white/95 drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]"
                >
                  {sign}
                  {item.changePct.toFixed(2)}%
                </div>
              )}
              {showPrimary && (
                <div className="mt-1 max-w-full truncate text-[11px] font-semibold text-white/90">
                  {item.primaryText}
                </div>
              )}
              {showSubtitle && (
                <div className="mt-0.5 max-w-full truncate text-[10px] text-white/75">
                  {item.subtitle}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Floating Hover Tooltip */}
      {hovered && (
        <div
          style={{
            left: `${Math.min(window.innerWidth - 250, hovered.clientX + 14)}px`,
            top: `${Math.min(window.innerHeight - 190, hovered.clientY + 14)}px`,
          }}
          className="pointer-events-none fixed z-50 w-56 rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs shadow-2xl backdrop-blur"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
            <span className="truncate font-bold text-white">{hovered.item.label}</span>
            <span
              className={`shrink-0 font-bold ${
                hovered.item.changePct >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {hovered.item.changePct >= 0 ? "+" : ""}
              {hovered.item.changePct.toFixed(2)}%
            </span>
          </div>
          {hovered.item.subtitle && (
            <div className="mt-1 text-[10px] text-slate-400">{hovered.item.subtitle}</div>
          )}
          {hovered.item.tooltipRows && hovered.item.tooltipRows.length > 0 && (
            <div className="mt-2 space-y-1">
              {hovered.item.tooltipRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">{row.label}</span>
                  <span
                    className={`font-medium ${
                      row.tone === "pos"
                        ? "text-emerald-400"
                        : row.tone === "neg"
                          ? "text-rose-400"
                          : "text-slate-200"
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
