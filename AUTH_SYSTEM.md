# Auth System — Documentación técnica

> **Proyecto:** Angular 21 — Front  
> **Fecha:** 2026-04-06  
> **Rama sugerida:** `feature/auth-system`

---

## Índice

1. [Arquitectura general](#1-arquitectura-general)
2. [Cómo funciona: del click al Dashboard](#2-cómo-funciona-del-click-al-dashboard)
3. [Cómo se implementó cada pieza](#3-cómo-se-implementó-cada-pieza)
4. [Protección de rutas](#4-protección-de-rutas)
5. [Casos edge y comportamientos automáticos](#5-casos-edge-y-comportamientos-automáticos)
6. [Configuración pendiente](#6-configuración-pendiente)
7. [Task Tracker — completado](#7-task-tracker--completado)

---

## 1. Arquitectura general

El sistema se organiza bajo el patrón **Core / Domains** de Angular, separando la lógica de infraestructura (auth, guards, interceptor) de las páginas concretas (login, dashboard).

```
src/app/
├── core/                          ← Infraestructura de auth (una sola instancia en la app)
│   ├── config/
│   │   └── api.config.ts          ← URL base y endpoints del backend
│   ├── auth/
│   │   ├── models/                ← Interfaces TypeScript (contratos de datos)
│   │   │   ├── login-request.model.ts
│   │   │   ├── login-response.model.ts
│   │   │   └── auth-state.model.ts
│   │   └── auth.service.ts        ← Cerebro del sistema: login, logout, estado reactivo
│   ├── services/
│   │   └── session-storage.service.ts  ← Wrapper SSR-safe para sessionStorage
│   ├── interceptors/
│   │   └── auth.interceptor.ts    ← Adjunta el token a cada petición HTTP
│   └── guards/
│       ├── auth.guard.ts          ← Bloquea rutas privadas si no hay sesión
│       └── public.guard.ts        ← Bloquea /login si ya hay sesión activa
│
└── domains/
    ├── Index/pages/login/         ← Página de inicio de sesión
    └── Backoffice/pages/dashboard/  ← Página protegida de ejemplo
```

**Principios aplicados:**
- Todo `Injectable` es `providedIn: 'root'` → singleton en toda la app.
- Guards e interceptor son **funcionales** (estilo Angular 15+, sin clases).
- El estado del usuario se maneja con **Angular Signals** para reactividad sin RxJS complejo.
- `sessionStorage` se envuelve en un servicio para evitar errores en SSR (el servidor no tiene `window`).

---

## 2. Cómo funciona: del click al Dashboard

A continuación se detalla paso a paso qué ocurre desde que el usuario hace click en "Iniciar sesión" hasta que ve el Dashboard.

---

### Paso 1 — El usuario llega a `/login`

Angular evalúa la ruta `/login` en `app.routes.ts`. Antes de cargar el componente, ejecuta el `publicGuard`:

```typescript
// public.guard.ts
export const publicGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) return true;     // no hay sesión → puede entrar
  return router.createUrlTree(['/dashboard']);          // ya tiene sesión → lo manda al dashboard
};
```

`isAuthenticated()` simplemente verifica si existe el key `auth_token` en `sessionStorage`:

```typescript
// auth.service.ts
isAuthenticated(): boolean {
  return !!this.session.getToken();   // true si hay token, false si no
}
```

Si no hay token, el guard devuelve `true` y Angular carga el `LoginComponent` de forma **lazy** (solo descarga su bundle cuando se necesita).

---

### Paso 2 — El usuario llena el formulario

El `LoginComponent` usa **formularios reactivos**. Al inicializarse crea el grupo:

```typescript
readonly loginForm: FormGroup = this.fb.group({
  email:    ['', [Validators.required, Validators.email]],
  password: ['', [Validators.required, Validators.minLength(6)]],
});
```

El template escucha el estado del formulario en tiempo real con `[ngClass]` y `@if`:

- Mientras el campo no ha sido tocado → no muestra error.
- En cuanto el usuario toca y sale del campo (`touched`) → muestra el mensaje de error específico.
- El botón de submit llama a `onSubmit()` pero también queda deshabilitado (`[disabled]="isLoading()"`) mientras se procesa la petición.

---

### Paso 3 — Click en "Iniciar sesión"

Se dispara `onSubmit()` en el componente:

```typescript
onSubmit(): void {
  this.loginForm.markAllAsTouched();   // ← fuerza la validación visual de todos los campos
  if (this.loginForm.invalid) return;  // ← corta aquí si hay errores en el formulario

  this.errorMessage.set(null);
  this.isLoading.set(true);            // ← activa el spinner en el botón

  const credentials: LoginRequest = this.loginForm.getRawValue();  // { email, password }

  this.authService.login(credentials).subscribe({ ... });
}
```

---

### Paso 4 — `AuthService.login()` hace la petición HTTP

```typescript
// auth.service.ts
login(credentials: LoginRequest): Observable<LoginResponse> {
  const url = `${this.config.baseUrl}${this.config.endpoints.login}`;
  // url = "http://localhost:3000/api/auth/login"

  return this.http.post<LoginResponse>(url, credentials).pipe(
    tap((response) => this.handleAuthSuccess(response)),  // ← si OK, guarda todo
    catchError((error) => {
      this.clearState();
      return throwError(() => error);  // ← reenvía el error al componente
    }),
  );
}
```

En este punto entra en acción el **interceptor**, aunque el request todavía no tiene token (es el primer login). El interceptor revisa:

```typescript
// auth.interceptor.ts
const token = authService.getToken();  // null en el primer login

const authReq = token
  ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
  : req;  // ← si no hay token, deja el request como está
```

La petición viaja al backend: `POST http://localhost:3000/api/auth/login` con body `{ email, password }`.

---

### Paso 5 — El backend responde con `{ token, user }`

El `tap` del observable recibe la respuesta y llama a `handleAuthSuccess`:

```typescript
private handleAuthSuccess(response: LoginResponse): void {
  // 1. Persiste en sessionStorage (sobrevive F5, no sobrevive cerrar pestaña)
  this.session.setToken(response.token);   // sessionStorage['auth_token'] = "eyJ..."
  this.session.setUser(response.user);     // sessionStorage['auth_user'] = "{...}"

  // 2. Actualiza el Signal → todos los computed que dependan de él re-evalúan
  this._authState.set({
    isAuthenticated: true,
    token: response.token,
    user: response.user,
  });
}
```

`SessionStorageService.setToken()` es SSR-safe porque verifica la plataforma antes de acceder a `sessionStorage`:

```typescript
// session-storage.service.ts
setToken(token: string): void {
  if (isPlatformBrowser(this.platformId)) {   // ← en el servidor esto es false → no falla
    sessionStorage.setItem('auth_token', token);
  }
}
```

---

### Paso 6 — El componente redirige al Dashboard

El `.subscribe()` en el `LoginComponent` recibe el éxito:

```typescript
this.authService.login(credentials).subscribe({
  next: () => {
    this.isLoading.set(false);
    this.router.navigate(['/dashboard']);  // ← navegación programática
  },
  error: (err) => {
    this.isLoading.set(false);
    // mensajes diferenciados por código HTTP:
    if (err.status === 401) this.errorMessage.set('Credenciales incorrectas...');
    else if (err.status === 0) this.errorMessage.set('No se pudo conectar con el servidor...');
    else this.errorMessage.set('Ocurrió un error inesperado...');
  },
});
```

---

### Paso 7 — `authGuard` evalúa la ruta `/dashboard`

Antes de cargar el `DashboardComponent`, el router ejecuta el `authGuard`:

```typescript
// auth.guard.ts
export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) return true;   // ← hay token → permite acceso
  return router.createUrlTree(['/login']);           // ← no hay token → bloquea
};
```

Como acabamos de guardar el token en `sessionStorage`, `isAuthenticated()` retorna `true`. El guard devuelve `true` y Angular procede a cargar el componente (lazy).

---

### Paso 8 — El Dashboard se renderiza con los datos del usuario

`DashboardComponent` usa un **computed signal** que lee el estado del `AuthService`:

```typescript
// dashboard.component.ts
readonly user = computed(() => this.authService.currentUser());
// currentUser es un computed signal sobre _authState
```

En el template, `user()` ya tiene los datos porque el Signal fue actualizado en el Paso 5:

```html
<!-- dashboard.component.html -->
<span>Bienvenido, {{ user()?.name }}</span>
<div>{{ user()?.email }}</div>
<div>{{ user()?.roles.join(', ') }}</div>
```

Angular actualiza el DOM automáticamente porque el template "suscribe" al signal implícitamente.

---

### Paso 9 — Todas las peticiones posteriores llevan el token

A partir de este momento, cada `HttpClient` request que haga la app pasa por el interceptor:

```typescript
// auth.interceptor.ts — en cada petición:
const token = authService.getToken();  // "eyJhbGciOi..."

const authReq = req.clone({
  setHeaders: { Authorization: `Bearer ${token}` }
});

return next(authReq).pipe(
  catchError((error: HttpErrorResponse) => {
    if (error.status === 401) {
      authService.logout();          // ← limpia sessionStorage + Signal
      router.navigate(['/login']);   // ← redirige automáticamente
    }
    return throwError(() => error);
  }),
);
```

El backend recibe el header `Authorization: Bearer eyJhbGciOi...` en cada request y puede validar el JWT sin que el desarrollador lo agregue manualmente en ningún lado.

---

## 3. Cómo se implementó cada pieza

### `api.config.ts` — Configuración centralizada

Se usa un `InjectionToken` para que la URL del backend sea inyectable y no esté hardcodeada en el servicio. Esto permite sobreescribirla en tests o en diferentes environments:

```typescript
export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG');

export const defaultApiConfig: ApiConfig = {
  baseUrl: 'http://localhost:3000/api',
  endpoints: {
    login:        '/auth/login',
    logout:       '/auth/logout',
    refreshToken: '/auth/refresh',
    me:           '/auth/me',
  },
};
```

Se registra en `app.config.ts`:
```typescript
{ provide: API_CONFIG, useValue: defaultApiConfig }
```

---

### `session-storage.service.ts` — Wrapper SSR-safe

El proyecto usa Angular SSR (`@angular/ssr`). El servidor Node.js que hace el pre-rendering no tiene `window`, `document` ni `sessionStorage`. Acceder a ellos directamente causa un error en tiempo de ejecución en el servidor.

La solución es inyectar `PLATFORM_ID` y usar `isPlatformBrowser()`:

```typescript
@Injectable({ providedIn: 'root' })
export class SessionStorageService {
  private readonly platformId = inject(PLATFORM_ID);

  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
    // → true en el browser, false en el servidor Node.js
  }

  setToken(token: string): void {
    if (this.isBrowser) sessionStorage.setItem('auth_token', token);
    // En el servidor simplemente no hace nada (no falla)
  }
}
```

---

### `auth.service.ts` — Estado con Angular Signals

En lugar de usar `BehaviorSubject` de RxJS, se usan **Signals** (Angular 16+):

```typescript
// Signal privado (mutable solo dentro del servicio)
private readonly _authState = signal<AuthState>(this.restoreState());

// Computed signals públicos (read-only, se actualizan automáticamente)
readonly currentUser = computed(() => this._authState().user);
readonly isLoggedIn  = computed(() => this._authState().isAuthenticated);
```

`restoreState()` corre en la construcción del servicio. Si hay datos en `sessionStorage` (el usuario refrescó la página), los restaura al Signal sin necesidad de hacer un nuevo login:

```typescript
private restoreState(): AuthState {
  const token = this.session.getToken();
  const user  = this.session.getUser();

  if (token && user) return { isAuthenticated: true, token, user };
  return initialAuthState;  // { isAuthenticated: false, user: null, token: null }
}
```

---

### `auth.interceptor.ts` — Interceptor funcional

Desde Angular 15 los interceptores pueden ser **funciones puras** en lugar de clases. Esto los hace más livianos y fáciles de testear:

```typescript
// Declaración como función, no como clase
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  ...
};
```

Se registra en `app.config.ts` con `withInterceptors([authInterceptor])` en lugar del antiguo `HTTP_INTERCEPTORS` multi-provider.

---

### Guards funcionales

Igual que el interceptor, los guards se declaran como funciones (`CanActivateFn`):

```typescript
export const authGuard: CanActivateFn = () => { ... };
export const publicGuard: CanActivateFn = () => { ... };
```

Se aplican directamente en las rutas:

```typescript
// app.routes.ts
{
  path: 'dashboard',
  canActivate: [authGuard],         // ← función, no clase
  loadComponent: () => import('...').then(m => m.DashboardComponent),
}
```

---

### `app.config.ts` — Registro global

```typescript
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideClientHydration(withEventReplay()),   // SSR hydration
    provideHttpClient(
      withFetch(),                               // Usa Fetch API (mejor rendimiento en SSR)
      withInterceptors([authInterceptor]),       // Registra el interceptor funcional
    ),
    { provide: API_CONFIG, useValue: defaultApiConfig },
  ],
};
```

`withFetch()` es importante para SSR: le indica a Angular que use la Fetch API nativa en lugar de XMLHttpRequest, lo que permite que el servidor Node.js pueda ejecutar las mismas peticiones HTTP sin polyfills.

---

## 4. Protección de rutas

| Ruta | Guard aplicado | Sin sesión | Con sesión |
|---|---|---|---|
| `/` | — | Redirige a `/login` | Redirige a `/login` |
| `/login` | `publicGuard` | ✅ Permite acceso | 🔀 Redirige a `/dashboard` |
| `/dashboard` | `authGuard` | 🔀 Redirige a `/login` | ✅ Permite acceso |
| `/cualquier-otra` | wildcard `**` | 🔀 Redirige a `/login` | 🔀 Redirige a `/login` |

---

## 5. Casos edge y comportamientos automáticos

| Situación | Comportamiento |
|---|---|
| Usuario refresca la página (F5) | `AuthService` llama a `restoreState()` al construirse → lee `sessionStorage` → rehidrata el Signal → el guard lo deja pasar |
| El backend devuelve `401` | El interceptor lo captura → `authService.logout()` → `sessionStorage` limpio → redirige a `/login` |
| Usuario cierra la pestaña | `sessionStorage` se borra automáticamente (comportamiento nativo del browser) → al volver, habrá que loguearse de nuevo |
| Acceso a ruta inexistente | Wildcard `**` captura la ruta → redirige a `/login` |
| Ya está logueado y va a `/login` | `publicGuard` lo detecta → redirige a `/dashboard` sin cargar el componente |
| SSR: servidor intenta acceder a `sessionStorage` | `isPlatformBrowser()` retorna `false` → el servicio no accede a `sessionStorage` → no hay error |

---

## 6. Configuración pendiente

> ⚠️ **Antes de conectar al backend real**, actualizar la URL en:  
> **`src/app/core/config/api.config.ts`**

```typescript
export const defaultApiConfig: ApiConfig = {
  baseUrl: 'http://localhost:3000/api',  // ← cambiar por la URL real del backend
  endpoints: {
    login:        '/auth/login',         // ← ajustar si el endpoint difiere
    logout:       '/auth/logout',
    refreshToken: '/auth/refresh',
    me:           '/auth/me',
  },
};
```

**Estructura de respuesta esperada del backend** (ajustar modelos si difiere):

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "email": "usuario@ejemplo.com",
    "name": "Juan Pérez",
    "roles": ["admin"]
  }
}
```

---

## 7. Task Tracker — completado

- [x] Analizar estructura del proyecto existente
- [x] `core/config/api.config.ts` — URL base + endpoints + InjectionToken
- [x] `core/auth/models/login-request.model.ts`
- [x] `core/auth/models/login-response.model.ts`
- [x] `core/auth/models/auth-state.model.ts`
- [x] `core/services/session-storage.service.ts` — Wrapper SSR-safe
- [x] `core/auth/auth.service.ts` — Login, logout, Signals, restore state
- [x] `core/interceptors/auth.interceptor.ts` — Bearer token + auto-logout en 401
- [x] `core/guards/auth.guard.ts` — Bloquea rutas privadas sin token
- [x] `core/guards/public.guard.ts` — Redirige a dashboard si ya hay sesión
- [x] `domains/Index/pages/login/` — Formulario reactivo + validación + UI dark
- [x] `domains/Backoffice/pages/dashboard/` — Página protegida + datos del usuario
- [x] `app.routes.ts` — Rutas con lazy loading + guards aplicados
- [x] `app.config.ts` — HttpClient + withFetch + interceptor + API_CONFIG
- [x] `src/styles.css` — Reset global + dark base
- [x] `src/index.html` — Inter font + meta SEO + lang="es"
- [x] `ng build --configuration development` → **Exit code: 0** ✅
- [x] Warning SSR resuelto con `withFetch()`
