import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** From/to date pickers, bounded to the days that actually have data. */
@Component({
  selector: 'app-date-range',
  templateUrl: './date-range.html',
  styleUrl: './date-range.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DateRange {
  /** Earliest selectable day (YYYY-MM-DD). */
  readonly min = input('');
  /** Latest selectable day (YYYY-MM-DD). */
  readonly max = input('');
  readonly disabled = input(false);

  readonly from = model('');
  readonly to = model('');

  protected onFrom(value: string): void {
    // An emptied field (cleared via the picker's "clear") falls back to the full range.
    this.from.set(value || this.min());
  }

  protected onTo(value: string): void {
    this.to.set(value || this.max());
  }
}
