import { CommonModule } from '@angular/common';
import { Component, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent implements OnInit {
  password = '';
  error = signal('');
  loading = signal(false);

  constructor(
    private auth: AuthService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    if (this.auth.isLoggedIn()) this.router.navigate(['/']);
  }

  async submit(): Promise<void> {
    this.error.set('');
    this.loading.set(true);
    try {
      const base = this.getApiBase();
      const r = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: this.password }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        this.error.set(data.message || 'รหัสผ่านไม่ถูกต้อง');
        return;
      }
      if (data.token) {
        this.auth.setToken(data.token);
        this.router.navigate(['/']);
      } else {
        this.error.set('เข้าสู่ระบบไม่สำเร็จ');
      }
    } catch {
      this.error.set('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบว่า Backend (port 3000) และ Cloudflare Tunnel ทำงานอยู่');
    } finally {
      this.loading.set(false);
    }
  }

  private getApiBase(): string {
    return (environment.apiUrl || location.origin).replace(/\/$/, '');
  }
}
