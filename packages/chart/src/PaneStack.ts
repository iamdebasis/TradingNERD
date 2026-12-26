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
  /**
   * Paints the drawings that stand over `gap` of the pane's units; with `last`, those over them
   * all, then the drawings selected and the one under the pointer, wherever they stand.
   */
  drawGap(target: DrawTarget, gap: number, last: boolean): void;
  /** The pointer is on a drawing, or draws or moves one: no series under it is the hovered one. */
  takesPointer(): boolean;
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

/** One gap of a pane's stack: a clear series, and what paints the drawings at its place. */
class GapPrimitive implements ISeriesPrimitive<Time> {
  painter: GapPainter | null = null;
  gap = 0;
  last = false;
  private readonly views: readonly IPrimitivePaneView[] = [
    {
      zOrder: () => 'normal',
      renderer: () => ({ draw: (t) => this.painter?.drawGap(t, this.gap, this.last) }),
    },
  ];

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }

  /**
   * The front of the pane is the library's hovered series while the pointer is on a drawing: it
   * would lift the candle or the line there over the drawing otherwise. Reported on the 'top'
   * layer, which wins over any series' own hit (Lightweight Charts 5.2.1, hitTestPane).
   */
  hitTest(): PrimitiveHoveredItem | null {
    return this.last && this.painter?.takesPointer()
      ? { externalId: 'drawing', zOrder: 'top' }
      : null;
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
 * between the others: one at the back, and one over each unit. (Hung on the candles or on an
 * indicator, they'd be lifted with it when the pointer is on it: the library paints the hovered
 * series, with all that hangs on it, over the rest, as TradingView does its own.)
 */
export class PaneStack {
  private readonly chart: IChartApi;
  private readonly hosts = new Map<string | null, Host[]>();
  private panes: readonly StackPane[] = [];
  /** The indicator under the pointer, drawn by several series: all of them are lifted. */
  private lifted: string | null = null;
  /** What the pointer is on: the candles or an indicator, by its id. */
  private pointed: string | null = null;

  constructor(chart: IChartApi) {
    this.chart = chart;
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
      while (hosts.length > units.length + 1) {
        const host = hosts.pop();
        if (host) this.chart.removeSeries(host.series);
      }
      while (hosts.length < units.length + 1) hosts.push(this.addHost(pane));
      hosts.forEach(({ primitive }, gap) => {
        primitive.gap = gap;
        primitive.last = gap === units.length;
        primitive.painter = painter;
      });
      painter?.setPlaces(units.map((unit) => unit.z));
    }
    if (this.lifted !== null && !this.several(this.lifted)) this.lifted = null;
    if (!panes.some(({ units }) => units.some((unit) => unit.id === this.pointed))) {
      this.pointed = null;
    }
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
   * The series under the pointer, as the library tells it: the indicator it's of is lifted whole,
   * as TradingView lifts a study (the library lifts the one line). One drawn by a single series,
   * and the candles, are the library's own to lift.
   */
  hover(series: ISeriesApi<SeriesType> | null): void {
    const unit = series
      ? this.panes.flatMap((pane) => pane.units).find((item) => item.series.includes(series))
      : undefined;
    this.pointed = unit?.id ?? null;
    const lifted = unit && unit.series.length > 1 ? unit.id : null;
    if (lifted === this.lifted) return;
    this.lifted = lifted;
    this.order();
  }

  /** The units and gaps of a pane, bottom first, for the browser tests. */
  debug(): { pane: string | null; units: { id: string; z: number }[]; lifted: string | null }[] {
    return this.panes.map(({ key, units }) => ({
      pane: key,
      units: units.map(({ id, z }) => ({ id, z })),
      lifted: units.some((unit) => unit.id === this.lifted) ? this.lifted : null,
    }));
  }

  private several(id: string): boolean {
    return this.panes.some((pane) =>
      pane.units.some((unit) => unit.id === id && unit.series.length > 1),
    );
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
      const wanted: ISeriesApi<SeriesType>[] = hosts.slice(0, 1).map((host) => host.series);
      units.forEach((unit, i) => {
        if (unit !== lifted) wanted.push(...unit.series);
        const host = hosts[i + 1];
        if (host) wanted.push(host.series);
      });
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
