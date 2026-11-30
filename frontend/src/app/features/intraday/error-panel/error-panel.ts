import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import type { ErrorView } from '../../../core/api/api-error';

/**
 * Error message box. Offers "Try again" only when a retry could succeed, and
 * disables it with a live countdown while the server's Retry-After is pending.
 */
@Component({
  selector: 'app-error-panel',
  templateUrl: './error-panel.html',
  styleUrl: './error-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorPanel {
  readonly error = input.required<ErrorView>();
  readonly retry = output<void>();

  private readonly now = signal(Date.now());

  /** Absolute time the retry becomes allowed; recomputed whenever a new error arrives. */
  private readonly retryAt = computed(() => {
    const seconds = this.error().retryAfterSeconds;
    return seconds ? Date.now() + seconds * 1000 : 0;
  });

  protected readonly secondsLeft = computed(() =>
    Math.max(0, Math.ceil((this.retryAt() - this.now()) / 1000)),
  );

  constructor() {
    // Tick once a second only while a countdown is running.
    effect((onCleanup) => {
      const until = this.retryAt();
      this.now.set(Date.now());
      if (until <= Date.now()) return;
      const id = setInterval(() => {
        this.now.set(Date.now());
        if (Date.now() >= until) clearInterval(id);
      }, 1000);
      onCleanup(() => clearInterval(id));
    });
  }
}
