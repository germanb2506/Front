import { inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthUser } from '../auth/models/login-response.model';

const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

@Injectable({ providedIn: 'root' })
export class SessionStorageService {
  private readonly platformId = inject(PLATFORM_ID);

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  // ── Token ──────────────────────────────────────────────────────────────────

  setToken(token: string): void {
    if (this.isBrowser) sessionStorage.setItem(TOKEN_KEY, token);
  }

  getToken(): string | null {
    if (!this.isBrowser) return null;
    return sessionStorage.getItem(TOKEN_KEY);
  }

  removeToken(): void {
    if (this.isBrowser) sessionStorage.removeItem(TOKEN_KEY);
  }

  // ── User ───────────────────────────────────────────────────────────────────

  setUser(user: AuthUser): void {
    if (this.isBrowser)
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  getUser(): AuthUser | null {
    if (!this.isBrowser) return null;
    const raw = sessionStorage.getItem(USER_KEY);
    try {
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  }

  removeUser(): void {
    if (this.isBrowser) sessionStorage.removeItem(USER_KEY);
  }

  // ── Clear all ──────────────────────────────────────────────────────────────

  clear(): void {
    if (this.isBrowser) {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    }
  }
}
