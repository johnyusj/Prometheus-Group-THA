import { InjectionToken } from '@angular/core';

/**
 * Base URL of the backend API. Defaults to the same-origin `/api` path, which the
 * dev server proxies to the backend (proxy.conf.json) and a production reverse
 * proxy would route the same way. Override via providers for other topologies.
 */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => '/api',
});
