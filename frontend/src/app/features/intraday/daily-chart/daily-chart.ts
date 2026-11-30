import { formatDate } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  signal,
  viewChild,
} from '@angular/core';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  type ChartConfiguration,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import type { DailySummary } from '../../../core/models/daily-summary';

// Register only what we use, so the rest of Chart.js is tree-shaken out.
Chart.register(
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
);

/**
 * Price trend (low/high daily averages) with daily volume as a separate,
 * aligned chart below - two measures on different scales never share an axis.
 * Colors come from CSS custom properties so light/dark themes stay in CSS.
 */
@Component({
  selector: 'app-daily-chart',
  templateUrl: './daily-chart.html',
  styleUrl: './daily-chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DailyChart {
  readonly symbol = input.required<string>();
  readonly days = input.required<readonly DailySummary[]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly locale = inject(LOCALE_ID);
  private readonly priceCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('priceCanvas');
  private readonly volumeCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('volumeCanvas');

  /** Bumps when the OS color scheme changes, so charts re-read theme colors. */
  private readonly colorScheme = signal(0);

  protected readonly title = computed(() => {
    const days = this.days();
    const first = days[0]?.day;
    const last = days.at(-1)?.day;
    return first && last
      ? `${this.symbol()} trend from ${this.formatDay(first, 'mediumDate')} to ${this.formatDay(last, 'mediumDate')}`
      : this.symbol();
  });

  protected readonly summary = computed(() => {
    const days = this.days();
    return `Line chart of ${this.symbol()} daily low and high average prices, and a bar chart of daily volume, across ${days.length} trading days. The same data is available in the table view.`;
  });

  constructor() {
    this.watchColorScheme();

    afterRenderEffect((onCleanup) => {
      this.colorScheme();
      const days = this.days();
      const theme = this.readTheme();
      const labels = days.map((d) => this.formatDay(d.day, 'MMM d'));

      const price = new Chart(
        this.priceCanvas().nativeElement,
        this.priceConfig(days, labels, theme),
      );
      const volume = new Chart(
        this.volumeCanvas().nativeElement,
        this.volumeConfig(days, labels, theme),
      );
      onCleanup(() => {
        price.destroy();
        volume.destroy();
      });
    });
  }

  private priceConfig(
    days: readonly DailySummary[],
    labels: string[],
    t: Theme,
  ): ChartConfiguration<'line'> {
    const line = (color: string) => ({
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      pointRadius: 4,
      pointHoverRadius: POINT_HOVER_RADIUS,
      pointBorderColor: t.surface,
      pointBorderWidth: POINT_BORDER_WIDTH,
    });
    return {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'High average', data: days.map((d) => d.highAverage), ...line(t.series1) },
          { label: 'Low average', data: days.map((d) => d.lowAverage), ...line(t.series2) },
        ],
      },
      options: {
        ...baseOptions(t),
        plugins: {
          legend: legendOptions(t),
          tooltip: {
            ...tooltipOptions(t),
            callbacks: {
              label: (ctx) => ` ${ctx.dataset.label}: ${formatNumber(ctx.parsed.y ?? 0, 4)}`,
            },
          },
        },
        scales: {
          x: axis(t, false),
          y: {
            ...axis(t, true),
            title: { display: true, text: 'Price per share', color: t.textSecondary },
          },
        },
      },
    };
  }

  private volumeConfig(
    days: readonly DailySummary[],
    labels: string[],
    t: Theme,
  ): ChartConfiguration<'bar'> {
    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Volume',
            data: days.map((d) => d.volume),
            backgroundColor: t.series3,
            hoverBackgroundColor: t.series3,
            borderRadius: { topLeft: 4, topRight: 4 },
            borderSkipped: 'bottom',
            maxBarThickness: 24,
          },
        ],
      },
      options: {
        ...baseOptions(t),
        // Chart.js pads line charts so hovered points aren't clipped; match it so both plots align.
        layout: { padding: { right: POINT_HOVER_RADIUS + POINT_BORDER_WIDTH } },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltipOptions(t),
            callbacks: { label: (ctx) => ` Volume: ${formatNumber(ctx.parsed.y ?? 0, 0)}` },
          },
        },
        scales: {
          x: axis(t, false),
          y: {
            ...axis(t, true),
            title: { display: true, text: 'Volume', color: t.textSecondary },
            ticks: {
              color: t.textSecondary,
              callback: (v) =>
                new Intl.NumberFormat(this.locale, { notation: 'compact' }).format(Number(v)),
            },
          },
        },
      },
    };
  }

  private formatDay(day: string, format: string): string {
    // Date-only ISO strings are parsed as local dates by formatDate, so no TZ shift.
    return formatDate(day, format, this.locale);
  }

  private readTheme(): Theme {
    const css = getComputedStyle(this.host.nativeElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    return {
      series1: v('--series-1'),
      series2: v('--series-2'),
      series3: v('--series-3'),
      surface: v('--surface'),
      text: v('--text'),
      textSecondary: v('--text-secondary'),
      grid: v('--grid'),
      border: v('--border'),
    };
  }

  private watchColorScheme(): void {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => this.colorScheme.update((n) => n + 1);
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
  }
}

interface Theme {
  series1: string;
  series2: string;
  series3: string;
  surface: string;
  text: string;
  textSecondary: string;
  grid: string;
  border: string;
}

function baseOptions(t: Theme) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    interaction: { mode: 'index' as const, intersect: false },
    color: t.text,
  };
}

function legendOptions(t: Theme) {
  return {
    position: 'top' as const,
    align: 'start' as const,
    labels: { color: t.text, usePointStyle: true, pointStyle: 'circle' as const, boxHeight: 8 },
  };
}

function tooltipOptions(t: Theme) {
  return {
    backgroundColor: t.surface,
    titleColor: t.text,
    bodyColor: t.text,
    borderColor: t.border,
    borderWidth: 1,
    padding: 10,
    usePointStyle: true,
  };
}

const POINT_HOVER_RADIUS = 6;
const POINT_BORDER_WIDTH = 2;

/** Fixed y-axis width so the price and volume plots share the same x positions. */
const Y_AXIS_WIDTH = 72;

function axis(t: Theme, isValueAxis: boolean) {
  return {
    grid: { display: isValueAxis, color: t.grid },
    border: { color: t.border },
    ticks: { color: t.textSecondary, maxRotation: 0, autoSkipPadding: 12 },
    // Category axis: center points in their slots, like bars, so both charts line up.
    ...(isValueAxis
      ? { afterFit: (scale: { width: number }) => (scale.width = Y_AXIS_WIDTH) }
      : { offset: true }),
  };
}

function formatNumber(value: number, decimals: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
