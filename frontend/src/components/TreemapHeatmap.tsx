import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { formatPct } from "../utils/format";

export interface TreemapItem {
  id: string;
  label: string;
  group: string;
  value: number; // Determines tile area
  changePct: number; // Determines tile color
  primaryText?: string; // e.g. formatted PnL
  subtitle?: string; // e.g. "50 shares, ₹64,825"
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

/** Upper bounds (%) of the flat, weak, medium and strong steps; colours are the --heat-* variables. */
const STEPS = { day: [0.05, 1, 3, 6], overall: [0.5, 5, 12, 20] } as const;

function tileColor(pct: number, colorScale: "day" | "overall"): string {
  const level = STEPS[colorScale].filter((limit) => Math.abs(pct) >= limit).length;
  if (level === 0) return "var(--heat-0)";
  return `var(--heat-${pct > 0 ? "g" : "r"}${level})`;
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

export function TreemapHeatmap({
  items,
  height = 500,
  emptyText = "No items to display.",
  hintText,
  colorScale = "day",
}: TreemapHeatmapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const legend = [-STEPS[colorScale][3], -STEPS[colorScale][2], -STEPS[colorScale][1], 0, STEPS[colorScale][1], STEPS[colorScale][2], STEPS[colorScale][3]];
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
      <div className="py-10 text-center text-xs text-soft">{emptyText}</div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Top bar: breadcrumb when zoomed + color legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-2">
          {zoomedGroup ? (
            <button
              type="button"
              onClick={() => setZoomedGroup(null)}
              className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-1 font-medium"
            >
              <ArrowLeft className="h-3 w-3" />
              All Groups
              <span className="text-soft">/ {zoomedGroup}</span>
            </button>
          ) : (
            <span className="text-soft">
              {showGroupHeaders
                ? "Click a group name to zoom in"
                : hintText ?? "Hover or tap a tile for details"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1" aria-hidden>
          {legend.map((pct) => (
            <div key={pct} className="flex flex-col items-center gap-0.5">
              <span className="h-2.5 w-7 rounded-[3px]" style={{ backgroundColor: tileColor(pct, colorScale) }} />
              <span className="text-xs text-soft">{formatPct(pct, 0)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Treemap Canvas */}
      <div
        ref={containerRef}
        style={{ height: `${height}px` }}
        className="relative w-full overflow-hidden rounded-xl bg-card select-none"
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
            className="pointer-events-none absolute border border-card bg-card"
          >
            {gb.headerH > 0 && (
              <button
                type="button"
                onClick={() => setZoomedGroup(gb.name)}
                className="pointer-events-auto flex h-[22px] w-full items-center gap-0.5 truncate bg-raised px-1.5 text-left text-xs font-semibold tracking-tight text-ink transition hover:underline"
              >
                <span className="truncate">{gb.name}</span>
                <ChevronRight className="h-3 w-3 shrink-0 text-soft" />
              </button>
            )}
          </div>
        ))}

        {/* Leaf tiles */}
        {layout.tiles.map(({ item, rect }) => {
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

          return (
            <div
              key={item.id}
              style={{
                left: `${rect.x}px`,
                top: `${rect.y}px`,
                width: `${rect.w}px`,
                height: `${rect.h}px`,
                backgroundColor: tileColor(item.changePct, colorScale),
                borderColor: isHovered ? "var(--color-ink)" : "var(--color-card)",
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
                  className="max-w-full truncate font-bold tracking-tight text-white"
                >
                  {item.label}
                </div>
              )}
              {showPct && (
                <div
                  style={{ fontSize: `${pctFontPx}px`, lineHeight: 1.2 }}
                  className="mt-0.5 max-w-full truncate font-semibold text-white"
                >
                  {item.changePct > 0 ? "▲ " : item.changePct < 0 ? "▼ " : ""}
                  {formatPct(item.changePct)}
                </div>
              )}
              {showPrimary && (
                <div className="mt-1 max-w-full truncate text-xs font-semibold text-white">
                  {item.primaryText}
                </div>
              )}
              {showSubtitle && (
                <div className="mt-0.5 max-w-full truncate text-xs text-white">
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
          className="pointer-events-none fixed z-50 w-56 rounded-xl bg-raised p-3 text-sm shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-soft/40 pb-1.5">
            <span className="truncate font-bold">{hovered.item.label}</span>
            <span
              className={`shrink-0 font-bold ${
                hovered.item.changePct >= 0 ? "text-gain" : "text-loss"
              }`}
            >
              {formatPct(hovered.item.changePct)}
            </span>
          </div>
          {hovered.item.subtitle && (
            <div className="mt-1 text-xs text-soft">{hovered.item.subtitle}</div>
          )}
          {hovered.item.tooltipRows && hovered.item.tooltipRows.length > 0 && (
            <div className="mt-2 space-y-1">
              {hovered.item.tooltipRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-soft">{row.label}</span>
                  <span
                    className={`font-medium ${
                      row.tone === "pos"
                        ? "text-gain"
                        : row.tone === "neg"
                          ? "text-loss"
                          : "text-ink"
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
