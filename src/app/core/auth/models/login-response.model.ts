export interface AuthUser {
  id: string | number;
  email: string;
  name: string;
  roles: string[];
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}
