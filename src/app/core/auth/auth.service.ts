import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError } from 'rxjs';

import { SessionStorageService } from '../services/session-storage.service';
import { defaultApiConfig } from '../config/api.config';
import { LoginRequest } from './models/login-request.model';
import { LoginResponse, AuthUser } from './models/login-response.model';
import { AuthState, initialAuthState } from './models/auth-state.model';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStorageService);

  private readonly config = defaultApiConfig;

  // ── Reactive state (Signals) ───────────────────────────────────────────────

  private readonly _authState = signal<AuthState>(this.restoreState());

  readonly currentUser = computed(() => this._authState().user);
  readonly isLoggedIn = computed(() => this._authState().isAuthenticated);

  // ── Public API ─────────────────────────────────────────────────────────────

  login(credentials: LoginRequest): Observable<LoginResponse> {
    const url = `${this.config.baseUrl}${this.config.endpoints.login}`;

    return this.http.post<LoginResponse>(url, credentials).pipe(
      tap((response) => this.handleAuthSuccess(response)),
      catchError((error) => {
        this.clearState();
        return throwError(() => error);
      }),
    );
  }

  logout(): void {
    this.clearState();
    this.router.navigate(['/login']);
  }

  isAuthenticated(): boolean {
    return !!this.session.getToken();
  }

  getToken(): string | null {
    return this.session.getToken();
  }

  getCurrentUser(): AuthUser | null {
    return this._authState().user;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private handleAuthSuccess(response: LoginResponse): void {
    this.session.setToken(response.token);
    this.session.setUser(response.user);

    this._authState.set({
      isAuthenticated: true,
      token: response.token,
      user: response.user,
    });
  }

  private clearState(): void {
    this.session.clear();
    this._authState.set(initialAuthState);
  }

  /** Restores auth state from sessionStorage on cold start / page refresh */
  private restoreState(): AuthState {
    const token = this.session.getToken();
    const user = this.session.getUser();

    if (token && user) {
      return { isAuthenticated: true, token, user };
    }
    return initialAuthState;
  }
}
