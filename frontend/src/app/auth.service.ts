import { Injectable, signal } from '@angular/core';

const TOKEN_KEY = 'yt-music-token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private token = signal<string | null>(this.loadToken());

  private loadToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    const stored = localStorage.getItem(TOKEN_KEY);
    return stored && stored.length > 0 ? stored : null;
  }

  /** อ่าน token จาก memory หรือ sync จาก localStorage (ใช้ตอนเช็คสถานะ login) */
  getToken(): string | null {
    const fromStorage = this.loadToken();
    const current = this.token();
    if (fromStorage !== current) this.token.set(fromStorage);
    return fromStorage;
  }

  isLoggedIn(): boolean {
    const t = this.getToken();
    return t != null && t.length > 0;
  }

  /** เก็บ token ลง localStorage — login แล้วจะได้ไม่ต้องใส่รหัสบ่อย */
  setToken(value: string | null): void {
    if (value == null) localStorage.removeItem(TOKEN_KEY);
    else localStorage.setItem(TOKEN_KEY, value);
    this.token.set(value);
  }

  logout(): void {
    this.setToken(null);
  }

  /** Header สำหรับใส่ใน fetch (เมื่อมี token) */
  authHeaders(): HeadersInit {
    const t = this.getToken();
    if (!t) return {};
    return { Authorization: `Bearer ${t}` };
  }
}
