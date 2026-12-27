import {
  type IChartApi,
  type IPaneApi,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesPrimitive,
  LineSeries,
  type PrimitiveHoveredItem,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import type { DrawTarget } from './plugins/axisLabel';

/** What paints a pane's drawings between its series (the drawings' DrawingLayer). */
export interface GapPainter {
  /** The places of the pane's units (the candles, its indicators), the lowest first. */
  setPlaces(places: readonly number[]): void;
  /** Paints the drawings that stand over `gap` of the pane's units and under the next. */
  drawGap(target: DrawTarget, gap: number): void;
  /** Paints the drawings selected and the one under the pointer, wherever they stand. */
  drawLifted(target: DrawTarget): void;
  /** The pointer is on a drawing, or draws or moves one: no series under it is the hovered one. */
  takesPointer(): boolean;
}

/** What the pointer is near on a pane, for the stack to pick from (pick.ts). */
export interface PanePicker {
  /** The indicators whose lines are within reach there, by id, and how far off each is, in px. */
  lines(pane: IPaneApi<Time>, x: number, y: number): ReadonlyMap<string, number>;
  /** The candles' id, when one is painted right there. */
  candle(pane: IPaneApi<Time>, x: number, y: number): string | null;
}

/** The candles or an indicator on a pane: the series that draw it, the lowest first. */
export interface StackUnit {
  id: string;
  /** Its place in the paint order (core's paintOrder.ts). */
  z: number;
  series: readonly ISeriesApi<SeriesType>[];
}

export interface StackPane {
  /** Null for the price pane, else its indicator's id. */
  key: string | null;
  pane: IPaneApi<Time>;
  units: readonly StackUnit[];
  painter: GapPainter | null;
}

/**
 * One gap of a pane's stack, its front, or its pointer: a clear series, and what paints the
 * drawings at its place. The pointer's paints none.
 */
class GapPrimitive implements ISeriesPrimitive<Time> {
  painter: GapPainter | null = null;
  gap: number | 'front' | 'pointer' = 'pointer';
  /** The indicator whose line the pointer is on, by its id. */
  pick: (x: number, y: number) => string | null = () => null;
  private readonly views: readonly IPrimitivePaneView[] = [
    {
      zOrder: () => 'normal',
      renderer: () => ({
        draw: (t) => {
          if (this.gap === 'front') this.painter?.drawLifted(t);
          else if (this.gap !== 'pointer') this.painter?.drawGap(t, this.gap);
        },
      }),
    },
  ];

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  /**
   * The front of the pane is the library's hovered series while the pointer is on a drawing: it
   * would lift the candle or the line there over the drawing otherwise. While it's on an
   * indicator's line, the pointer's own is, and names the indicator (pick.ts): the library paints
   * the hovered series over all, and the front one would put the drawings lifted over the line.
   * Reported on the 'top' layer, which wins over any series' own hit (Lightweight Charts 5.2.1,
   * hitTestPane).
   */
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const taken = this.painter?.takesPointer() ?? false;
    if (this.gap === 'front') return taken ? { externalId: 'drawing', zOrder: 'top' } : null;
    if (this.gap !== 'pointer' || taken) return null;
    const line = this.pick(x, y);
    return line === null ? null : { externalId: line, zOrder: 'top' };
  }
}

interface Host {
  series: ISeriesApi<'Line'>;
  primitive: GapPrimitive;
}

/**
 * The chart's paint order (docs/SPEC.md §4.46, §6.26): on each pane the candles, its indicators
 * and the drawings in one stack, by their places. Lightweight Charts paints a pane's series in
 * their order, each with what's attached to it, so the drawings hang on clear series of their own
 * between the others: one at the back, one over each unit, and one in front for those lifted. One
 * more, under them all, says which line the pointer is on.
 * (Hung on the candles or on an indicator, they'd be lifted with it when the pointer is on it: the
 * library paints the hovered series, with all that hangs on it, over the rest, as TradingView does
 * its own.) The candles or the indicator selected are lifted over the stack too, under what the
 * pointer is on (§4.52).
 */
export class PaneStack {
  private readonly chart: IChartApi;
  private readonly picker: PanePicker | null;
  private readonly hosts = new Map<string | null, Host[]>();
  private panes: readonly StackPane[] = [];
  /** The indicator under the pointer that's ours to lift: one of several series, or by its line. */
  private lifted: string | null = null;
  /** What the pointer is on: the candles or an indicator, by its id. */
  private pointed: string | null = null;
  /** The candles or the indicator selected, by its id. */
  private selected: string | null = null;

  constructor(chart: IChartApi, picker: PanePicker | null = null) {
    this.chart = chart;
    this.picker = picker;
  }

  /** Brings the clear series and every pane's order in line with its units. */
  sync(panes: readonly StackPane[]): void {
    // A pane that's gone, or an indicator now drawn elsewhere: the library closes a pane when
    // its last series goes.
    const keys = new Set(panes.map((pane) => pane.key));
    for (const [key, hosts] of this.hosts) {
      if (keys.has(key)) continue;
      for (const host of hosts) this.chart.removeSeries(host.series);
      this.hosts.delete(key);
    }
    this.panes = panes;
    for (const { key, pane, units, painter } of panes) {
      const hosts = this.hosts.get(key) ?? [];
      this.hosts.set(key, hosts);
      // An indicator drawn on a pane of its own again, a new one: its clear series follow it.
      while (hosts[0] && hosts[0].series.getPane().paneIndex() !== pane.paneIndex()) {
        const host = hosts.shift();
        if (host) this.chart.removeSeries(host.series);
      }
      // The pointer's, one under them all, one over each, and the front.
      while (hosts.length > units.length + 3) {
        const host = hosts.pop();
        if (host) this.chart.removeSeries(host.series);
      }
      while (hosts.length < units.length + 3) hosts.push(this.addHost(pane));
      hosts.forEach(({ primitive }, i) => {
        primitive.gap = i === 0 ? 'pointer' : i === units.length + 2 ? 'front' : i - 1;
        primitive.painter = painter;
        primitive.pick = (x, y) => this.lineAt(pane, units, x, y);
      });
      painter?.setPlaces(units.map((unit) => unit.z));
    }
    const ids = new Set(panes.flatMap(({ units }) => units.map((unit) => unit.id)));
    if (this.lifted !== null && !ids.has(this.lifted)) this.lifted = null;
    if (this.pointed !== null && !ids.has(this.pointed)) this.pointed = null;
    this.order();
  }

  /**
   * The candles or the indicator under the pointer, by its id, or null for none, or while the
   * pointer is a drawing's: what a right-click there opens the menu of (docs/SPEC.md §4.47).
   */
  hovered(): string | null {
    return this.pointed;
  }

  /**
   * The series under the pointer, as the library tells it, or the indicator whose line it's on, as
   * the pointer's hitTest named it: the indicator is lifted whole, as TradingView lifts a study (the
   * library lifts the one series). One drawn by a single series the library found itself, and the
   * candles, are its own to lift.
   */
  hover(series: ISeriesApi<SeriesType> | null, named: unknown = null): void {
    const units = this.panes.flatMap((pane) => pane.units);
    const unit = units.find(
      ({ id, series: own }) => id === named || (series !== null && own.includes(series)),
    );
    this.pointed = unit?.id ?? null;
    const lifted = unit && (unit.id === named || unit.series.length > 1) ? unit.id : null;
    if (lifted === this.lifted) return;
    this.lifted = lifted;
    this.order();
  }

  /** The candles or an indicator selected, by its id, or none: lifted over its pane's others. */
  select(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.order();
  }

  /** The units and gaps of a pane, bottom first, for the browser tests. */
  debug(): {
    pane: string | null;
    units: { id: string; z: number }[];
    lifted: string | null;
    selected: string | null;
  }[] {
    return this.panes.map(({ key, units }) => {
      const here = (id: string | null) => (units.some((unit) => unit.id === id) ? id : null);
      return {
        pane: key,
        units: units.map(({ id, z }) => ({ id, z })),
        lifted: here(this.lifted),
        selected: here(this.selected),
      };
    });
  }

  /**
   * The indicator whose line the pointer is on: the nearest, the one in front of two as near. A
   * candle painted there covers the lines behind it; the selected one is in front of them all.
   */
  private lineAt(
    pane: IPaneApi<Time>,
    units: readonly StackUnit[],
    x: number,
    y: number,
  ): string | null {
    const lines = this.picker?.lines(pane, x, y);
    if (!lines || lines.size === 0) return null;
    const front = units.map((unit) => unit.id).reverse();
    front.sort((a, b) => Number(b === this.selected) - Number(a === this.selected));
    const candle = front.indexOf(this.picker?.candle(pane, x, y) ?? '');
    let best: string | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const id of candle < 0 ? front : front.slice(0, candle)) {
      const away = lines.get(id) ?? Number.POSITIVE_INFINITY;
      if (away < least) [best, least] = [id, away];
    }
    return best;
  }

  private addHost(pane: IPaneApi<Time>): Host {
    const primitive = new GapPrimitive();
    const series = pane.addSeries(LineSeries, {
      visible: false,
      priceScaleId: '',
      lastValueVisible: false,
      priceLineVisible: false,
      crosshairMarkerVisible: false,
    });
    series.attachPrimitive(primitive);
    return { series, primitive };
  }

  private order(): void {
    for (const { key, pane, units } of this.panes) {
      const hosts = this.hosts.get(key) ?? [];
      const lifted = units.find((unit) => unit.id === this.lifted);
      const selected = units.find((unit) => unit.id === this.selected && unit !== lifted);
      const wanted: ISeriesApi<SeriesType>[] = hosts.slice(0, 2).map((host) => host.series);
      units.forEach((unit, i) => {
        if (unit !== lifted && unit !== selected) wanted.push(...unit.series);
        const host = hosts[i + 2];
        if (host) wanted.push(host.series);
      });
      if (selected) wanted.push(...selected.series);
      const front = hosts[units.length + 2];
      if (front) wanted.push(front.series);
      if (lifted) wanted.push(...lifted.series);
      const known = new Set(wanted);
      const now = [...pane.getSeries()] as ISeriesApi<SeriesType>[];
      // What isn't in the stack goes under it all: the price pane's clear series, whose format
      // the price axis then writes in (a scale takes its lowest series').
      const target = [...now.filter((series) => !known.has(series)), ...wanted];
      target.forEach((series, i) => {
        if (now[i] === series) return;
        series.setSeriesOrder(i);
        now.splice(now.indexOf(series), 1);
        now.splice(i, 0, series);
      });
    }
  }
}
