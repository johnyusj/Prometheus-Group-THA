import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { DailySummary } from '../../../core/models/daily-summary';

@Component({
  selector: 'app-daily-table',
  imports: [DatePipe, DecimalPipe],
  templateUrl: './daily-table.html',
  styleUrl: './daily-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DailyTable {
  readonly symbol = input.required<string>();
  readonly days = input.required<readonly DailySummary[]>();
}
