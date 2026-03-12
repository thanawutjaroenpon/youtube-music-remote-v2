import { CommonModule } from '@angular/common';
import { Component, computed, signal, OnInit, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from '../environments/environment';

interface Song {
  id: string;
  title: string;
  artist: string;
  duration: string;
  thumbnail: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  private auth = inject(AuthService);
  private router = inject(Router);

  backendUrl = signal(this.getBackendUrl());
  showSettings = signal(false);

  query = signal('');
  loading = signal(false);
  results = signal<Song[]>([]);
  searchError = signal('');
  quickKeywords = [
    'YOASOBI', 'Bruno Mars', 'Lofi Chill', 'Taylor Swift',
    'Tilly Birds', 'Three Man Down', 'Milli', 'Jeff Satur'
  ];

  currentSong = signal<Song | null>(null);
  isPlaying = signal(false);
  currentTime = signal(0);
  duration = signal(0);
  volume = signal(80);
  playerConnected = signal(false);

  progressPercent = computed(() => {
    const d = this.duration();
    return d > 0 ? (this.currentTime() / d) * 100 : 0;
  });

  progressBg = computed(() => {
    const p = this.progressPercent();
    return `linear-gradient(to right, #1DB954 ${p}%, #4d4d4d ${p}%)`;
  });

  volumeBg = computed(() => {
    const v = this.volume();
    return `linear-gradient(to right, #fff ${v}%, #4d4d4d ${v}%)`;
  });

  private pollTimer: any = null;

  private get api() {
    return this.backendUrl().replace(/\/$/, '');
  }

  private getBackendUrl(): string {
    return (environment.apiUrl || window.location.origin).replace(/\/$/, '');
  }

  private apiHeaders(extra?: HeadersInit): HeadersInit {
    return { ...this.auth.authHeaders(), ...extra };
  }

  ngOnInit() {
    const vol = localStorage.getItem('yt-volume');
    if (vol) this.volume.set(Number(vol));
    this.startPolling();
  }

  ngOnDestroy() {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  private startPolling() {
    this.pollStatus();
    this.pollTimer = setInterval(() => this.pollStatus(), 800);
  }

  private async pollStatus() {
    try {
      const r = await fetch(`${this.api}/api/status`, { headers: this.apiHeaders() });
      if (r.status === 401) {
        this.auth.logout();
        this.router.navigate(['/login']);
        return;
      }
      if (!r.ok) throw 0;
      const s = await r.json();
      this.currentSong.set(s.currentSong);
      this.isPlaying.set(s.isPlaying);
      this.currentTime.set(s.currentTime);
      this.duration.set(s.duration);
      if (s.volume != null) this.volume.set(s.volume);
      this.playerConnected.set(s.playerConnected ?? false);
    } catch {
      this.playerConnected.set(false);
    }
  }

  async search() {
    const q = this.query().trim();
    if (!q) return;
    this.loading.set(true);
    this.searchError.set('');
    try {
      const r = await fetch(`${this.api}/api/search?q=${encodeURIComponent(q)}&limit=50`, { headers: this.apiHeaders() });
      if (!r.ok) throw 0;
      const d = await r.json();
      this.results.set(d.results || []);
    } catch {
      this.searchError.set('ค้นหาไม่สำเร็จ — ตรวจสอบว่า backend ทำงานอยู่');
      this.results.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  useQuickKeyword(kw: string) {
    this.query.set(kw);
    this.search();
  }

  async playFromResults(song: Song) {
    try {
      await fetch(`${this.api}/api/play`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ song, queue: this.results() }),
      });
    } catch {}
  }

  async togglePlay() {
    try {
      await fetch(`${this.api}/api/control`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: this.isPlaying() ? 'pause' : 'resume' }),
      });
    } catch {}
  }

  async next() {
    try {
      await fetch(`${this.api}/api/control`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'next' }),
      });
    } catch {}
  }

  async prev() {
    try {
      await fetch(`${this.api}/api/control`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: 'prev' }),
      });
    } catch {}
  }

  async seekTo(e: Event) {
    const time = Number((e.target as HTMLInputElement).value);
    try {
      await fetch(`${this.api}/api/seek`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ time }),
      });
    } catch {}
  }

  async setVolume(e: Event) {
    await this.setVolumeValue(Number((e.target as HTMLInputElement).value));
  }

  async volumeDown() {
    await this.setVolumeValue(Math.max(0, this.volume() - 10));
  }

  async volumeUp() {
    await this.setVolumeValue(Math.min(100, this.volume() + 10));
  }

  private async setVolumeValue(v: number) {
    const value = Math.min(100, Math.max(0, v));
    this.volume.set(value);
    localStorage.setItem('yt-volume', String(value));
    try {
      await fetch(`${this.api}/api/volume`, {
        method: 'POST',
        headers: this.apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ volume: value }),
      });
    } catch {}
  }

  saveSettings() {
    this.showSettings.set(false);
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.startPolling();
  }

  logout() {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  fmt(sec: number): string {
    if (!sec || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
}
