import type { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Intraday Market Data',
    loadComponent: () => import('./features/intraday/intraday-page').then((m) => m.IntradayPage),
  },
  { path: '**', redirectTo: '' },
];
